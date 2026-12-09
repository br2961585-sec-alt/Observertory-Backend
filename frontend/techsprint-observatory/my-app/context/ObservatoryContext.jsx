'use client';

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useSyncExternalStore,
} from 'react';

const ObservatoryContext = createContext(null);
const THEME_STORAGE_KEY = 'observatory-theme';
const THEME_EVENT = 'observatory-theme-change';
const PREFS_STORAGE_KEY = 'observatory-preferences';
const PREFS_EVENT = 'observatory-prefs-change';
const DEFAULT_PREFS = { visibleLayers: [1, 2, 3, 4], samplingIntervalMs: 1500 };
const DEFAULT_PREFS_JSON = JSON.stringify(DEFAULT_PREFS);

function parsePrefs(raw) {
  try {
    const parsed = JSON.parse(raw);
    const layers = Array.isArray(parsed?.visibleLayers)
      ? parsed.visibleLayers.filter((n) => [1, 2, 3, 4].includes(Number(n))).map(Number)
      : DEFAULT_PREFS.visibleLayers;
    const interval = Number(parsed?.samplingIntervalMs);
    return {
      visibleLayers: layers,
      samplingIntervalMs: Number.isFinite(interval) && interval >= 500 && interval <= 10000 ? interval : 1500,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function getClientPrefsRaw() {
  return window.localStorage.getItem(PREFS_STORAGE_KEY) || DEFAULT_PREFS_JSON;
}

function subscribePrefs(callback) {
  window.addEventListener(PREFS_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(PREFS_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function writePrefs(nextPrefs) {
  window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(nextPrefs));
  window.dispatchEvent(new Event(PREFS_EVENT));
}

function getClientTheme() {
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getClientThemeSource() {
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  return saved === 'light' || saved === 'dark' ? 'user' : 'system';
}

function subscribeTheme(callback) {
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener('storage', callback);
  mediaQuery.addEventListener('change', callback);
  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener('storage', callback);
    mediaQuery.removeEventListener('change', callback);
  };
}

export function ObservatoryProvider({ children }) {
  const [telemetry, setTelemetry] = useState(null);
  const [telemetryStatus, setTelemetryStatus] = useState('loading'); // 'loading' | 'live' | 'stale' | 'snapshot' | 'offline'
  const [telemetryError, setTelemetryError] = useState(null);
  const [controlCapabilities, setControlCapabilities] = useState({
    control_enabled: false,
    can_terminate: false,
    can_toggle_permissions: false,
    pid: null,
    port: null,
    mode: 'headless_or_offline',
  });

  const [selectedAppId, setSelectedAppId] = useState(null);
  const [hoveredAppId, setHoveredAppId] = useState(null);
  const [focusedSectorKey, setFocusedSectorKey] = useState(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);

  const [runningOnly, setRunningOnly] = useState(true);
  const [accessFilter, setAccessFilter] = useState('all'); // 'all' | 'hardware' | 'location' | 'files'
  const [filterQuery, setFilterQuery] = useState('');

  const [isPolling, setIsPolling] = useState(true);

  const inflightTelemetryRef = useRef(false);
  const mountedRef = useRef(true);

  const prefsRaw = useSyncExternalStore(subscribePrefs, getClientPrefsRaw, () => DEFAULT_PREFS_JSON);
  const { visibleLayers, samplingIntervalMs } = useMemo(() => parsePrefs(prefsRaw), [prefsRaw]);

  const theme = useSyncExternalStore(subscribeTheme, getClientTheme, () => 'light');
  const themeSource = useSyncExternalStore(
    subscribeTheme,
    getClientThemeSource,
    () => 'system'
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshTelemetry = useCallback(async ({ force = false } = {}) => {
    if (!force && inflightTelemetryRef.current) return null;
    inflightTelemetryRef.current = true;
    try {
      const res = await fetch('/api/telemetry', { cache: 'no-store' });
      const payload = await res.json();
      if (!mountedRef.current) return null;

      if (res.ok && payload && Array.isArray(payload.apps)) {
        setTelemetry(payload);
        setTelemetryStatus(payload.freshness || 'live');
        setTelemetryError(null);
        return payload;
      }

      setTelemetryStatus('offline');
      setTelemetryError(payload?.message || 'collector.json unavailable');
      return null;
    } catch {
      if (mountedRef.current) {
        setTelemetryStatus('offline');
        setTelemetryError('Unable to reach /api/telemetry');
      }
      return null;
    } finally {
      inflightTelemetryRef.current = false;
    }
  }, []);

  const refreshCapabilities = useCallback(async () => {
    try {
      const res = await fetch('/api/control/capabilities', { cache: 'no-store' });
      const caps = await res.json();
      if (mountedRef.current && res.ok && caps) {
        setControlCapabilities(caps);
      }
    } catch {
      // Headless or backend offline
    }
  }, []);

  useEffect(() => {
    const initialKick = window.setTimeout(() => {
      refreshTelemetry();
      refreshCapabilities();
    }, 0);

    if (!isPolling) {
      return () => window.clearTimeout(initialKick);
    }

    const telemetryTimer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        refreshTelemetry();
      }
    }, samplingIntervalMs);

    const capsTimer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        refreshCapabilities();
      }
    }, 10000);

    return () => {
      window.clearTimeout(initialKick);
      window.clearInterval(telemetryTimer);
      window.clearInterval(capsTimer);
    };
  }, [isPolling, samplingIntervalMs, refreshTelemetry, refreshCapabilities]);

  const setTheme = useCallback((nextTheme) => {
    if (nextTheme !== 'light' && nextTheme !== 'dark') return;
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    document.documentElement.dataset.theme = nextTheme;
    window.dispatchEvent(new Event(THEME_EVENT));
  }, []);

  const toggleTheme = useCallback(() => {
    const next = getClientTheme() === 'dark' ? 'light' : 'dark';
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
    document.documentElement.dataset.theme = next;
    window.dispatchEvent(new Event(THEME_EVENT));
  }, []);

  const resetThemeToSystem = useCallback(() => {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.dataset.theme = getClientTheme();
    window.dispatchEvent(new Event(THEME_EVENT));
  }, []);

  const togglePolling = useCallback(() => {
    setIsPolling((prev) => !prev);
  }, []);

  const toggleLayer = useCallback((layerId) => {
    const current = parsePrefs(getClientPrefsRaw());
    const exists = current.visibleLayers.includes(layerId);
    const nextLayers = exists
      ? current.visibleLayers.filter((id) => id !== layerId)
      : [...current.visibleLayers, layerId].sort((a, b) => a - b);
    writePrefs({ ...current, visibleLayers: nextLayers });
  }, []);

  const setSamplingIntervalMs = useCallback((nextMs) => {
    const current = parsePrefs(getClientPrefsRaw());
    const valid = Number(nextMs);
    writePrefs({
      ...current,
      samplingIntervalMs: Number.isFinite(valid) && valid >= 500 && valid <= 10000 ? valid : 1500,
    });
  }, []);

  const resetPreferences = useCallback(() => {
    window.localStorage.removeItem(PREFS_STORAGE_KEY);
    window.dispatchEvent(new Event(PREFS_EVENT));
  }, []);

  const selectApp = useCallback((appOrId) => {
    const id = typeof appOrId === 'string' ? appOrId : appOrId?.id || null;
    setSelectedAppId(id);
    if (id) {
      setIsInspectorOpen(true);
    }
  }, []);

  const clearSelectedApp = useCallback(() => {
    setSelectedAppId(null);
    setIsInspectorOpen(false);
  }, []);

  const apps = useMemo(() => telemetry?.apps || [], [telemetry]);

  const selectedApp = useMemo(() => {
    if (!selectedAppId) return null;
    return apps.find((a) => a.id === selectedAppId) || null;
  }, [apps, selectedAppId]);

  const filteredApps = useMemo(() => {
    const query = filterQuery.toLowerCase().trim();
    return apps.filter((app) => {
      const ring = app.spatial?.effective_ring || app.spatial?.ring || 2;
      if (!visibleLayers.includes(ring)) return false;
      if (runningOnly && !app.is_running) return false;
      if (accessFilter === 'hardware' && !app.has_active_hardware) return false;
      if (accessFilter === 'location' && !app.has_active_location) return false;
      if (accessFilter === 'files' && !app.file_reach?.has_access) return false;

      if (!query) return true;
      return (
        app.app_name.toLowerCase().includes(query) ||
        app.process_name.toLowerCase().includes(query) ||
        app.path.toLowerCase().includes(query) ||
        app.spatial.zone.toLowerCase().includes(query) ||
        app.pids.some((p) => String(p).includes(query))
      );
    });
  }, [apps, filterQuery, visibleLayers, runningOnly, accessFilter]);

  const terminateProcess = useCallback(
    async (pids, includeChildren = true) => {
      const res = await fetch('/api/control/terminate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pids, include_children: includeChildren }),
      });
      const data = await res
        .json()
        .catch(() => ({ ok: false, message: 'Invalid response from control endpoint.' }));
      if (res.status === 503) {
        await refreshCapabilities();
      }
      await refreshTelemetry({ force: true });
      return { status: res.status, data };
    },
    [refreshTelemetry, refreshCapabilities]
  );

  const setCapabilityPermission = useCallback(
    async ({ capability, state, packageFamilyName = '', confirmNonPackaged = false }) => {
      const res = await fetch('/api/control/permission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          capability,
          state,
          package_family_name: packageFamilyName,
          confirm_nonpackaged: confirmNonPackaged,
        }),
      });
      const data = await res
        .json()
        .catch(() => ({ ok: false, message: 'Invalid response from control endpoint.' }));
      if (res.status === 503) {
        await refreshCapabilities();
      }
      if (res.ok && data?.ok) {
        await refreshTelemetry({ force: true });
      }
      return { status: res.status, data };
    },
    [refreshTelemetry, refreshCapabilities]
  );

  const openWindowsPrivacySettings = useCallback(
    async (capability) => {
      const res = await fetch('/api/control/open-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ capability }),
      });
      const data = await res
        .json()
        .catch(() => ({ ok: false, message: 'Invalid response from control endpoint.' }));
      if (res.status === 503) {
        await refreshCapabilities();
      }
      return { status: res.status, data };
    },
    [refreshCapabilities]
  );

  const value = {
    telemetry,
    telemetryStatus,
    telemetryError,
    meta: telemetry?.meta || null,
    skeleton: telemetry?.skeleton || null,
    fileSummary: telemetry?.file_summary || null,
    locationStatus: telemetry?.location_status || null,
    nonpackagedPermissions: telemetry?.nonpackaged_permissions || null,
    apps,
    filteredApps,
    controlCapabilities,
    selectedAppId,
    selectedApp,
    selectApp,
    clearSelectedApp,
    hoveredAppId,
    setHoveredAppId,
    focusedSectorKey,
    setFocusedSectorKey,
    isInspectorOpen,
    setIsInspectorOpen,
    visibleLayers,
    toggleLayer,
    runningOnly,
    setRunningOnly,
    accessFilter,
    setAccessFilter,
    filterQuery,
    setFilterQuery,
    isPolling,
    togglePolling,
    samplingIntervalMs,
    setSamplingIntervalMs,
    resetPreferences,
    refreshTelemetry,
    refreshCapabilities,
    terminateProcess,
    setCapabilityPermission,
    openWindowsPrivacySettings,
    theme,
    themeSource,
    setTheme,
    toggleTheme,
    resetThemeToSystem,
  };

  return (
    <ObservatoryContext.Provider value={value}>
      {children}
    </ObservatoryContext.Provider>
  );
}

export function useObservatory() {
  const context = useContext(ObservatoryContext);
  if (!context) {
    throw new Error('useObservatory must be used within an ObservatoryProvider');
  }
  return context;
}
