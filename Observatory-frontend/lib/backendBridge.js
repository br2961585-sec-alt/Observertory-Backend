import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';

const DEFAULT_PORTS = [8765, 8766, 8767, 8768, 8769, 8770];

let cachedControlUrl = null;
let cachedControlToken = null;

/**
 * Resolve the root directory of the untouched V2 backend.
 */
export function resolveBackendDir() {
  const candidates = [
    process.env.OBSERVATORY_BACKEND_DIR,
    path.resolve(process.cwd(), '..'),
    path.join(process.cwd(), 'observatory-backend'),
    path.resolve(process.cwd(), '../../backend-v2'),
  ].filter(Boolean);

  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'acquired.py')) ||
      fs.existsSync(path.join(dir, 'collector.json'))
    ) {
      return dir;
    }
  }

  return path.resolve(process.cwd(), '..');
}

export function resolveCollectorPath() {
  if (process.env.OBSERVATORY_COLLECTOR_PATH) {
    return process.env.OBSERVATORY_COLLECTOR_PATH;
  }
  return path.join(resolveBackendDir(), 'collector.json');
}

export function resolveIconsDir() {
  return path.join(resolveBackendDir(), 'icons');
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 600) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Probe the loopback HTTP server started by `python acquired.py --serve`.
 */
export async function probeControlServer(forceRefresh = false) {
  if (process.env.OBSERVATORY_CONTROL_URL) {
    const base = process.env.OBSERVATORY_CONTROL_URL.replace(/\/+$/, '');
    try {
      const res = await fetchWithTimeout(`${base}/api/capabilities`, {}, 800);
      if (res.ok) {
        const caps = await res.json();
        cachedControlUrl = base;
        cachedControlToken = caps?.token || null;
        return { baseUrl: base, caps };
      }
    } catch {
      return null;
    }
    return null;
  }

  if (!forceRefresh && cachedControlUrl) {
    try {
      const res = await fetchWithTimeout(`${cachedControlUrl}/api/capabilities`, {}, 450);
      if (res.ok) {
        const caps = await res.json();
        cachedControlToken = caps?.token || null;
        return { baseUrl: cachedControlUrl, caps };
      }
    } catch {
      cachedControlUrl = null;
      cachedControlToken = null;
    }
  }

  for (const port of DEFAULT_PORTS) {
    const base = `http://127.0.0.1:${port}`;
    try {
      const res = await fetchWithTimeout(`${base}/api/capabilities`, {}, 300);
      if (res.ok) {
        const caps = await res.json();
        if (caps && caps.control_enabled) {
          cachedControlUrl = base;
          cachedControlToken = caps.token || null;
          return { baseUrl: base, caps };
        }
      }
    } catch {
      // Port inactive; continue probing next candidate
    }
  }

  cachedControlUrl = null;
  cachedControlToken = null;
  return null;
}

/**
 * Read collector.json atomically from disk with brief retry, falling back to `--serve`.
 */
export async function readCollectorSnapshot() {
  const collectorPath = resolveCollectorPath();

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      if (fs.existsSync(collectorPath)) {
        const raw = fs.readFileSync(collectorPath, 'utf8');
        return JSON.parse(raw);
      }
      break;
    } catch {
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    }
  }

  const server = await probeControlServer();
  if (server) {
    try {
      const res = await fetchWithTimeout(`${server.baseUrl}/collector.json`, {}, 800);
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Fall through to null
    }
  }

  return null;
}

/**
 * Proxy a control POST request server-side to acquired.py --serve without browser Origin headers.
 */
export async function proxyControlPost(endpoint, request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: 'Invalid JSON body.' }, { status: 400 });
  }

  let server = await probeControlServer();
  if (!server) {
    return NextResponse.json(
      {
        ok: false,
        message: 'Control server offline. Start `python acquired.py 1.5 --serve --port 8765`.',
      },
      { status: 503 }
    );
  }

  const clientToken = request.headers.get('x-observatory-token');
  const sendRequest = async (baseUrl, token) => {
    const res = await fetchWithTimeout(
      `${baseUrl}${endpoint}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Observatory-Token': token || '',
        },
        body: JSON.stringify(body),
      },
      5000
    );
    const data = await res
      .json()
      .catch(() => ({ ok: false, message: 'Invalid server response.' }));
    return { status: res.status, data };
  };

  try {
    let result = await sendRequest(server.baseUrl, cachedControlToken || clientToken);
    if (result.status === 403) {
      server = await probeControlServer(true);
      if (server) {
        result = await sendRequest(server.baseUrl, server.caps?.token || cachedControlToken);
      }
    }

    return NextResponse.json(result.data, {
      status: result.status,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch {
    cachedControlUrl = null;
    cachedControlToken = null;
    return NextResponse.json(
      { ok: false, message: 'Failed to reach Observatory control server.' },
      { status: 503 }
    );
  }
}
