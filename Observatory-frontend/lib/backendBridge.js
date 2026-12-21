import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextResponse } from 'next/server';

const STALE_SNAPSHOT_S = 15;
const ICON_CACHE_MAX = 256;
const ICON_CACHE_TTL_MS = 5 * 60 * 1000;

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

let cachedControlUrl = null;
let cachedControlToken = null;
let cachedControlCaps = null;
const iconMemoryCache = new Map();

function walkUpCandidates(startDir, maxDepth = 4) {
  const dirs = [];
  let cursor = path.resolve(startDir);
  for (let i = 0; i <= maxDepth; i += 1) {
    dirs.push(cursor);
    const parent = path.dirname(cursor);
    if (!parent || parent === cursor) break;
    cursor = parent;
  }
  return dirs;
}

function getDiscoverySearchDirs() {
  return Array.from(
    new Set(
      [
        process.env.OBSERVATORY_BACKEND_DIR,
        process.env.OBSERVATORY_COLLECTOR_PATH
          ? path.dirname(path.resolve(process.env.OBSERVATORY_COLLECTOR_PATH))
          : null,
        ...walkUpCandidates(process.cwd(), 4),
      ].filter(Boolean)
    )
  );
}

/**
 * Resolve the backend directory dynamically from env overrides or parent directories.
 */
export function resolveBackendDir() {
  const candidates = getDiscoverySearchDirs();

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'acquired.server.json'))) {
      return dir;
    }
  }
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

export function resolveServerStatePath() {
  const collectorDir = path.dirname(resolveCollectorPath());
  const collectorServerFile = path.join(collectorDir, 'acquired.server.json');
  if (fs.existsSync(collectorServerFile)) {
    return collectorServerFile;
  }
  return path.join(resolveBackendDir(), 'acquired.server.json');
}

export function readServerState() {
  const candidates = Array.from(
    new Set([
      resolveServerStatePath(),
      ...getDiscoverySearchDirs().map((dir) => path.join(dir, 'acquired.server.json')),
    ])
  );

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && (parsed.url || parsed.port)) {
        return parsed;
      }
    } catch {
      // Ignore partial/stale runtime discovery file
    }
  }
  return null;
}

