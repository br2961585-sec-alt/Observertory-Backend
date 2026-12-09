'use client';

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useEffect,
  useSyncExternalStore,
} from 'react';
import { systemData as initialSystemData } from '../data/mockData';

const ObservatoryContext = createContext(null);
const THEME_STORAGE_KEY = 'observatory-theme';
const THEME_EVENT = 'observatory-theme-change';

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
  const [data, setData] = useState(initialSystemData);
  const [telemetry, setTelemetry] = useState(null);
  const [telemetryStatus, setTelemetryStatus] = useState('loading'); // 'loading' | 'live' | 'stale' | 'snapshot' | 'offline'
  const [selectedNode, setSelectedNode] = useState(null);
  const [visibleLayers, setVisibleLayers] = useState([1, 2, 3, 4]);
  const [isSimulating, setIsSimulating] = useState(true);
  const [filterQuery, setFilterQuery] = useState('');
  const [viewMode, setViewMode] = useState('focused'); // 'focused' | 'expanded'
  const [expandedRing, setExpandedRing] = useState(null); // null | 1 | 2 | 3
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);

  // Theme state synced via external store (localStorage + OS prefers-color-scheme fallback)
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
    let active = true;

    const loadTelemetry = async () => {
      try {
        const res = await fetch('/api/telemetry', { cache: 'no-store' });
        const payload = await res.json();
        if (!active) return;
        if (res.ok && payload && Array.isArray(payload.apps)) {
          setTelemetry(payload);
          setTelemetryStatus(payload.freshness || 'live');
        } else {
          setTelemetryStatus('offline');
        }
      } catch {
        if (active) {
          setTelemetryStatus('offline');
        }
      }
    };

    loadTelemetry();

    if (!isSimulating) {
      return () => {
        active = false;
      };
    }

    const timer = window.setInterval(loadTelemetry, 1500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isSimulating]);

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

  // Toggle telemetry sampling state
  const toggleSimulation = useCallback(() => {
    setIsSimulating((prev) => !prev);
  }, []);

  // Select a node (app, connection, permission, or sector)
  const selectNode = useCallback((node) => {
    setSelectedNode(node);
    if (node) {
      setIsInspectorOpen(true);
    }
  }, []);

  // Clear selected node
  const clearSelectedNode = useCallback(() => {
    setSelectedNode(null);
    setIsInspectorOpen(false);
  }, []);

  // Toggle visibility of a specific directory ring layer
  const toggleLayer = useCallback((layerId) => {
    setVisibleLayers((prev) =>
      prev.includes(layerId) ? prev.filter((id) => id !== layerId) : [...prev, layerId]
    );
  }, []);

  // Update process classification status
  const updateAppRisk = useCallback((appId, newRisk) => {
    setData((prev) => ({
      ...prev,
      apps: prev.apps.map((app) =>
        app.id === appId ? { ...app, riskLevel: newRisk } : app
      ),
    }));
    setSelectedNode((prev) =>
      prev && prev.id === appId ? { ...prev, riskLevel: newRisk } : prev
    );
  }, []);

  // Terminate process in active session state
  const terminateApp = useCallback((appId) => {
    setData((prev) => ({
      ...prev,
      apps: prev.apps.map((app) =>
        app.id === appId
          ? {
              ...app,
              status: 'terminated',
              cpu: 0,
              logs: [
                ...(app.logs || []),
                `[${new Date().toLocaleTimeString()}] SIGTERM received: Process terminated.`,
              ],
            }
          : app
      ),
    }));
    setSelectedNode((prev) =>
      prev && prev.id === appId
        ? {
            ...prev,
            status: 'terminated',
            cpu: 0,
            logs: [
              ...(prev.logs || []),
              `[${new Date().toLocaleTimeString()}] SIGTERM received: Process terminated.`,
            ],
          }
        : prev
    );
  }, []);

  // Restart process in active session state
  const restartApp = useCallback((appId) => {
    setData((prev) => ({
      ...prev,
      apps: prev.apps.map((app) =>
        app.id === appId
          ? {
              ...app,
              status: 'running',
              cpu: +(Math.random() * 8 + 2).toFixed(1),
              logs: [
                ...(app.logs || []),
                `[${new Date().toLocaleTimeString()}] RESTART: Process active.`,
              ],
            }
          : app
      ),
    }));
    setSelectedNode((prev) =>
      prev && prev.id === appId
        ? {
            ...prev,
            status: 'running',
            cpu: +(Math.random() * 8 + 2).toFixed(1),
            logs: [
              ...(prev.logs || []),
              `[${new Date().toLocaleTimeString()}] RESTART: Process active.`,
            ],
          }
        : prev
    );
  }, []);

  // Filtered applications list based on search bar query
  const filteredApps = useMemo(() => {
    const query = filterQuery.toLowerCase().trim();
    if (!query) return data.apps;
    return data.apps.filter(
      (app) =>
        app.name.toLowerCase().includes(query) ||
        app.pid.toString().includes(query) ||
        app.directoryTier.toLowerCase().includes(query) ||
        app.description.toLowerCase().includes(query)
    );
  }, [data.apps, filterQuery]);

  const value = {
    system: data.system,
    apps: data.apps,
    filteredApps,
    telemetry,
    telemetryStatus,
    permissions: data.permissions,
    connections: data.connections,
    protection: data.protection,
    selectedNode,
    selectNode,
    clearSelectedNode,
    visibleLayers,
    toggleLayer,
    isSimulating,
    toggleSimulation,
    filterQuery,
    setFilterQuery,
    updateAppRisk,
    terminateApp,
    restartApp,
    viewMode,
    setViewMode,
    expandedRing,
    setExpandedRing,
    isInspectorOpen,
    setIsInspectorOpen,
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
