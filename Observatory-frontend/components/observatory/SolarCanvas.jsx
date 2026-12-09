'use client';

import { useEffect, useRef } from 'react';
import {
  RotateCcw,
  Search,
  X,
  ShieldAlert,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import { mountBotonyRadar } from '../../lib/botonyRenderer';
import './botony-radar.css';

const LEGEND_RINGS = [
  { ring: 1, label: 'R1 Core', color: '#33506e' },
  { ring: 2, label: 'R2 Drive', color: '#3d7ea6' },
  { ring: 3, label: 'R3 Profile', color: '#6d5bb0' },
  { ring: 4, label: 'R4 UserDir', color: '#2f8f7c' },
];

/**
 * Main Dashboard Sunburst Chart (Botony 4-Tier Privacy Radar).
 * Directly consumes V2 AssemblyEngine geometry and renders the D3 v7 sunburst
 * from reference/botony.js, replacing the previous monochrome tree chart.
 */
export default function SolarCanvas() {
  const {
    telemetry,
    telemetryStatus,
    hostInfo,
    visibleLayers,
    toggleLayer,
    filterQuery,
    setFilterQuery,
    setPrivacyFilter,
    selectedNodeId,
    selectNodeById,
    controlCaps,
    terminateProcesses,
    toggleAppPermission,
    openPrivacySettings,
  } = useObservatory();

  const containerRef = useRef(null);
  const svgRef = useRef(null);
  const tooltipRef = useRef(null);
  const statusPillRef = useRef(null);
  const srStatusRef = useRef(null);
  const radarRef = useRef(null);

  const callbacksRef = useRef({
    selectNodeById,
    terminateProcesses,
    toggleAppPermission,
    openPrivacySettings,
  });

  useEffect(() => {
    callbacksRef.current = {
      selectNodeById,
      terminateProcesses,
      toggleAppPermission,
      openPrivacySettings,
    };
  }, [selectNodeById, terminateProcesses, toggleAppPermission, openPrivacySettings]);

  useEffect(() => {
    if (!containerRef.current || !svgRef.current || !tooltipRef.current) {
      return undefined;
    }

    const controller = mountBotonyRadar({
      containerEl: containerRef.current,
      svgEl: svgRef.current,
      tooltipEl: tooltipRef.current,
      statusPillEl: statusPillRef.current,
      srStatusEl: srStatusRef.current,
      showExpandedTooltip: false,
      onSelectNode: (id) => callbacksRef.current.selectNodeById(id, Boolean(id)),
      onTerminate: (pids) => callbacksRef.current.terminateProcesses(pids),
      onTogglePermission: (opts) => callbacksRef.current.toggleAppPermission(opts),
      onOpenSettings: (cap) => callbacksRef.current.openPrivacySettings(cap),
    });

    radarRef.current = controller;
    return () => {
      controller.destroy();
      radarRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!radarRef.current) return;
    radarRef.current.update({
      telemetry,
      telemetryStatus,
      visibleLayers,
      filterQuery,
      controlCaps,
    });
  }, [telemetry, telemetryStatus, visibleLayers, filterQuery, controlCaps]);

  useEffect(() => {
    if (!radarRef.current) return;
    radarRef.current.setSelectedNodeId(selectedNodeId);
  }, [selectedNodeId]);

  const activeAlerts =
    (telemetry?.meta?.active_hardware_count || 0) +
    (telemetry?.meta?.active_location_count || 0);

  return (
    <div className="w-full h-full flex flex-col overflow-hidden bg-[var(--background)]">
      {/* Compact Dashboard Radar Toolbar */}
      <div className="relative z-20 px-3 sm:px-4 py-2 border-b-2 border-[var(--border-color)] bg-[var(--card-bg)] flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {LEGEND_RINGS.map((item) => {
            const enabled = visibleLayers.includes(item.ring);
            return (
              <button
                key={item.ring}
                type="button"
                onClick={() => toggleLayer(item.ring)}
                title={`Click to ${enabled ? 'hide' : 'show'} ${item.label}`}
                aria-pressed={enabled}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border border-[var(--border-color)] cursor-pointer transition ${
                  enabled
                    ? 'bg-[var(--surface-subtle)] text-[var(--foreground)] hover:bg-[var(--card-bg)]'
                    : 'bg-[var(--surface-muted)] text-[var(--subtle-text)] opacity-45 line-through'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span>{item.label}</span>
              </button>
            );
          })}

          {activeAlerts > 0 && (
            <button
              type="button"
              onClick={() => setPrivacyFilter('sensors')}
              title="Filter sidebar to live hardware/location sensors"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-[#ff0055]/15 text-[#ff4d88] border border-[#ff0055]/45 cursor-pointer hover:bg-[#ff0055]/25 transition"
            >
              <ShieldAlert className="w-3 h-3" /> {activeAlerts} SENSOR LIVE
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto lg:w-56 xl:w-64 shrink-0">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[var(--subtle-text)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="radar-spotlight-input"
              name="radar-spotlight"
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Spotlight app or PID..."
              aria-label="Spotlight running applications on radar"
              className="w-full pl-8 pr-7 py-1 text-xs font-mono rounded-full border-2 border-[var(--border-color)] bg-[var(--surface-subtle)] text-[var(--foreground)] placeholder:text-[var(--subtle-text)] focus:outline-none focus:bg-[var(--card-bg)]"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                aria-label="Clear radar spotlight"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--subtle-text)] hover:text-[var(--foreground)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Archived/Different-Host Snapshot Banner */}
      {hostInfo?.snapshotMismatch && (
        <div className="relative z-20 px-4 py-1.5 bg-amber-500/15 border-b border-amber-500/40 text-amber-200 text-[11px] font-mono flex items-center justify-between gap-3 shrink-0">
          <span className="truncate">
            Viewing archived snapshot from <strong>{hostInfo.snapshotUser}</strong> (logged in as{' '}
            <strong>{hostInfo.localUser}</strong>). Run{' '}
            <code className="text-white">start_full_dashboard.bat</code> or{' '}
            <code className="text-white">python acquired.py 1.5 --serve</code> for live local data.
          </span>
        </div>
      )}

      {/* Main Botony 4-Tier D3 Sunburst Stage */}
      <div ref={containerRef} id="botony-container" className="botony-surface flex-1 min-h-0">
        <header
          ref={statusPillRef}
          id="status-pill"
          className="status-pill"
          data-state="connecting"
          aria-label="Telemetry status"
        >
          <span className="status-led" aria-hidden="true" />
          <span className="status-brand">Botony Radar</span>
          <span className="status-word">connecting</span>
        </header>

        <svg
          ref={svgRef}
          id="botony-svg"
          className="botony-svg"
          role="group"
          aria-labelledby="chart-title chart-desc"
        >
          <title id="chart-title">Observatory live privacy radar</title>
          <desc id="chart-desc">
            Four concentric rings place running applications by their physical launch directory:
            Windows core, drive space, user profiles, and user subdirectories. Each dot is one
            application. Hover or click a dot for permissions and process controls.
          </desc>
          <defs>
            <filter id="glow-warm-yellow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="4" result="blur1" />
              <feGaussianBlur stdDeviation="11" result="blur2" />
              <feMerge>
                <feMergeNode in="blur2" />
                <feMergeNode in="blur1" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <filter id="glow-alarm" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="4" result="alarmBlur" />
              <feMerge>
                <feMergeNode in="alarmBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <filter id="glow-violet" x="-70%" y="-70%" width="240%" height="240%">
              <feGaussianBlur stdDeviation="3.4" result="violetBlur" />
              <feMerge>
                <feMergeNode in="violetBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
        </svg>

        {/* Floating Zoom Controls inside Radar Stage */}
        <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1 rounded-lg border border-slate-600/35 bg-slate-900/80 p-1 backdrop-blur-md shadow-lg">
          <button
            type="button"
            onClick={() => radarRef.current?.zoomIn()}
            title="Zoom in"
            aria-label="Zoom in radar"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-700/70 cursor-pointer transition"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => radarRef.current?.zoomOut()}
            title="Zoom out"
            aria-label="Zoom out radar"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-700/70 cursor-pointer transition"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-4 bg-slate-600/40" />
          <button
            type="button"
            onClick={() => radarRef.current?.resetZoom()}
            title="Reset zoom & pan (or double-click canvas)"
            aria-label="Reset radar zoom"
            className="px-2 py-1 rounded text-[10px] font-mono font-bold text-slate-200 hover:text-white hover:bg-slate-700/70 flex items-center gap-1 cursor-pointer transition"
          >
            <RotateCcw className="w-3 h-3 text-[#ff5714]" />
            <span>Reset</span>
          </button>
        </div>

        <div
          ref={tooltipRef}
          id="tooltip"
          className="botony-tooltip"
          role="tooltip"
          aria-hidden="true"
        />
        <p
          ref={srStatusRef}
          id="sr-status"
          className="sr-only"
          aria-live="polite"
          aria-atomic="true"
        />

        {!telemetry && telemetryStatus === 'offline' && (
          <div className="absolute inset-0 z-30 flex items-center justify-center p-6 pointer-events-none">
            <div className="pointer-events-auto max-w-md w-full rounded-2xl border-2 border-slate-600/50 bg-slate-950/92 backdrop-blur-md p-5 text-slate-200 shadow-2xl space-y-3">
              <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#ff5714]">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                {hostInfo && !hostInfo.isWindows
                  ? 'Windows Host Required for Live Daemon'
                  : 'Waiting for Observatory Backend'}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {hostInfo && !hostInfo.isWindows
                  ? `Running UI on ${hostInfo.platform}. Start Observatory on Windows 10/11 or place a collector.json snapshot in the backend folder.`
                  : 'No live collector.json snapshot or daemon detected on ports 8765–8775. Launch both services together or start the Python telemetry daemon:'}
              </p>
              <div className="rounded-lg bg-slate-900 border border-slate-700/70 p-2.5 text-[11px] font-mono text-slate-100 space-y-1">
                <div>Observatory-frontend\start_full_dashboard.bat</div>
                <div className="text-slate-400">or: python acquired.py 1.5 --serve</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Legend & Freshness Strip */}
      <div className="relative z-20 px-4 py-1.5 border-t-2 border-[var(--border-color)] bg-[var(--card-bg)] flex items-center justify-between gap-3 text-[10.5px] font-mono text-[var(--muted-text)] shrink-0">
        <div className="flex items-center gap-3 min-w-0 truncate">
          <span className="inline-flex items-center gap-1 shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#ff0055]" /> Mic/Cam
          </span>
          <span className="inline-flex items-center gap-1 shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#dc2626]" /> Location
          </span>
          <span className="inline-flex items-center gap-1 shrink-0">
            <span className="w-2 h-2 rounded-full bg-[#a855f7]" /> File Reach
          </span>
          <span className="hidden xl:inline text-[var(--subtle-text)] truncate">
            · Click dot to inspect · Scroll/Drag to zoom
          </span>
        </div>
        <div className="shrink-0 font-bold text-[var(--foreground)]">
          {telemetry?.meta?.scan_time
            ? `SCAN ${telemetry.meta.scan_time}`
            : telemetryStatus.toUpperCase()}
        </div>
      </div>
    </div>
  );
}