function readCollectorMetaFromDisk() {
  try {
    const collectorPath = resolveCollectorPath();
    if (!fs.existsSync(collectorPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(collectorPath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function deriveIconsDirFromSnapshot(snapshot, baseDir) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  if (snapshot.meta?.icons_dir) {
    return path.resolve(String(snapshot.meta.icons_dir));
  }
  if (Array.isArray(snapshot.apps)) {
    for (const app of snapshot.apps) {
      const raw = typeof app?.icon === 'string' ? app.icon.trim() : '';
      if (!raw || /^(https?:|data:|blob:|\/)/i.test(raw)) continue;
      const slash = raw.lastIndexOf('/');
      if (slash > 0) {
        const relPrefix = raw.slice(0, slash);
        return path.resolve(baseDir, ...relPrefix.split('/').filter(Boolean));
      }
    }
  }
  return null;
}

export function resolveIconsDir(snapshot = null) {
  if (process.env.OBSERVATORY_ICONS_DIR) {
    return path.resolve(process.env.OBSERVATORY_ICONS_DIR);
  }
  const serverState = readServerState();
  if (serverState?.icons_dir) {
    return path.resolve(String(serverState.icons_dir));
  }
  if (cachedControlCaps?.icons_dir) {
    return path.resolve(String(cachedControlCaps.icons_dir));
  }

  const collectorDir = path.dirname(resolveCollectorPath());
  const fromProvided = deriveIconsDirFromSnapshot(snapshot, collectorDir);
  if (fromProvided) {
    return fromProvided;
  }

  const diskSnap = readCollectorMetaFromDisk();
  const fromDisk = deriveIconsDirFromSnapshot(diskSnap, collectorDir);
  if (fromDisk) {
    return fromDisk;
  }

  return path.join(collectorDir, 'icons');
}

function getFallbackProbeTargets() {
  const host = (process.env.OBSERVATORY_CONTROL_HOST || process.env.OBSERVATORY_HOST || '127.0.0.1').trim();
  const explicitPort = Number(process.env.OBSERVATORY_CONTROL_PORT || process.env.OBSERVATORY_PORT || 0);
  if (explicitPort > 0) {
    return [`http://${host}:${explicitPort}`];
  }
  const startPort = Number(process.env.OBSERVATORY_CONTROL_PORT_START || 8765);
  const count = Math.max(1, Math.min(32, Number(process.env.OBSERVATORY_CONTROL_PORT_COUNT || 11)));
  return Array.from({ length: count }, (_, idx) => `http://${host}:${startPort + idx}`);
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
    getDiscoverySearchDirs().some((dir) => fs.existsSync(path.join(dir, 'assembly.js')));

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
 * Probe the HTTP control server started by `acquired.py --serve` without hardcoded ports.
 */
export async function probeControlServer(forceRefresh = false) {
  if (process.env.OBSERVATORY_CONTROL_URL) {
    const base = process.env.OBSERVATORY_CONTROL_URL.replace(/\/+$/, '');
    try {
      const hit = await checkControlBase(base, 800);
      cachedControlUrl = hit.baseUrl;
      cachedControlToken = hit.caps?.token || null;
      cachedControlCaps = hit.caps || null;
      return hit;
    } catch {
      return null;
    }
  }

  if (!forceRefresh && cachedControlUrl) {
    try {
      const hit = await checkControlBase(cachedControlUrl, 450);
      cachedControlToken = hit.caps?.token || null;
      cachedControlCaps = hit.caps || null;
      return hit;
    } catch {
      cachedControlUrl = null;
      cachedControlToken = null;
      cachedControlCaps = null;
    }
  }

  const runtimeServer = readServerState();
  if (runtimeServer) {
    const runtimeUrl = (
      runtimeServer.url ||
      `http://${runtimeServer.host || '127.0.0.1'}:${runtimeServer.port}`
    ).replace(/\/+$/, '');
    try {
      const hit = await checkControlBase(runtimeUrl, 500);
      cachedControlUrl = hit.baseUrl;
      cachedControlToken = hit.caps?.token || null;
      cachedControlCaps = hit.caps || null;
      return hit;
    } catch {
      // Fall through to candidate probes if runtime file is stale
    }
  }

  try {
    const hit = await Promise.any(
      getFallbackProbeTargets().map((base) => checkControlBase(base, 350))
    );
    cachedControlUrl = hit.baseUrl;
    cachedControlToken = hit.caps?.token || null;
    cachedControlCaps = hit.caps || null;
    return hit;
  } catch {
    cachedControlUrl = null;
    cachedControlToken = null;
    cachedControlCaps = null;
    return null;
  }
}

function cacheIconEntry(key, buffer, contentType) {
  if (iconMemoryCache.size >= ICON_CACHE_MAX) {
    const oldestKey = iconMemoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      iconMemoryCache.delete(oldestKey);
    }
  }
  iconMemoryCache.set(key, {
    buffer,
    contentType,
    expiresAt: Date.now() + ICON_CACHE_TTL_MS,
  });
}

function detectIconMime(filename, buffer) {
  if (buffer && buffer.length >= 8) {
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      return 'image/png';
    }
  }
  const ext = path.extname(filename).toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}

/**
 * Lightweight, zero-hardcode icon asset fetcher:
 * 1. Bounded in-memory cache
 * 2. Auto-discovered local icons directory
 * 3. Live acquired.py HTTP server (auto-extracts on demand)
 */
export async function fetchIconAsset(segments) {
  const safeSegments = Array.isArray(segments)
    ? segments.filter((s) => typeof s === 'string' && s.length > 0)
    : [];
  if (
    safeSegments.length === 0 ||
    safeSegments.some((s) => s === '.' || s === '..' || s.includes('\0') || /[\\/]/.test(s))
  ) {
    return { status: 400, buffer: null, contentType: null };
  }

  const filename = safeSegments[safeSegments.length - 1];
  const ext = path.extname(filename).toLowerCase();
  if (!/^[a-zA-Z0-9._-]+$/.test(filename) || !MIME_BY_EXT[ext]) {
    return { status: 400, buffer: null, contentType: null };
  }

  const cacheKey = safeSegments.join('/');
  const cached = iconMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { status: 200, buffer: cached.buffer, contentType: cached.contentType };
  }

  const candidateDirs = Array.from(
    new Set(
      [
        resolveIconsDir(),
        ...getDiscoverySearchDirs().map((dir) => path.join(dir, 'icons')),
      ].filter(Boolean)
    )
  );

  for (const iconsDir of candidateDirs) {
    const absDir = path.resolve(iconsDir);
    const resolved = path.resolve(absDir, ...safeSegments);
    const baseWithSep = absDir.endsWith(path.sep) ? absDir : `${absDir}${path.sep}`;
    if (!resolved.startsWith(baseWithSep)) continue;

    try {
      const stat = await fs.promises.stat(resolved);
      if (stat.isFile() && stat.size > 0) {
        const buffer = await fs.promises.readFile(resolved);
        const contentType = detectIconMime(filename, buffer);
        cacheIconEntry(cacheKey, buffer, contentType);
        return { status: 200, buffer, contentType };
      }
    } catch {
      // Not in this directory; try next candidate or live server
    }
  }

  const server = await probeControlServer();
  if (server) {
    const encoded = safeSegments.map((s) => encodeURIComponent(s)).join('/');
    const candidateUrls = [
      `${server.baseUrl}/icons/${encoded}`,
      `${server.baseUrl}/api/icon?id=${encodeURIComponent(path.parse(filename).name)}`,
    ];
    for (const url of candidateUrls) {
      try {
        const res = await fetchWithTimeout(url, {}, 1200);
        if (res.ok) {
          const arr = await res.arrayBuffer();
          const buffer = Buffer.from(arr);
          if (buffer.length > 0) {
            const contentType = res.headers.get('content-type') || detectIconMime(filename, buffer);
            cacheIconEntry(cacheKey, buffer, contentType);
            return { status: 200, buffer, contentType };
          }
        }
      } catch {
        // Ignore upstream timeout and try next fallback
      }
    }
  }

  return { status: 404, buffer: null, contentType: null };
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
        message: 'Control server offline. Start `python acquired.py 1.5 --serve`.',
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
    cachedControlCaps = null;
    return NextResponse.json(
      { ok: false, message: 'Failed to reach Observatory control server.' },
      { status: 503 }
    );
  }
}
