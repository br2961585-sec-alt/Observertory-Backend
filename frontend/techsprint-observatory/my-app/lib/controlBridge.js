const DEFAULT_CONTROL_PORTS = [8765, 8766, 8767, 8768, 8769, 8770, 8771, 8772, 8773, 8774, 8775];
const CACHE_TTL_MS = 10000;

let cachedBridge = {
  baseUrl: null,
  token: null,
  pid: null,
  checkedAt: 0,
};

function isLoopbackHost(host) {
  if (!host) return false;
  const clean = String(host).toLowerCase().replace(/^\[|\]$/g, '').split(':')[0];
  return clean === 'localhost' || clean === '127.0.0.1' || clean === '::1';
}

/**
 * Ensures mutating control API routes only accept same-origin local loopback requests.
 */
export function verifyLoopbackRequest(request) {
  const hostHeader = request.headers.get('host');
  if (hostHeader && !isLoopbackHost(hostHeader)) {
    return false;
  }

  const origin = request.headers.get('origin');
  if (origin) {
    try {
      const originUrl = new URL(origin);
      if (!isLoopbackHost(originUrl.hostname)) {
        return false;
      }
      if (hostHeader && originUrl.host !== hostHeader) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

async function probeEndpoint(baseUrl, timeoutMs = 600) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/api/capabilities`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && data.control_enabled && data.token) {
      return {
        baseUrl,
        token: String(data.token),
        pid: data.pid ?? null,
        can_terminate: Boolean(data.can_terminate),
        can_toggle_permissions: Boolean(data.can_toggle_permissions),
        checkedAt: Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function discoverControlServer(force = false) {
  const now = Date.now();
  if (!force && cachedBridge.token && now - cachedBridge.checkedAt < CACHE_TTL_MS) {
    return cachedBridge;
  }

  if (process.env.OBSERVATORY_CONTROL_URL) {
    const explicitUrl = process.env.OBSERVATORY_CONTROL_URL.replace(/\/+$/, '');
    const hit = await probeEndpoint(explicitUrl, 1000);
    if (hit) {
      cachedBridge = hit;
      return hit;
    }
    cachedBridge = { baseUrl: null, token: null, pid: null, checkedAt: now };
    return null;
  }

  if (cachedBridge.baseUrl) {
    const quick = await probeEndpoint(cachedBridge.baseUrl, 500);
    if (quick) {
      cachedBridge = quick;
      return quick;
    }
  }

  const probes = await Promise.all(
    DEFAULT_CONTROL_PORTS.map((port) => probeEndpoint(`http://127.0.0.1:${port}`, 450))
  );
  const found = probes.find(Boolean) || null;
  if (found) {
    cachedBridge = found;
    return found;
  }

  cachedBridge = { baseUrl: null, token: null, pid: null, checkedAt: now };
  return null;
}

/**
 * Returns browser-safe capability metadata. Control token never leaves the server.
 */
export async function getSanitizedCapabilities() {
  const bridge = await discoverControlServer(true);
  if (!bridge) {
    return {
      control_enabled: false,
      can_terminate: false,
      can_toggle_permissions: false,
      pid: null,
      port: null,
      mode: 'headless_or_offline',
    };
  }

  let port = null;
  try {
    port = Number(new URL(bridge.baseUrl).port) || null;
  } catch {
    port = null;
  }

  return {
    control_enabled: true,
    can_terminate: bridge.can_terminate,
    can_toggle_permissions: bridge.can_toggle_permissions,
    pid: bridge.pid,
    port,
    mode: 'serve',
  };
}

/**
 * Forwards a control POST action server-side with the cached X-Observatory-Token.
 * Refreshes capability token once automatically if upstream returns 403 (e.g. daemon restart).
 */
export async function forwardControlPost(endpoint, payload) {
  let bridge = await discoverControlServer(false);
  if (!bridge) {
    bridge = await discoverControlServer(true);
  }
  if (!bridge) {
    return {
      status: 503,
      data: {
        ok: false,
        message: 'Control server unavailable. Start backend with acquired.py --serve to enable actions.',
      },
    };
  }

  const attempt = async (targetBridge) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${targetBridge.baseUrl}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Observatory-Token': targetBridge.token,
        },
        body: JSON.stringify(payload || {}),
        signal: controller.signal,
      });
      const data = await res
        .json()
        .catch(() => ({ ok: false, message: 'Invalid JSON returned by control server.' }));
      return { status: res.status, data };
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let result = await attempt(bridge);
    if (result.status === 403 && String(result.data?.message || '').toLowerCase().includes('token')) {
      const refreshed = await discoverControlServer(true);
      if (refreshed) {
        result = await attempt(refreshed);
      }
    }
    return result;
  } catch {
    cachedBridge = { baseUrl: null, token: null, pid: null, checkedAt: 0 };
    return {
      status: 503,
      data: {
        ok: false,
        message: 'Lost connection to Observatory control server.',
      },
    };
  }
}
