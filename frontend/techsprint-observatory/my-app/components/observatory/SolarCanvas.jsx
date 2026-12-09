'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import Image from 'next/image';
import { ZoomIn, ZoomOut, RotateCcw, RefreshCw, AlertTriangle } from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';
import AssemblyEngine, { RING_DEFS } from '../../lib/assembly';

const TAU = Math.PI * 2;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 3.5;

function describeAnnularSector(cx, cy, innerR, outerR, startAngle, endAngle) {
  const span = endAngle - startAngle;
  if (span >= TAU - 0.001) {
    if (innerR <= 0.5) {
      const r = Math.max(outerR, 1);
      return [
        `M ${cx} ${cy - r}`,
        `A ${r} ${r} 0 1 1 ${cx} ${cy + r}`,
        `A ${r} ${r} 0 1 1 ${cx} ${cy - r}`,
        'Z',
      ].join(' ');
    }
    const mid = startAngle + Math.PI;
    return [
      describeAnnularSector(cx, cy, innerR, outerR, startAngle, mid - 0.0005),
      describeAnnularSector(cx, cy, innerR, outerR, mid + 0.0005, endAngle),
    ].join(' ');
  }

  const p1x = cx + outerR * Math.sin(startAngle);
  const p1y = cy - outerR * Math.cos(startAngle);
  const p2x = cx + outerR * Math.sin(endAngle);
  const p2y = cy - outerR * Math.cos(endAngle);
  const p3x = cx + innerR * Math.sin(endAngle);
  const p3y = cy - innerR * Math.cos(endAngle);
  const p4x = cx + innerR * Math.sin(startAngle);
  const p4y = cy - innerR * Math.cos(startAngle);
  const largeArc = span > Math.PI ? 1 : 0;

  if (innerR <= 0.5) {
    return [
      `M ${cx.toFixed(2)} ${cy.toFixed(2)}`,
      `L ${p1x.toFixed(2)} ${p1y.toFixed(2)}`,
      `A ${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 ${largeArc} 1 ${p2x.toFixed(2)} ${p2y.toFixed(2)}`,
      'Z',
    ].join(' ');
  }

  return [
    `M ${p1x.toFixed(2)} ${p1y.toFixed(2)}`,
    `A ${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 ${largeArc} 1 ${p2x.toFixed(2)} ${p2y.toFixed(2)}`,
    `L ${p3x.toFixed(2)} ${p3y.toFixed(2)}`,
    `A ${innerR.toFixed(2)} ${innerR.toFixed(2)} 0 ${largeArc} 0 ${p4x.toFixed(2)} ${p4y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/**
 * Deterministic bounded collision separation so dense sectors keep readable spacing
 * without floating randomly across 1.5s polls.
 */
function relaxNodePositions(nodes, geometry, cx, cy) {
  if (!geometry || !nodes || nodes.length === 0) return [];

  const rings = geometry.rings || [];
  const sectorMap = new Map((geometry.sectors || []).map((s) => [s.key, s]));

  const placed = nodes.map((node) => ({
    ...node,
    x: node.targetX,
    y: node.targetY,
  }));

  for (let iter = 0; iter < 10; iter += 1) {
    for (let i = 0; i < placed.length; i += 1) {
      const a = placed[i];
      for (let j = i + 1; j < placed.length; j += 1) {
        const b = placed[j];
        if (a.ring !== b.ring) continue;
        const minDist = a.radius + b.radius + (a.isDull && b.isDull ? 3.5 : 5);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= minDist) continue;
        const nx = dist > 0.01 ? dx / dist : Math.cos((i + j) * 0.7);
        const ny = dist > 0.01 ? dy / dist : Math.sin((i + j) * 0.7);
        const push = (minDist - dist) * 0.5;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }

    // Clamp nodes inside their assigned ring band & sector wedge
    for (const node of placed) {
      const ringDef = rings[node.ring - 1];
      if (!ringDef) continue;
      const dx = node.x - cx;
      const dy = node.y - cy;
      const dist = Math.hypot(dx, dy) || 0.001;

      if (node.ring === 1) {
        const limit = Math.max(ringDef.r1 - Math.max(12, node.radius + 2), 8);
        if (dist > limit) {
          node.x = cx + (dx / dist) * limit;
          node.y = cy + (dy / dist) * limit;
        }
        continue;
      }

      const labelInset =
        sectorMap.get(node.sectorKey)?.label?.visible &&
        !sectorMap.get(node.sectorKey)?.label?.outside
          ? 16
          : 0;
      const minR = ringDef.r0 + node.radius + 1.5;
      const maxR = Math.max(ringDef.r1 - node.radius - 1.5 - labelInset, minR);
      const containedR = Math.min(maxR, Math.max(minR, dist));

      let angle = Math.atan2(dx, -dy);
      if (angle < 0) angle += TAU;

      const sector = node.sectorKey ? sectorMap.get(node.sectorKey) : null;
      if (sector && sector.span < TAU - 0.02) {
        const padA = Math.min(
          Math.max((node.radius + 2) / Math.max(containedR, 1), 0.012),
          sector.span * 0.3
        );
        const mid = (sector.startAngle + sector.endAngle) / 2;
        const halfSpan = Math.max(
          (sector.endAngle - sector.startAngle - 2 * padA) / 2,
          0.002
        );
        const delta = ((angle - mid + Math.PI * 3) % TAU) - Math.PI;
        if (Math.abs(delta) > halfSpan) {
          angle = mid + Math.sign(delta) * halfSpan;
        }
      }

      node.x = cx + containedR * Math.sin(angle);
      node.y = cy - containedR * Math.cos(angle);
    }
  }

  return placed;
}

function permBadgeStyle(perm, active) {
  if (active) {
    return { text: 'LIVE', cls: 'bg-pink-500/20 text-pink-200 border-pink-500/40' };
  }
  if (perm === 'Deny') {
    return { text: 'Denied', cls: 'bg-red-500/20 text-red-200 border-red-500/40' };
  }
  if (perm === 'Allow') {
    return { text: 'Allowed', cls: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35' };
  }
  if (perm === 'Prompt') {
    return { text: 'Prompt', cls: 'bg-amber-500/20 text-amber-200 border-amber-500/35' };
  }
  return { text: 'Unknown', cls: 'bg-slate-500/20 text-slate-300 border-slate-500/35' };
}

/**
 * Observatory V2 4-Tier Spatial Privacy Sunburst Radar
 * Built directly over backend-v2/assembly.js geometry & reference/botony.js semantics.
 */
export default function SolarCanvas() {
  const {
    telemetry,
    telemetryStatus,
    telemetryError,
    apps,
    filteredApps,
    visibleLayers,
    filterQuery,
    runningOnly,
    accessFilter,
    selectedApp,
    selectApp,
    clearSelectedApp,
    hoveredAppId,
    setHoveredAppId,
    focusedSectorKey,
    setFocusedSectorKey,
    refreshTelemetry,
  } = useObservatory();

  const containerRef = useRef(null);
  const nodeBtnRefs = useRef(new Map());
  const dragStateRef = useRef(null);
  const panDraggedRef = useRef(false);

  const [engine] = useState(() => new AssemblyEngine({ collectorUrl: '/api/telemetry' }));
  const [size, setSize] = useState({ width: 760, height: 640 });
  const [hoveredSectorKey, setHoveredSectorKey] = useState(null);
  const [failedIcons, setFailedIcons] = useState(() => new Set());
  const [pointerPos, setPointerPos] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState({ scale: 1, tx: 0, ty: 0 });
  const [isDragging, setIsDragging] = useState(false);

  // Responsive container measurement via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth || 760;
      const h = el.clientHeight || 640;
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layoutMetrics = useMemo(() => {
    const w = size.width;
    const h = size.height;
    const sidePad = Math.max(20, Math.min(w, h) * 0.045);
    const topPad = Math.min(72, Math.max(54, h * 0.095));
    const bottomPad = Math.min(48, Math.max(20, h * 0.05));
    const availW = Math.max(220, w - sidePad * 2);
    const availH = Math.max(220, h - topPad - bottomPad);
    const maxRadius = Math.max(108, Math.min(availW, availH) * 0.47);
    const centerX = w / 2;
    const centerY = topPad + availH / 2;
    return { width: w, height: h, centerX, centerY, maxRadius };
  }, [size]);

  const rawApps = useMemo(() => apps || [], [apps]);
  const runningApps = useMemo(
    () => rawApps.filter((app) => app && app.is_running !== false),
    [rawApps]
  );

  const activeFilterMatchIds = useMemo(() => {
    const hasFilter =
      Boolean(filterQuery.trim()) ||
      accessFilter !== 'all' ||
      visibleLayers.length < 4 ||
      !runningOnly;
    if (!hasFilter) return null;
    return new Set(filteredApps.map((a) => a.id));
  }, [filteredApps, filterQuery, accessFilter, visibleLayers, runningOnly]);

  // Determine accordion focused sector (selected node > hovered node > hovered sector > context sector)
  const effectiveFocusSectorKey = useMemo(() => {
    if (focusedSectorKey) return focusedSectorKey;
    if (selectedApp) {
      const r = engine.effectiveRing(selectedApp);
      if (r > 1) return engine.sectorKeyFor(selectedApp, r);
    }
    if (hoveredAppId) {
      const hoveredApp = rawApps.find((a) => a.id === hoveredAppId);
      if (hoveredApp) {
        const r = engine.effectiveRing(hoveredApp);
        if (r > 1) return engine.sectorKeyFor(hoveredApp, r);
      }
    }
    return hoveredSectorKey || null;
  }, [engine, focusedSectorKey, selectedApp, hoveredAppId, hoveredSectorKey, rawApps]);

  const radarModel = useMemo(() => {
    const skeleton = telemetry?.skeleton || {};
    const { centerX, centerY, maxRadius } = layoutMetrics;

    const geometry = engine.computeSunburstGeometry(
      runningApps,
      skeleton,
      centerX,
      centerY,
      maxRadius,
      effectiveFocusSectorKey
    );

    const processed = engine.processAppNodes(
      runningApps,
      centerX,
      centerY,
      maxRadius
    );

    // Attach canonical app.id from telemetryContract so node <-> ProcessList <-> Inspector stay 1:1
    const byNamePid = new Map();
    for (const app of runningApps) {
      const key = `${(app.app_name || '').toLowerCase()}|${app.primary_pid || ''}`;
      if (!byNamePid.has(key)) byNamePid.set(key, app);
    }

    const mappedNodes = processed.nodes.map((node) => {
      const matched =
        byNamePid.get(`${(node.app_name || '').toLowerCase()}|${node.pid || ''}`) ||
        runningApps.find((a) => a.id === node.id) ||
        null;
      return {
        ...node,
        appId: matched?.id || node.id,
        slug: matched?.slug || node.id,
        isProtected: Boolean(matched?.is_protected),
        hasActiveHardware: Boolean(node.micActive || node.camActive),
      };
    });

    const relaxedNodes = relaxNodePositions(mappedNodes, geometry, centerX, centerY);
    return { geometry, nodes: relaxedNodes };
  }, [engine, runningApps, telemetry?.skeleton, layoutMetrics, effectiveFocusSectorKey]);

  const { geometry, nodes } = radarModel;

  // Compute ring summary for HUD & screen reader status
  const ringCounts = useMemo(() => {
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const n of nodes) {
      counts[n.ring] = (counts[n.ring] || 0) + 1;
    }
    return counts;
  }, [nodes]);

  const hoveredNode = useMemo(
    () => (hoveredAppId ? nodes.find((n) => n.appId === hoveredAppId) || null : null),
    [hoveredAppId, nodes]
  );

  const hoveredSector = useMemo(
    () =>
      hoveredSectorKey
        ? geometry.sectors.find((s) => s.key === hoveredSectorKey) || null
        : null,
    [hoveredSectorKey, geometry.sectors]
  );

  const resetZoom = () => {
    setZoom({ scale: 1, tx: 0, ty: 0 });
  };

  const zoomStep = (factor) => {
    const { centerX, centerY } = layoutMetrics;
    setZoom((prev) => {
      const nextScale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +(prev.scale * factor).toFixed(2)));
      if (nextScale === prev.scale) return prev;
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        tx: centerX - (centerX - prev.tx) * ratio,
        ty: centerY - (centerY - prev.ty) * ratio,
      };
    });
  };

  const handleWheel = (e) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.14 : 0.88;

    setZoom((prev) => {
      const nextScale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +(prev.scale * factor).toFixed(3)));
      if (nextScale === prev.scale) return prev;
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        tx: px - (px - prev.tx) * ratio,
        ty: py - (py - prev.ty) * ratio,
      };
    });
  };

  const handlePointerDown = (e) => {
    if (e.target && e.target.closest && e.target.closest('.radar-node')) return;
    panDraggedRef.current = false;
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startTx: zoom.tx,
      startTy: zoom.ty,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e) => {
    const el = containerRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      setPointerPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
    }

    if (dragStateRef.current) {
      const dx = e.clientX - dragStateRef.current.startX;
      const dy = e.clientY - dragStateRef.current.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        panDraggedRef.current = true;
      }
      setZoom((prev) => ({
        ...prev,
        tx: dragStateRef.current.startTx + dx,
        ty: dragStateRef.current.startTy + dy,
      }));
    }
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
    setIsDragging(false);
  };

  // Global Escape clears radar focus/selection
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setHoveredAppId(null);
        setHoveredSectorKey(null);
        setFocusedSectorKey(null);
        clearSelectedApp();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clearSelectedApp, setFocusedSectorKey, setHoveredAppId]);

  const handleNodeKeyDown = useCallback(
    (e, node) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectApp(node.appId);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.currentTarget.blur();
        clearSelectedApp();
        return;
      }

      const idx = nodes.findIndex((n) => n.appId === node.appId);
      if (idx === -1) return;

      let nextIdx = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        nextIdx = (idx + 1) % nodes.length;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        nextIdx = (idx - 1 + nodes.length) % nodes.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = nodes.length - 1;
      }

      if (nextIdx == null) return;
      e.preventDefault();
      const targetNode = nodes[nextIdx];
      const el = targetNode ? nodeBtnRefs.current.get(targetNode.appId) : null;
      el?.focus({ preventScroll: true });
    },
    [nodes, selectApp, clearSelectedApp]
  );

  // Tooltip anchoring (clamped inside canvas bounds)
  const tooltipCoords = useMemo(() => {
    const w = layoutMetrics.width;
    const h = layoutMetrics.height;
    const tipW = 304;
    const tipH = 195;
    let left = pointerPos.x + 16;
    let top = pointerPos.y + 16;
    if (left + tipW > w - 12) left = pointerPos.x - tipW - 16;
    if (top + tipH > h - 12) top = pointerPos.y - tipH - 16;
    left = Math.min(Math.max(12, left), Math.max(12, w - tipW - 12));
    top = Math.min(Math.max(54, top), Math.max(54, h - tipH - 12));
    return { left, top };
  }, [pointerPos, layoutMetrics.width, layoutMetrics.height]);

  const userAppsCount = ringCounts[2] + ringCounts[3] + ringCounts[4];
  const npPerms = telemetry?.nonpackaged_permissions || {};
  const tabbableAppId =
    (selectedApp && nodes.some((n) => n.appId === selectedApp.id) && selectedApp.id) ||
    nodes[0]?.appId ||
    null;

  const sectorSpokes = useMemo(() => {
    const countsByRing = {};
    for (const s of geometry.sectors) {
      countsByRing[s.ring] = (countsByRing[s.ring] || 0) + 1;
    }
    return geometry.sectors.filter(
      (s) => s.ring > 1 && s.appCount > 0 && (countsByRing[s.ring] || 0) > 1
    );
  }, [geometry.sectors]);

  const { centerX, centerY } = layoutMetrics;

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="w-full h-full relative overflow-hidden select-none"
      style={{
        backgroundColor: '#0a0e14',
        backgroundImage:
          'radial-gradient(circle at 50% 48%, rgba(51, 82, 112, 0.14), transparent 60%)',
        touchAction: 'none',
      }}
    >
      {/* Top Floating Radar Status Plaque */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div
          className="pointer-events-auto inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg border text-[11px] font-mono backdrop-blur-md"
          style={{
            backgroundColor: 'rgba(10, 15, 24, 0.78)',
            borderColor: 'rgba(92, 123, 153, 0.28)',
            color: '#9fb4c8',
          }}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              telemetryStatus === 'live'
                ? 'bg-emerald-400 animate-pulse'
                : telemetryStatus === 'offline'
                ? 'bg-red-500'
                : 'bg-amber-400'
            }`}
          />
          <span className="font-bold text-slate-100">4-Tier Radar</span>
          <span className="text-slate-400 uppercase text-[10px]">{telemetryStatus}</span>
          <span className="hidden sm:inline text-slate-600">|</span>
          <span className="hidden sm:inline">
            <strong className="text-slate-100">{userAppsCount}</strong> user ·{' '}
            <strong className="text-slate-100">{ringCounts[1]}</strong> core
          </span>
        </div>

        {/* Zoom / Reset / Refresh Controls */}
        <div
          className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-lg border backdrop-blur-md"
          style={{
            backgroundColor: 'rgba(10, 15, 24, 0.78)',
            borderColor: 'rgba(92, 123, 153, 0.28)',
          }}
        >
          <button
            type="button"
            onClick={() => zoomStep(1.2)}
            aria-label="Zoom in radar"
            title="Zoom in"
            className="p-1.5 rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer transition"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomStep(0.84)}
            aria-label="Zoom out radar"
            title="Zoom out"
            className="p-1.5 rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer transition"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            aria-label="Reset radar zoom and pan"
            title="Reset view (or double-click canvas)"
            className="p-1.5 rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => refreshTelemetry({ force: true })}
            aria-label="Refresh telemetry now"
            title="Refresh now"
            className="p-1.5 rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Offline Telemetry Notice Banner */}
      {telemetryStatus === 'offline' && (
        <div
          role="alert"
          className="absolute top-14 left-3 z-20 max-w-md rounded-xl border border-red-500/45 px-3.5 py-2.5 text-xs font-mono text-slate-200 backdrop-blur-md shadow-xl flex items-start justify-between gap-3"
          style={{ backgroundColor: 'rgba(20, 12, 18, 0.9)' }}
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-bold text-red-200">Collector Offline</div>
              <div className="text-[11px] text-slate-300 truncate">
                {telemetryError || 'collector.json unreachable — verify backend daemon.'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => refreshTelemetry({ force: true })}
            className="px-2.5 py-1 rounded bg-red-500/20 border border-red-400/50 text-red-100 hover:bg-red-500/35 cursor-pointer shrink-0 transition"
          >
            Retry
          </button>
        </div>
      )}

      {/* Main SVG Radar */}
      <svg
        width={layoutMetrics.width}
        height={layoutMetrics.height}
        role="group"
        aria-label="Observatory 4-tier live privacy radar"
        onDoubleClick={resetZoom}
        onClick={(e) => {
          if (panDraggedRef.current) return;
          if (e.target && e.target.closest && e.target.closest('.radar-node')) return;
          setFocusedSectorKey(null);
          clearSelectedApp();
        }}
        className={`block w-full h-full ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      >
        <defs>
          <clipPath id="node-icon-clip" clipPathUnits="objectBoundingBox">
            <circle cx="0.5" cy="0.5" r="0.5" />
          </clipPath>

          <filter id="glow-warm-yellow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="4" result="blur1" />
            <feGaussianBlur stdDeviation="9" result="blur2" />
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

        <g transform={`translate(${zoom.tx}, ${zoom.ty}) scale(${zoom.scale})`}>
          {/* Concentric Ring Guide Tracks */}
          {geometry.rings
            .filter((r) => r.occupied || r.r1 - r.r0 >= 6)
            .map((ring) => (
              <circle
                key={`track-${ring.ring}`}
                cx={centerX}
                cy={centerY}
                r={ring.r1}
                fill="none"
                stroke={ring.stroke}
                strokeWidth="1"
                strokeDasharray={ring.occupied ? undefined : '2 7'}
                opacity={visibleLayers.includes(ring.ring) ? (ring.occupied ? 0.58 : 0.22) : 0.12}
              />
            ))}

          {/* Physical Directory Sectors */}
          {geometry.sectors.map((sector) => {
            const dPath = describeAnnularSector(
              centerX,
              centerY,
              sector.innerRadius,
              sector.outerRadius,
              sector.startAngle,
              sector.endAngle
            );
            const isLayerEnabled = visibleLayers.includes(sector.ring);
            const isInteractive = sector.ring > 1 && sector.appCount > 0 && isLayerEnabled;

            return (
              <path
                key={sector.key}
                d={dPath}
                fill={sector.color}
                stroke={sector.stroke}
                strokeWidth="1"
                fillOpacity={isLayerEnabled ? (sector.ring === 1 ? 0.94 : 1) : 0.16}
                opacity={isLayerEnabled ? 1 : 0.25}
                className={`radar-sector${sector.focused ? ' is-focused' : ''}`}
                style={{ pointerEvents: isInteractive ? 'auto' : 'none' }}
                onMouseEnter={() => {
                  if (isInteractive) setHoveredSectorKey(sector.key);
                }}
                onMouseLeave={() => {
                  if (hoveredSectorKey === sector.key) setHoveredSectorKey(null);
                }}
                onClick={(e) => {
                  if (!isInteractive) return;
                  e.stopPropagation();
                  setFocusedSectorKey((prev) => (prev === sector.key ? null : sector.key));
                }}
              />
            );
          })}

          {/* Sector Divider Spokes */}
          {sectorSpokes.map((s) => (
            <line
              key={`spoke-${s.key}`}
              x1={centerX + s.innerRadius * Math.sin(s.startAngle)}
              y1={centerY - s.innerRadius * Math.cos(s.startAngle)}
              x2={centerX + s.outerRadius * Math.sin(s.startAngle)}
              y2={centerY - s.outerRadius * Math.cos(s.startAngle)}
              stroke="#3a5a72"
              strokeWidth="1"
              opacity={visibleLayers.includes(s.ring) ? 0.52 : 0.15}
              pointerEvents="none"
            />
          ))}

          {/* Sector Labels */}
          {geometry.sectors
            .filter((s) => s.label?.visible && visibleLayers.includes(s.ring))
            .map((sector) => (
              <g key={`lbl-${sector.key}`} pointerEvents="none">
                {sector.label.outside && (
                  <line
                    x1={centerX + (sector.outerRadius + 2) * Math.sin(sector.midAngle)}
                    y1={centerY - (sector.outerRadius + 2) * Math.cos(sector.midAngle)}
                    x2={centerX + (sector.outerRadius + 11) * Math.sin(sector.midAngle)}
                    y2={centerY - (sector.outerRadius + 11) * Math.cos(sector.midAngle)}
                    stroke={sector.stroke}
                    strokeWidth="1"
                    opacity="0.55"
                  />
                )}
                <text
                  x={sector.label.x}
                  y={sector.label.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={sector.focused ? '#dce9f6' : sector.label.outside ? '#b7c8d8' : '#9eb1c4'}
                  fontSize={sector.label.outside ? '11' : '10'}
                  fontWeight="600"
                  style={{
                    paintOrder: 'stroke',
                    stroke: 'rgba(10, 14, 20, 0.92)',
                    strokeWidth: 4,
                    strokeLinejoin: 'round',
                  }}
                >
                  {sector.name}{' '}
                  <tspan fill={sector.focused ? '#9fb4c8' : '#6f8499'} fontSize="9.5">
                    {sector.appCount}
                  </tspan>
                </text>
              </g>
            ))}

          {/* Live Running Application Nodes */}
          {nodes.map((node) => {
            const isLayerEnabled = visibleLayers.includes(node.ring);
            const isSelected = selectedApp?.id === node.appId;
            const isHovered = hoveredAppId === node.appId;
            const dimmedBySearch =
              activeFilterMatchIds !== null && !activeFilterMatchIds.has(node.appId);
            const showIcon =
              node.ring > 1 && Boolean(node.iconUrl) && !failedIcons.has(node.iconUrl);

            const rCircle = isSelected
              ? Math.max(node.radius + 3.5, 14)
              : isHovered
              ? Math.max(node.radius + 2.5, 11)
              : node.radius;

            const fillColor =
              isHovered && !node.isLit && !showIcon ? '#facc15' : node.color;
            const strokeColor = isSelected
              ? '#ffffff'
              : isHovered
              ? '#fef08a'
              : node.strokeColor;
            const strokeW = isSelected ? 2.6 : isHovered ? 2.6 : node.isLit ? 2.2 : 1.1;

            const filterId = isHovered
              ? 'url(#glow-warm-yellow)'
              : node.level === 'alarm' || node.level === 'location'
              ? 'url(#glow-alarm)'
              : node.level === 'file'
              ? 'url(#glow-violet)'
              : isSelected
              ? 'url(#glow-warm-yellow)'
              : undefined;

            const rImg = Math.max(rCircle - (node.isLit || isSelected ? 2.5 : 1.2), 4);
            const nodeOpacity = !isLayerEnabled ? 0.12 : dimmedBySearch ? 0.18 : 1;

            return (
              <g
                key={node.id}
                ref={(el) => {
                  if (el) nodeBtnRefs.current.set(node.appId, el);
                  else nodeBtnRefs.current.delete(node.appId);
                }}
                transform={`translate(${node.x.toFixed(2)}, ${node.y.toFixed(2)})`}
                tabIndex={node.appId === tabbableAppId ? 0 : -1}
                role="button"
                aria-label={`${node.app_name}, ${RING_DEFS[node.ring]?.title || 'App'}, ${node.sectorName || ''}`}
                className="radar-node"
                opacity={nodeOpacity}
                onMouseEnter={() => setHoveredAppId(node.appId)}
                onMouseLeave={() =>
                  setHoveredAppId((prev) => (prev === node.appId ? null : prev))
                }
                onFocus={() => setHoveredAppId(node.appId)}
                onBlur={() =>
                  setHoveredAppId((prev) => (prev === node.appId ? null : prev))
                }
                onClick={(e) => {
                  e.stopPropagation();
                  if (selectedApp?.id === node.appId) {
                    clearSelectedApp();
                  } else {
                    selectApp(node.appId);
                  }
                }}
                onKeyDown={(e) => handleNodeKeyDown(e, node)}
              >
                {node.pulse && isLayerEnabled && !dimmedBySearch && (
                  <circle
                    r={rCircle + 2}
                    className={
                      node.pulseSpeed === 'slow' ? 'radar-pulse-slow' : 'radar-pulse-fast'
                    }
                  />
                )}

                <circle
                  r={rCircle}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={strokeW}
                  filter={filterId}
                  className="radar-node-circle"
                />

                {showIcon && (
                  <image
                    href={node.iconUrl}
                    x={-rImg}
                    y={-rImg}
                    width={rImg * 2}
                    height={rImg * 2}
                    clipPath="url(#node-icon-clip)"
                    preserveAspectRatio="xMidYMid slice"
                    pointerEvents="none"
                    onError={() => {
                      setFailedIcons((prev) => {
                        const next = new Set(prev);
                        next.add(node.iconUrl);
                        return next;
                      });
                    }}
                  />
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Bottom Ring Legend Strip */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
        <div
          className="inline-flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-lg border backdrop-blur-md"
          style={{
            backgroundColor: 'rgba(10, 15, 24, 0.78)',
            borderColor: 'rgba(92, 123, 153, 0.28)',
            color: '#9fb4c8',
          }}
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#33506e]" /> R1 Core ({ringCounts[1]})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#3d7ea6]" /> R2 Drive ({ringCounts[2]})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#6d5bb0]" /> R3 Profiles ({ringCounts[3]})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#2f8f7c]" /> R4 User ({ringCounts[4]})
          </span>
        </div>

        <div
          className="hidden lg:inline-flex items-center gap-3 px-3 py-1.5 rounded-lg border backdrop-blur-md"
          style={{
            backgroundColor: 'rgba(10, 15, 24, 0.78)',
            borderColor: 'rgba(92, 123, 153, 0.28)',
            color: '#9fb4c8',
          }}
        >
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#ff0055]" /> Mic/Cam
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#dc2626]" /> Location
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-[#a855f7]" /> File Reach
          </span>
        </div>
      </div>

      {/* Hover Floating Tooltip (Nodes or Sectors) */}
      {(hoveredNode || hoveredSector) && !isDragging && (
        <div
          role="tooltip"
          style={{
            left: tooltipCoords.left,
            top: tooltipCoords.top,
            backgroundColor: 'rgba(12, 18, 29, 0.96)',
            borderColor: 'rgba(148, 163, 184, 0.35)',
          }}
          className="pointer-events-none absolute z-30 w-[304px] rounded-xl border p-3.5 text-slate-200 shadow-2xl backdrop-blur-md"
        >
          {hoveredNode ? (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {hoveredNode.iconUrl && !failedIcons.has(hoveredNode.iconUrl) && (
                    <Image
                      src={hoveredNode.iconUrl}
                      alt=""
                      width={16}
                      height={16}
                      unoptimized
                      className="w-4 h-4 rounded-full object-cover shrink-0"
                    />
                  )}
                  <span className="font-bold text-sm text-white truncate">
                    {hoveredNode.app_name}
                  </span>
                </div>
                {hoveredNode.hasActiveHardware && (
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-pink-500/20 text-pink-200 border border-pink-500/40 shrink-0">
                    live
                  </span>
                )}
              </div>

              <div className="text-[11px] font-mono text-slate-400 truncate">
                {hoveredNode.process_name} · PID {hoveredNode.pid || '—'} ·{' '}
                {RING_DEFS[hoveredNode.ring]?.title}
              </div>

              <div className="text-[10px] font-mono text-slate-400 truncate">
                {hoveredNode.path || 'No executable path'}
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px] font-mono">
                {[
                  {
                    label: 'Camera',
                    s: permBadgeStyle(
                      hoveredNode.webcam?.permission !== 'Unknown'
                        ? hoveredNode.webcam?.permission
                        : npPerms.webcam,
                      hoveredNode.camActive
                    ),
                  },
                  {
                    label: 'Mic',
                    s: permBadgeStyle(
                      hoveredNode.microphone?.permission !== 'Unknown'
                        ? hoveredNode.microphone?.permission
                        : npPerms.microphone,
                      hoveredNode.micActive
                    ),
                  },
                  {
                    label: 'Location',
                    s: permBadgeStyle(
                      hoveredNode.location?.permission !== 'Unknown'
                        ? hoveredNode.location?.permission
                        : npPerms.location,
                      hoveredNode.locationActive
                    ),
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="p-1.5 rounded bg-slate-900/70 border border-slate-700/40"
                  >
                    <div className="text-[9px] text-slate-400 uppercase">{item.label}</div>
                    <span className={`inline-block mt-0.5 px-1.5 py-0.2 rounded-full border ${item.s.cls}`}>
                      {item.s.text}
                    </span>
                  </div>
                ))}
              </div>

              <div className="text-[10px] font-mono text-slate-400 pt-1">
                Click node to inspect details &amp; controls.
              </div>
            </div>
          ) : hoveredSector ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-sm text-white truncate">
                  {hoveredSector.name}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  {hoveredSector.appCount} {hoveredSector.appCount === 1 ? 'app' : 'apps'}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                {RING_DEFS[hoveredSector.ring]?.title}
              </div>
              <div className="text-[11px] text-slate-300 leading-relaxed">
                {(hoveredSector.appsPreview || []).slice(0, 4).join(', ')}
                {hoveredSector.appCount > 4 ? ` +${hoveredSector.appCount - 4} more` : ''}
              </div>
              <div className="text-[10px] font-mono text-slate-400 pt-0.5">
                Click sector to expand or clear focus.
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* Screen-Reader Live Telemetry Summary */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {`${nodes.length} running applications. ${ringCounts[1]} Windows core, ${ringCounts[2]} drive space, ${ringCounts[3]} user profiles, ${ringCounts[4]} user subdirectories.`}
      </p>
    </div>
  );
}
