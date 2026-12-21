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
import {
  AssemblyEngine,
  getApiBaseUrl,
  getCollectorUrl,
  normalizeTelemetryApps,
} from '../lib/telemetryAdapter';

const ObservatoryContext = createContext(null);
const THEME_STORAGE_KEY = 'observatory-theme';
const THEME_EVENT = 'observatory-theme-change';
const PREFS_STORAGE_KEY = 'observatory-prefs';

function loadSavedPrefs() {
  if (typeof window === 'undefined') {
    return { visibleLayers: [1, 2, 3, 4], pollIntervalMs: 1500 };
  }
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { visibleLayers: [1, 2, 3, 4], pollIntervalMs: 1500 };
    const parsed = JSON.parse(raw);
    const layers = Array.isArray(parsed.visibleLayers)
      ? parsed.visibleLayers.filter((n) => [1, 2, 3, 4].includes(n))
      : [1, 2, 3, 4];
    const interval = [500, 1500, 3000, 5000].includes(Number(parsed.pollIntervalMs))
      ? Number(parsed.pollIntervalMs)
      : 1500;
    return { visibleLayers: layers, pollIntervalMs: interval };
  } catch {
    return { visibleLayers: [1, 2, 3, 4], pollIntervalMs: 1500 };
  }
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
  const [telemetryStatus, setTelemetryStatus] = useState('connecting');
  const [hostInfo, setHostInfo] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [visibleLayers, setVisibleLayers] = useState([1, 2, 3, 4]);
  const [isSimulating, setIsSimulating] = useState(true);
  const [pollIntervalMs, setPollIntervalMs] = useState(1500);
  const [filterQuery, setFilterQuery] = useState('');
  const [privacyFilter, setPrivacyFilter] = useState('running'); // 'running' | 'all' | 'sensors' | 'file_reach'
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [controlCaps, setControlCaps] = useState({
    control_enabled: false,
    token: null,
    port: null,
    can_terminate: false,
    can_toggle_permissions: false,
  });

  const engineRef = useRef(null);

  const theme = useSyncExternalStore(subscribeTheme, getClientTheme, () => 'dark');
  const themeSource = useSyncExternalStore(
    subscribeTheme,
    getClientThemeSource,
    () => 'system'
  );

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const prefs = loadSavedPrefs();
    const timer = window.setTimeout(() => {
      setVisibleLayers(prefs.visibleLayers);
      setPollIntervalMs(prefs.pollIntervalMs);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({ visibleLayers, pollIntervalMs })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [visibleLayers, pollIntervalMs]);

  const loadCapabilities = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/capabilities`, { cache: 'no-store' });
      if (!res.ok) return;
      const caps = await res.json();
      if (caps) {
        setControlCaps({
          control_enabled: Boolean(caps.control_enabled),
          token: caps.token || null,
          pid: caps.pid || null,
          port: caps.port || null,
          can_terminate: Boolean(caps.can_terminate),
          can_toggle_permissions: Boolean(caps.can_toggle_permissions),
        });
        if (caps.host) {
          setHostInfo((prev) => prev || caps.host);
        }
      }
    } catch {
      // Static collector-only mode without --serve control server
    }
  }, []);

  useEffect(() => {
    const engine = new AssemblyEngine({
      collectorUrl: getCollectorUrl(),
      refreshInterval: pollIntervalMs,
    });
    engineRef.current = engine;

    engine.onStatus((status) => {
      if (status?.state === 'offline' || status?.state === 'connecting') {
        setTelemetryStatus(status.state);
      }
    });

    engine.onUpdate((payload) => {
      setTelemetry(payload);
      setTelemetryStatus(payload?.freshness || 'live');
      if (payload?.host) {
        setHostInfo(payload.host);
      }
    });

    const capsTimer = window.setTimeout(() => {
      loadCapabilities();
    }, 0);

    if (isSimulating) {
      engine.startPolling();
    } else {
      engine.fetchCollectorData().then((payload) => {
        if (payload) {
          engine.notifyListeners(payload);
        }
      });
    }

    return () => {
      window.clearTimeout(capsTimer);
      engine.stopPolling();
      engineRef.current = null;
    };
  }, [isSimulating, pollIntervalMs, loadCapabilities]);

  useEffect(() => {
    if (telemetryStatus === 'live' && !controlCaps.control_enabled) {
      const timer = window.setTimeout(() => {
        loadCapabilities();
      }, 250);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [telemetryStatus, controlCaps.control_enabled, loadCapabilities]);

  const refreshTelemetryNow = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return null;
    const fresh = await engine.fetchCollectorData();
    if (fresh) {
      engine.notifyListeners(fresh);
    }
    return fresh;
  }, []);

  const postControlAction = useCallback(async (endpoint, payload) => {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Observatory-Token': controlCaps.token || '',
        },
        body: JSON.stringify(payload),
      });
      const data = await res
        .json()
        .catch(() => ({ ok: false, message: 'Invalid server response.' }));
      return { status: res.status, data };
    } catch {
      return {
        status: 503,
        data: { ok: false, message: 'Unable to reach Observatory control endpoint.' },
      };
    }
  }, [controlCaps.token]);

  const terminateProcesses = useCallback(
    async (pids, includeChildren = true) => {
      const result = await postControlAction(`${getApiBaseUrl()}/api/terminate`, {
        pids,
        include_children: includeChildren,
      });
      if (result.data?.ok || result.data?.terminated_pids?.length) {
        await refreshTelemetryNow();
      }
      return result;
    },
    [postControlAction, refreshTelemetryNow]
  );

  const toggleAppPermission = useCallback(
    async ({
      capability,
      state,
      packageFamilyName = '',
      confirmNonpackaged = false,
    }) => {
      const result = await postControlAction(`${getApiBaseUrl()}/api/permission`, {
        capability,
        state,
        package_family_name: packageFamilyName,
        confirm_nonpackaged: confirmNonpackaged,
      });
      if (result.data?.ok) {
        await refreshTelemetryNow();
      }
      return result;
    },
    [postControlAction, refreshTelemetryNow]
  );

  const openPrivacySettings = useCallback(
    async (capability) => {
      return postControlAction(`${getApiBaseUrl()}/api/open-settings`, { capability });
    },
    [postControlAction]
  );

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

  const toggleSimulation = useCallback(() => {
    setIsSimulating((prev) => !prev);
  }, []);

  const apps = useMemo(
    () => normalizeTelemetryApps(telemetry),
    [telemetry]
  );

  const selectedNode = useMemo(() => {
    if (!selectedNodeId) return null;
    return apps.find((app) => app.id === selectedNodeId) || null;
  }, [apps, selectedNodeId]);

  const selectNodeById = useCallback((id, openDrawer = true) => {
    setSelectedNodeId(id || null);
    if (id && openDrawer) {
      setIsInspectorOpen(true);
    } else if (!id) {
      setIsInspectorOpen(false);
    }
  }, []);

  const selectNode = useCallback(
    (node) => {
      if (!node) {
        selectNodeById(null, false);
        return;
      }
      selectNodeById(node.id, true);
    },
    [selectNodeById]
  );

  const clearSelectedNode = useCallback(() => {
    setSelectedNodeId(null);
    setIsInspectorOpen(false);
  }, []);

  const toggleLayer = useCallback((layerId) => {
    setVisibleLayers((prev) =>
      prev.includes(layerId) ? prev.filter((id) => id !== layerId) : [...prev, layerId]
    );
  }, []);

  const filteredApps = useMemo(() => {
    const query = filterQuery.toLowerCase().trim();
    return apps.filter((app) => {
      if (!visibleLayers.includes(app.ring)) return false;

      if (privacyFilter === 'running' && !app.isRunning) return false;
      if (privacyFilter === 'sensors' && !app.hasLiveSensor) return false;
      if (privacyFilter === 'file_reach' && !app.fileReach) return false;

      if (!query) return true;
      return (
        app.app_name.toLowerCase().includes(query) ||
        app.process_name.toLowerCase().includes(query) ||
        app.path.toLowerCase().includes(query) ||
        app.sectorName.toLowerCase().includes(query) ||
        app.pids.some((pid) => String(pid).includes(query))
      );
    });
  }, [apps, visibleLayers, privacyFilter, filterQuery]);

  const value = {
    telemetry,
    telemetryStatus,
    hostInfo,
    meta: telemetry?.meta || null,
    skeleton: telemetry?.skeleton || null,
    fileSummary: telemetry?.file_summary || null,
    locationStatus: telemetry?.location_status || null,
    nonpackagedPermissions: telemetry?.nonpackaged_permissions || null,
    apps,
    filteredApps,
    selectedNodeId,
    selectedNode,
    selectNode,
    selectNodeById,
    clearSelectedNode,
    visibleLayers,
    toggleLayer,
    isSimulating,
    toggleSimulation,
    pollIntervalMs,
    setPollIntervalMs,
    refreshTelemetryNow,
    filterQuery,
    setFilterQuery,
    privacyFilter,
    setPrivacyFilter,
    isInspectorOpen,
    setIsInspectorOpen,
    controlCaps,
    loadCapabilities,
    terminateProcesses,
    toggleAppPermission,
    openPrivacySettings,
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
