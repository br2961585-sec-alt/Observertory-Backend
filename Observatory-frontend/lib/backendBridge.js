import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextResponse } from 'next/server';

// Match acquired.py's fallback bind range (default 8765 .. 8775)
const DEFAULT_PORTS = Array.from({ length: 11 }, (_, idx) => 8765 + idx);
const STALE_SNAPSHOT_S = 15;

let cachedControlUrl = null;
let cachedControlToken = null;

function walkUpCandidates(startDir, maxDepth = 3) {
  const dirs = [];
  let cursor = path.resolve(startDir);
  for (let i = 0; i <= maxDepth; i += 1) {
    dirs.push(cursor);
    dirs.push(path.join(cursor, 'observatory-backend'));
    const parent = path.dirname(cursor);
    if (!parent || parent === cursor) break;
    cursor = parent;
  }
  return dirs;
}

/**
 * Resolve the root directory of the untouched V2 backend cleanly from any launch folder.
 */
export function resolveBackendDir() {
  const candidates = Array.from(
    new Set(
      [
        process.env.OBSERVATORY_BACKEND_DIR,
        ...walkUpCandidates(process.cwd(), 3),
        path.resolve(process.cwd(), '../../backend-v2'),
      ].filter(Boolean)
    )
  );

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'acquired.py'))) {
      return dir;
    }
  }

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'collector.json'))) {
      return dir;
    }
  }

  return path.resolve(process.cwd(), '..');
}

export function resolveCollectorPath() {
  if (process.env.OBSERVATORY_COLLECTOR_PATH) {
    return path.resolve(process.env.OBSERVATORY_COLLECTOR_PATH);
  }
  return path.join(resolveBackendDir(), 'collector.json');
}

export function resolveIconsDir() {
  if (process.env.OBSERVATORY_COLLECTOR_PATH) {
    return path.join(path.dirname(resolveCollectorPath()), 'icons');
  }
  return path.join(resolveBackendDir(), 'icons');
}

/**
 * Inspect the local machine environment so UI can flag non-Windows hosts or
 * stale repo snapshots captured on a different Windows user account.
 */
export function getHostEnvironment(snapshot = null, freshness = 'offline') {
  let localUser = '';
  try {
    localUser = os.userInfo().username || '';
  } catch {
    localUser = process.env.USERNAME || process.env.USER || '';
  }

  const backendDir = resolveBackendDir();
  const backendFound = fs.existsSync(path.join(backendDir, 'acquired.py'));
  const assemblyFound =
    fs.existsSync(path.join(backendDir, 'assembly.js')) ||
    fs.existsSync(path.resolve(process.cwd(), 'observatory-backend', 'assembly.js'));

  const snapshotUser =
    snapshot?.meta?.active_user || snapshot?.skeleton?.ring4_active_user?.username || '';
  const snapshotMismatch = Boolean(
    snapshotUser &&
      localUser &&
      snapshotUser.toLowerCase() !== localUser.toLowerCase() &&
      freshness === 'snapshot'
  );

  return {
    isWindows: process.platform === 'win32',
    platform: process.platform,
    localUser,
    hostname: os.hostname(),
    backendFound,
    assemblyFound,
    snapshotUser,
    snapshotMismatch,
  };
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

async function checkControlBase(base, timeoutMs) {
  const res = await fetchWithTimeout(`${base}/api/capabilities`, {}, timeoutMs);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const caps = await res.json();
  if (!caps || !caps.control_enabled) {
    throw new Error('Control disabled');
  }
  return { baseUrl: base, caps };
}

/**
 * Probe the loopback HTTP server started by `python acquired.py --serve`.
 */
export async function probeControlServer(forceRefresh = false) {
  if (process.env.OBSERVATORY_CONTROL_URL) {
    const base = process.env.OBSERVATORY_CONTROL_URL.replace(/\/+$/, '');
    try {
      const hit = await checkControlBase(base, 800);
      cachedControlUrl = hit.baseUrl;
      cachedControlToken = hit.caps?.token || null;
      return hit;
    } catch {
      return null;
    }
  }

  if (!forceRefresh && cachedControlUrl) {
    try {
      const hit = await checkControlBase(cachedControlUrl, 450);
      cachedControlToken = hit.caps?.token || null;
      return hit;
    } catch {
      cachedControlUrl = null;
      cachedControlToken = null;
    }
  }

  try {
    const hit = await Promise.any(
      DEFAULT_PORTS.map((port) => checkControlBase(`http://127.0.0.1:${port}`, 350))
    );
    cachedControlUrl = hit.baseUrl;
    cachedControlToken = hit.caps?.token || null;
    return hit;
  } catch {
    cachedControlUrl = null;
    cachedControlToken = null;
    return null;
  }
}

/**
 * Read collector.json from disk with atomic-write retry, preferring live `--serve`
 * HTTP when the disk file is missing, stale, or overridden via OBSERVATORY_CONTROL_URL.
 */
export async function readCollectorEnvelope() {
  const collectorPath = resolveCollectorPath();
  let diskData = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      if (fs.existsSync(collectorPath)) {
        const raw = fs.readFileSync(collectorPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.apps)) {
          diskData = parsed;
        }
      }
      break;
    } catch {
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    }
  }

  const diskTs = diskData ? Number(diskData.meta?.timestamp ?? diskData.timestamp ?? 0) : 0;
  const diskAgeS = diskTs ? Math.abs(Date.now() / 1000 - diskTs) : Infinity;

  if (!diskData || diskAgeS > STALE_SNAPSHOT_S || process.env.OBSERVATORY_CONTROL_URL) {
    const server = await probeControlServer();
    if (server) {
      try {
        const res = await fetchWithTimeout(`${server.baseUrl}/collector.json`, {}, 800);
        if (res.ok) {
          const httpData = await res.json();
          if (httpData && Array.isArray(httpData.apps)) {
            const httpTs = Number(httpData.meta?.timestamp ?? httpData.timestamp ?? 0);
            if (!diskData || httpTs >= diskTs) {
              return { data: httpData, source: 'http' };
            }
          }
        }
      } catch {
        // Fall through to disk snapshot if available
      }
    }
  }

  return { data: diskData, source: diskData ? 'disk' : 'none' };
}

export async function readCollectorSnapshot() {
  const { data } = await readCollectorEnvelope();
  return data;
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
