'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  X,
  ArrowLeft,
  ChevronRight,
  Folder,
  Cpu,
  Mic,
  Video,
  FolderOpen,
  Info,
} from 'lucide-react';
import { useObservatory } from '../../context/ObservatoryContext';

const TAU = Math.PI * 2;
const CX = 420;
const CY = 390;

const ZONE_META = {
  1: { name: 'OS Core', zone: 'Windows Core' },
  2: { name: 'Drive Space', zone: 'Drive Space' },
  3: { name: 'User Profiles', zone: 'User Profile' },
  4: { name: 'User Space', zone: 'User Subdirectory' },
};

const PALETTES = {
  dark: {
    canvasBg: '#0c0e12',
    guideRing: '#1c2028',
    seamStroke: '#0c0e12',
    coreBg: '#161920',
    coreInner: '#1c2028',
    coreStroke: '#4b5563',
    coreText: '#f3f4f6',
    coreSubText: '#9ca3af',
    gapLabelText: '#9ca3af',
    gapLabelBg: '#11141a',
    gapLabelBorder: '#2a303b',
    hoverStroke: '#e5e7eb',
    activeStroke: '#ffffff',
    glowColor: '#ffffff',
    ringShades: {
      1: ['#1d2129', '#232831', '#292e39'],
      2: ['#2c323d', '#333a47', '#3a4251'],
      3: ['#3e4655', '#464f60', '#4f596c'],
    },
    textForDepth: {
      1: { primary: '#f3f4f6', secondary: '#9ca3af' },
      2: { primary: '#f3f4f6', secondary: '#b0b7c3' },
      3: { primary: '#f9fafb', secondary: '#c5cbd4' },
    },
  },
  light: {
    canvasBg: '#f6f7f9',
    guideRing: '#e0e3e8',
    seamStroke: '#f6f7f9',
    coreBg: '#1f2329',
    coreInner: '#2b3038',
    coreStroke: '#4b5563',
    coreText: '#f9fafb',
    coreSubText: '#d1d5db',
    gapLabelText: '#4b5563',
    gapLabelBg: '#eef0f3',
    gapLabelBorder: '#cfd4dc',
    hoverStroke: '#111827',
    activeStroke: '#000000',
    glowColor: '#4b5563',
    ringShades: {
      1: ['#323740', '#3d434d', '#474e59'],
      2: ['#656c78', '#737b87', '#818996'],
      3: ['#b8bec8', '#c5cbd4', '#d1d6de'],
    },
    textForDepth: {
      1: { primary: '#f9fafb', secondary: '#d1d5db' },
      2: { primary: '#ffffff', secondary: '#e5e7eb' },
      3: { primary: '#111827', secondary: '#374151' },
    },
  },
};

function sanitizeLabel(value) {
  return String(value ?? '')
    .replace(/\u0000.*$/g, '')
    .replace(/[\x00-\x1f]/g, '')
    .trim();
}

function classifyRing(app, activeUserLower) {
  const sp = app?.spatial || {};
  const raw = Math.min(4, Math.max(1, Number(sp.ring) || 2));
  const pathStr = String(app?.path || app?.exe_path || sp.full_address || '').replace(/\//g, '\\').toLowerCase();
  if (raw === 1 || /^[a-z]:\\windows(?:\\|$)/i.test(pathStr)) return 1;
  if (sp.is_pwa) return 4;
  const usersMatch = pathStr.match(/^[a-z]:\\users\\([^\\]+)(?:\\([^\\]+))?/i);
  if (usersMatch) {
    if (!activeUserLower || usersMatch[1] === activeUserLower) {
      return usersMatch[2] ? 4 : 3;
    }
    return 3;
  }
  return raw;
}

function formatSectorTitle(app, ring) {
  const sp = app?.spatial || {};
  const pathArr = sp.sector_path || [];
  const keys = sp.location_keys || [];
  if (ring === 1) return 'Windows';
  if (ring === 4) return sanitizeLabel(pathArr[2] || keys[2] || 'AppData');
  if (ring === 3) return sanitizeLabel(pathArr[1] || keys[1] || 'Users');
  return sanitizeLabel(pathArr[0] || keys[0] || 'Drive Space');
}

function buildTelemetryTree(telemetry, visibleLayers) {
  if (!telemetry || !Array.isArray(telemetry.apps)) {
    return null;
  }

  const meta = telemetry.meta || {};
  const activeUser = meta.active_user || telemetry.skeleton?.ring4_active_user?.username || '';
  const activeUserLower = activeUser.toLowerCase();

  const nodesById = new Map();

  const addNode = (node) => {
    nodesById.set(node.id, node);
    return node;
  };

  const rootNode = addNode({
    id: 'root',
    parentId: null,
    name: activeUser ? `OS Core · ${activeUser}` : 'System Root',
    shortName: 'OS CORE',
    kind: 'root',
    ring: 0,
    zone: 'System Overview',
    path: 'Host Telemetry Tree',
    totalCount: 0,
    runningCount: 0,
    activeSensorCount: 0,
    fileReachCount: 0,
    children: [],
  });

  const ensureDir = (id, parentId, props) => {
    if (nodesById.has(id)) return nodesById.get(id);
    const dir = addNode({
      id,
      parentId,
      children: [],
      totalCount: 0,
      runningCount: 0,
      activeSensorCount: 0,
      fileReachCount: 0,
      ...props,
    });
    const parent = nodesById.get(parentId);
    if (parent && !parent.children.includes(id)) {
      parent.children.push(id);
    }
    return dir;
  };

  const usedAppIds = new Set();

  telemetry.apps.forEach((rawApp, idx) => {
    if (!rawApp) return;
    const ring = classifyRing(rawApp, activeUserLower);
    const zoneInfo = ZONE_META[ring] || ZONE_META[2];
    const zoneId = `zone:${ring}`;

    ensureDir(zoneId, 'root', {
      name: zoneInfo.name,
      shortName: zoneInfo.name,
      kind: 'zone',
      ring,
      zone: zoneInfo.zone,
      path: ring === 1 ? 'C:\\Windows' : ring === 4 && activeUser ? `C:\\Users\\${activeUser}` : zoneInfo.zone,
    });

    const sp = rawApp.spatial || {};
    const keys = (sp.location_keys || []).map(sanitizeLabel).filter(Boolean);
    const cleanName = sanitizeLabel(rawApp.app_name || rawApp.process_name || `App ${idx}`);
    const cleanProc = sanitizeLabel(rawApp.process_name || '');

    let parentId = zoneId;

    if (ring === 1) {
      // Group System32 and multi-app folders; singletons under Windows sit directly inside OS Core
      const subFolder = keys[1];
      if (subFolder && subFolder.toLowerCase() === 'system32') {
        const subId = `dir:1:system32`;
        ensureDir(subId, zoneId, {
          name: 'System32',
          shortName: 'System32',
          kind: 'directory',
          ring: 1,
          zone: zoneInfo.zone,
          path: 'C:\\Windows\\System32',
        });
        parentId = subId;
      }
    } else if (ring === 2) {
      const rootFolder = formatSectorTitle(rawApp, 2);
      const rootDirId = `dir:2:${rootFolder.toLowerCase()}`;
      ensureDir(rootDirId, zoneId, {
        name: rootFolder,
        shortName: rootFolder.replace(/^C:\\/i, ''),
        kind: 'directory',
        ring: 2,
        zone: zoneInfo.zone,
        path: rootFolder,
      });
      parentId = rootDirId;

      // Group Program Files / Program Files (x86) subdirectories
      const subVendor = keys[1];
      if (
        subVendor &&
        (rootFolder.toLowerCase().includes('program files')) &&
        subVendor.toLowerCase() !== cleanName.toLowerCase()
      ) {
        const vendorId = `${rootDirId}:${subVendor.toLowerCase()}`;
        ensureDir(vendorId, rootDirId, {
          name: subVendor,
          shortName: subVendor,
          kind: 'directory',
          ring: 2,
          zone: zoneInfo.zone,
          path: `${rootFolder}\\${subVendor}`,
        });
        parentId = vendorId;
      }
    } else {
      const userSub = formatSectorTitle(rawApp, ring);
      const subId = `dir:${ring}:${userSub.toLowerCase()}`;
      ensureDir(subId, zoneId, {
        name: userSub,
        shortName: userSub,
        kind: 'directory',
        ring,
        zone: zoneInfo.zone,
        path: activeUser ? `C:\\Users\\${activeUser}\\${userSub}` : userSub,
      });
      parentId = subId;
    }

    const baseAppId = `app:${ring}:${(cleanName || cleanProc || idx).toLowerCase()}`;
    let appId = baseAppId;
    let suffix = 1;
    while (usedAppIds.has(appId)) {
      suffix += 1;
      appId = `${baseAppId}#${suffix}`;
    }
    usedAppIds.add(appId);

    const isRunning = rawApp.is_running !== false;
    const micActive = Boolean(rawApp.microphone?.active);
    const camActive = Boolean(rawApp.webcam?.active);
    const fileReach = Boolean(rawApp.file_reach?.has_access);

    const appNode = addNode({
      id: appId,
      parentId,
      name: cleanName || cleanProc || 'Unknown Process',
      shortName: cleanName || cleanProc,
      processName: cleanProc,
      kind: 'app',
      ring,
      zone: zoneInfo.zone,
      path: sanitizeLabel(rawApp.path || rawApp.exe_path || sp.full_address || ''),
      totalCount: 1,
      runningCount: isRunning ? 1 : 0,
      activeSensorCount: micActive || camActive ? 1 : 0,
      fileReachCount: fileReach ? 1 : 0,
      appData: {
        ...rawApp,
        app_name: cleanName || cleanProc,
        process_name: cleanProc,
      },
      children: [],
    });

    const parentNode = nodesById.get(parentId);
    if (parentNode) {
      parentNode.children.push(appNode.id);
    }
  });

  // Aggregate counts bottom-up and sort children by count desc, then name
  const aggregate = (nodeId) => {
    const node = nodesById.get(nodeId);
    if (!node) return;
    if (node.kind === 'app') return;

    let total = 0;
    let running = 0;
    let sensors = 0;
    let files = 0;

    for (const childId of node.children) {
      aggregate(childId);
      const child = nodesById.get(childId);
      if (child) {
        total += child.totalCount;
        running += child.runningCount;
        sensors += child.activeSensorCount;
        files += child.fileReachCount;
      }
    }

    node.totalCount = total;
    node.runningCount = running;
    node.activeSensorCount = sensors;
    node.fileReachCount = files;

    node.children.sort((aId, bId) => {
      const a = nodesById.get(aId);
      const b = nodesById.get(bId);
      if (!a || !b) return 0;
      if (node.id === 'root') {
        return a.ring - b.ring;
      }
      if (b.totalCount !== a.totalCount) {
        return b.totalCount - a.totalCount;
      }
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  };

  aggregate('root');

  // Filter top-level zones by visibleLayers from Settings while keeping children intact when drilled in
  if (Array.isArray(visibleLayers) && visibleLayers.length > 0) {
    rootNode.children = rootNode.children.filter((childId) => {
      const child = nodesById.get(childId);
      return child && visibleLayers.includes(child.ring);
    });
  } else if (Array.isArray(visibleLayers) && visibleLayers.length === 0) {
    rootNode.children = [];
  }

  const searchIndex = [];
  for (const node of nodesById.values()) {
    if (node.kind === 'root') continue;
    searchIndex.push(node);
  }

  return { nodesById, rootId: 'root', searchIndex, meta };
}

function polarToSvg(cx, cy, r, angleRad) {
  return {
    x: cx + r * Math.sin(angleRad),
    y: cy - r * Math.cos(angleRad),
  };
}

function buildSectorPath(cx, cy, innerR, outerR, startAngle, endAngle) {
  const span = endAngle - startAngle;
  if (span >= TAU - 0.001) {
    // Full-circle ring band via two halves
    const mid = startAngle + Math.PI;
    return [
      buildSectorPath(cx, cy, innerR, outerR, startAngle, mid - 0.0005),
      buildSectorPath(cx, cy, innerR, outerR, mid + 0.0005, endAngle),
    ].join(' ');
  }

  const p1 = polarToSvg(cx, cy, outerR, startAngle);
  const p2 = polarToSvg(cx, cy, outerR, endAngle);
  const p3 = polarToSvg(cx, cy, innerR, endAngle);
  const p4 = polarToSvg(cx, cy, innerR, startAngle);
  const largeArc = span > Math.PI ? 1 : 0;

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR.toFixed(2)} ${outerR.toFixed(2)} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR.toFixed(2)} ${innerR.toFixed(2)} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function buildCurvedTextArc(cx, cy, radius, startAngle, endAngle) {
  let mid = (startAngle + endAngle) / 2;
  mid = ((mid % TAU) + TAU) % TAU;
  const flipForReadability = mid > Math.PI * 0.5 && mid < Math.PI * 1.5;

  const span = endAngle - startAngle;
  const largeArc = span > Math.PI ? 1 : 0;

  if (flipForReadability) {
    const start = polarToSvg(cx, cy, radius, endAngle);
    const end = polarToSvg(cx, cy, radius, startAngle);
    return {
      d: `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
      flipped: true,
    };
  }

  const start = polarToSvg(cx, cy, radius, startAngle);
  const end = polarToSvg(cx, cy, radius, endAngle);
  return {
    d: `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    flipped: false,
  };
}

function maxSubtreeDepth(nodesById, nodeId, depth = 0, limit = 3) {
  if (depth >= limit) return depth;
  const node = nodesById.get(nodeId);
  if (!node || !node.children || node.children.length === 0) return depth;
  let best = depth + 1;
  for (const childId of node.children) {
    best = Math.max(best, maxSubtreeDepth(nodesById, childId, depth + 1, limit));
    if (best >= limit) return limit;
  }
  return best;
}

function computeRadialSegments(nodesById, focusId) {
  const focusNode = nodesById.get(focusId);
  if (!focusNode) return { segments: [], ringBands: [], depthCount: 0 };

  const maxDepth = Math.min(3, Math.max(1, maxSubtreeDepth(nodesById, focusId, 0, 3)));
  const coreRadius = 68;
  const maxOuter = 352;
  const ringGap = 7;
  const usableSpan = maxOuter - (coreRadius + 10) - ringGap * (maxDepth - 1);
  const bandHeight = usableSpan / maxDepth;

  const ringBands = [];
  for (let d = 1; d <= maxDepth; d += 1) {
    const rInner = coreRadius + 10 + (d - 1) * (bandHeight + ringGap);
    const rOuter = rInner + bandHeight;
    ringBands.push({ depth: d, rInner, rOuter, midRadius: (rInner + rOuter) / 2 });
  }

  const segments = [];

  const layoutChildren = (parentId, depth, parentStart, parentEnd) => {
    if (depth > maxDepth) return;
    const parent = nodesById.get(parentId);
    if (!parent || !parent.children || parent.children.length === 0) return;

    const band = ringBands[depth - 1];
    const children = parent.children.map((id) => nodesById.get(id)).filter(Boolean);
    if (children.length === 0) return;

    // Gentle perceptual exponent so dominant directories remain largest without hiding siblings
    const weights = children.map((c) => Math.pow(Math.max(c.totalCount, 1), 0.56));
    const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1;
    const totalSpan = parentEnd - parentStart;

    const gapRad =
      children.length > 1 ? Math.min(totalSpan / (children.length * 4), 2.8 / band.midRadius) : 0;

    let cursor = parentStart;
    children.forEach((child, index) => {
      const sliceSpan = (weights[index] / totalWeight) * totalSpan;
      const startAngle = cursor + gapRad / 2;
      const endAngle = cursor + sliceSpan - gapRad / 2;
      cursor += sliceSpan;

      if (endAngle - startAngle <= 0.004) return;

      segments.push({
        node: child,
        depth,
        index,
        rInner: band.rInner,
        rOuter: band.rOuter,
        midRadius: band.midRadius,
        startAngle,
        endAngle,
        midAngle: (startAngle + endAngle) / 2,
        span: endAngle - startAngle,
      });

      if (child.children && child.children.length > 0 && depth < maxDepth) {
        layoutChildren(child.id, depth + 1, startAngle, endAngle);
      }
    });
  };

  layoutChildren(focusId, 1, 0, TAU);
  return { segments, ringBands, depthCount: maxDepth };
}

function getBreadcrumbs(nodesById, focusId) {
  const trail = [];
  let cursorId = focusId;
  let guard = 0;
  while (cursorId && guard < 10) {
    const node = nodesById.get(cursorId);
    if (!node) break;
    trail.unshift(node);
    cursorId = node.parentId;
    guard += 1;
  }
  return trail;
}

export default function SolarCanvas() {
  const { telemetry, telemetryStatus, visibleLayers, theme } = useObservatory();

  const [focusRootId, setFocusRootId] = useState('root');
  const [hoveredId, setHoveredId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [popupNodeId, setPopupNodeId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [pointerPos, setPointerPos] = useState({ x: 0, y: 0, width: 800, height: 640 });
  const [animatedExpand, setAnimatedExpand] = useState({});

  const containerRef = useRef(null);
  const expandValuesRef = useRef({});
  const searchBoxRef = useRef(null);

  const palette = theme === 'dark' ? PALETTES.dark : PALETTES.light;

  const tree = useMemo(
    () => buildTelemetryTree(telemetry, visibleLayers),
    [telemetry, visibleLayers]
  );

  // Ensure focusRootId stays valid across telemetry refreshes
  const activeFocusId = useMemo(() => {
    if (!tree) return 'root';
    return tree.nodesById.has(focusRootId) ? focusRootId : 'root';
  }, [tree, focusRootId]);

  const layout = useMemo(() => {
    if (!tree) return { segments: [], ringBands: [], depthCount: 0 };
    return computeRadialSegments(tree.nodesById, activeFocusId);
  }, [tree, activeFocusId]);

  const breadcrumbs = useMemo(() => {
    if (!tree) return [];
    return getBreadcrumbs(tree.nodesById, activeFocusId);
  }, [tree, activeFocusId]);

  const focusNode = tree?.nodesById.get(activeFocusId) || null;
  const hoveredNode = hoveredId && tree ? tree.nodesById.get(hoveredId) : null;
  const popupNode = popupNodeId && tree ? tree.nodesById.get(popupNodeId) : null;

  // Live partial search across real backend apps & directories
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !tree) return [];

    return tree.searchIndex
      .filter((node) => {
        if (node.name.toLowerCase().includes(q)) return true;
        if (node.processName?.toLowerCase().includes(q)) return true;
        if (node.path?.toLowerCase().includes(q)) return true;
        if (node.appData?.pids?.some((p) => String(p).includes(q))) return true;
        return false;
      })
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        if (a.kind !== b.kind) return a.kind === 'app' ? -1 : 1;
        return b.totalCount - a.totalCount;
      })
      .slice(0, 12);
  }, [searchQuery, tree]);

  // Smooth outward hover/highlight animation via requestAnimationFrame
  useEffect(() => {
    let rafId = null;

    const tick = () => {
      let needsMore = false;
      const next = {};
      const current = expandValuesRef.current;
      const targets = new Map();

      for (const seg of layout.segments) {
        const id = seg.node.id;
        const target =
          id === hoveredId ? 10 : id === selectedId || id === popupNodeId ? 7 : 0;
        targets.set(id, target);
      }

      for (const [id, target] of targets.entries()) {
        const prev = current[id] || 0;
        const diff = target - prev;
        if (Math.abs(diff) > 0.15) {
          next[id] = prev + diff * 0.24;
          needsMore = true;
        } else if (target > 0) {
          next[id] = target;
        }
      }

      expandValuesRef.current = next;
      setAnimatedExpand(next);

      if (needsMore) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [hoveredId, selectedId, popupNodeId, layout.segments]);

  // Keyboard Escape handling for popup, search, or stepping back
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (popupNodeId) {
          setPopupNodeId(null);
        } else if (isSearchOpen) {
          setIsSearchOpen(false);
        } else if (selectedId) {
          setSelectedId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popupNodeId, isSearchOpen, selectedId]);

  // Close search dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSegmentClick = useCallback(
    (node) => {
      setSelectedId(node.id);
      if (node.children && node.children.length > 0) {
        // Hierarchical drill-down while preserving circular core
        setFocusRootId(node.id);
        setHoveredId(null);
      } else {
        // Leaf app: open detailed information popup + glow highlight
        setPopupNodeId(node.id);
      }
    },
    []
  );

  const handleStepBack = useCallback(() => {
    if (!focusNode || !focusNode.parentId) return;
    setSelectedId(focusNode.id);
    setFocusRootId(focusNode.parentId);
    setHoveredId(null);
  }, [focusNode]);

  const handleSelectSearchResult = useCallback(
    (node) => {
      if (!tree) return;
      // Automatically expand into the matching node's parent layer so it is prominently visible
      const targetRoot = node.parentId && tree.nodesById.has(node.parentId) ? node.parentId : 'root';
      setFocusRootId(targetRoot);
      setSelectedId(node.id);
      setPopupNodeId(node.id);
      setIsSearchOpen(false);
    },
    [tree]
  );

  const handlePointerMove = useCallback((e) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setPointerPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    });
  }, []);

  const tooltipPos = useMemo(() => {
    const maxW = pointerPos.width || 800;
    const maxH = pointerPos.height || 640;
    return {
      left: Math.min(Math.max(12, pointerPos.x + 16), Math.max(12, maxW - 260)),
      top: Math.min(Math.max(58, pointerPos.y - 12), Math.max(58, maxH - 140)),
    };
  }, [pointerPos]);

  const getLayerLabel = (depth) => {
    if (activeFocusId === 'root') {
      if (depth === 1) return 'LAYER 01 · SYSTEM ZONES';
      if (depth === 2) return 'LAYER 02 · DIRECTORIES';
      return 'LAYER 03 · SUBSYSTEMS & APPS';
    }
    if (depth === 1) return `${focusNode?.name?.toUpperCase() || 'LEVEL'} · DIRECTORIES & APPS`;
    if (depth === 2) return 'SUB-LEVEL · APPLICATIONS';
    return 'LEAF PROCESSES';
  };

  return (
    <div
      ref={containerRef}
      onMouseMove={handlePointerMove}
      className="w-full h-full relative flex flex-col overflow-hidden select-none"
      style={{ backgroundColor: palette.canvasBg }}
    >
      {/* Top Bar: Breadcrumb Navigation + Application Search */}
      <div className="relative z-20 px-3 sm:px-4 pt-3 pb-2 flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--card-bg)]/90 backdrop-blur-xs">
        {/* Left: Hierarchy Breadcrumb & Back */}
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          {activeFocusId !== 'root' && (
            <button
              type="button"
              onClick={handleStepBack}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--border-color)] bg-[var(--surface-subtle)] text-[var(--foreground)] hover:bg-[var(--card-bg)] font-mono text-[11px] font-bold cursor-pointer transition"
              title="Back to parent level"
            >
              <ArrowLeft className="w-3 h-3" /> Back
            </button>
          )}

          <nav aria-label="Hierarchy Breadcrumb" className="flex items-center flex-wrap gap-1 text-[11px] font-mono">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <div key={crumb.id} className="flex items-center gap-1">
                  {idx > 0 && <ChevronRight className="w-3 h-3 text-[var(--subtle-text)]" />}
                  <button
                    type="button"
                    onClick={() => {
                      setFocusRootId(crumb.id);
                      setSelectedId(crumb.id === 'root' ? null : crumb.id);
                    }}
                    className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                      isLast
                        ? 'font-extrabold text-[var(--foreground)] bg-[var(--surface-subtle)] border border-[var(--border-color)]'
                        : 'text-[var(--muted-text)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {crumb.id === 'root' ? 'OS Core' : crumb.name}
                  </button>
                </div>
              );
            })}
          </nav>

          {focusNode && (
            <span className="hidden xl:inline-flex items-center gap-1 text-[10px] font-mono text-[var(--subtle-text)] ml-2">
              {focusNode.runningCount}/{focusNode.totalCount} running
            </span>
          )}
        </div>

        {/* Right: Search Input + Live Telemetry Indicator */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div ref={searchBoxRef} className="relative flex-1 sm:w-64 md:w-72">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[var(--subtle-text)] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setIsSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults.length > 0) {
                    e.preventDefault();
                    handleSelectSearchResult(searchResults[0]);
                  }
                }}
                placeholder="Search app or directory..."
                aria-label="Search applications and directories in radial chart"
                className="w-full pl-8 pr-8 py-1.5 text-xs font-mono rounded-full border border-[var(--border-color)] bg-[var(--surface-subtle)] text-[var(--foreground)] placeholder:text-[var(--subtle-text)] focus:outline-none focus:bg-[var(--card-bg)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedId(null);
                  }}
                  aria-label="Clear chart search"
                  className="absolute right-2.5 text-[var(--subtle-text)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Search Dropdown Results */}
            {isSearchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute right-0 left-0 mt-1.5 rounded-xl border-2 border-[var(--border-color)] bg-[var(--card-bg)] shadow-[4px_4px_0px_var(--shadow-color)] overflow-hidden z-40 max-h-72 overflow-y-auto">
                {searchResults.length === 0 ? (
                  <div className="p-3.5 text-center font-mono text-[11px] text-[var(--subtle-text)]">
                    No application or directory matches &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {searchResults.map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        onClick={() => handleSelectSearchResult(item)}
                        className="w-full text-left px-3 py-2 hover:bg-[var(--surface-subtle)] flex items-center justify-between gap-2 transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--foreground)] truncate flex items-center gap-1.5">
                            {item.kind === 'app' ? (
                              <Cpu className="w-3 h-3 text-[var(--muted-text)] shrink-0" />
                            ) : (
                              <Folder className="w-3 h-3 text-[var(--muted-text)] shrink-0" />
                            )}
                            <span className="truncate">{item.name}</span>
                          </div>
                          <div className="text-[10px] font-mono text-[var(--subtle-text)] truncate">
                            {item.zone} {item.path ? `· ${item.path}` : ''}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-[var(--muted-text)] shrink-0">
                          {item.kind === 'app'
                            ? item.runningCount
                              ? 'RUN'
                              : 'IDLE'
                            : `${item.totalCount}`}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {focusNode && activeFocusId !== 'root' && (
            <button
              type="button"
              onClick={() => setPopupNodeId(focusNode.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[var(--border-color)] bg-[var(--surface-subtle)] text-[var(--foreground)] hover:bg-[var(--card-bg)] text-[11px] font-mono font-bold cursor-pointer shrink-0"
              title="Inspect current directory details"
            >
              <Info className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Details</span>
            </button>
          )}
        </div>
      </div>

      {/* Main SVG Radial Chart Stage */}
      <div className="flex-1 relative flex items-center justify-center overflow-hidden p-2">
        {!tree ? (
          <div className="text-center font-mono text-xs text-[var(--subtle-text)] space-y-2">
            <div>
              {telemetryStatus === 'offline'
                ? 'Telemetry collector unavailable.'
                : 'Loading host hierarchy from collector...'}
            </div>
          </div>
        ) : layout.segments.length === 0 ? (
          <div className="text-center font-mono text-xs text-[var(--subtle-text)] space-y-2">
            <div>All directory layers are currently hidden in Settings.</div>
          </div>
        ) : (
          <svg
            viewBox="0 0 840 780"
            className="w-full h-full max-w-[820px] max-h-[750px]"
            role="img"
            aria-label="Hierarchical OS Core Radial Visualization"
          >
            <defs>
              {/* Soft neutral grey/white glow — strictly monochrome */}
              <filter id="chart-grey-glow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow
                  dx="0"
                  dy="0"
                  stdDeviation="5"
                  floodColor={palette.glowColor}
                  floodOpacity={theme === 'dark' ? '0.45' : '0.45'}
                />
              </filter>

              {/* Curved Text Paths for segments */}
              {layout.segments.map((seg, segIdx) => {
                const expand = animatedExpand[seg.node.id] || 0;
                const arcLen = seg.span * seg.midRadius;
                const bandThickness = seg.rOuter - seg.rInner;
                const useRadialText = bandThickness > 110 && arcLen < 54;
                if (useRadialText || arcLen < 38 || bandThickness < 24) return null;

                const arc = buildCurvedTextArc(
                  CX,
                  CY,
                  seg.midRadius + expand * 0.35,
                  seg.startAngle + 0.01,
                  seg.endAngle - 0.01
                );
                return <path key={`tp-${seg.node.id}`} id={`arc-text-${segIdx}`} d={arc.d} />;
              })}

              {/* Curved Gap Track Paths for ring annotations */}
              {layout.ringBands.map((band) => {
                const gapR = band.rInner - 4;
                const arc = buildCurvedTextArc(CX, CY, gapR, -0.45, 0.45);
                return <path key={`gap-tp-${band.depth}`} id={`gap-arc-${band.depth}`} d={arc.d} />;
              })}
            </defs>

            {/* Subtle Concentric Guide Tracks */}
            {[74, 172, 268, 360].map((r) => (
              <circle
                key={r}
                cx={CX}
                cy={CY}
                r={r}
                fill="none"
                stroke={palette.guideRing}
                strokeWidth="0.9"
                strokeDasharray="3 4"
              />
            ))}

            {/* Radial Segments */}
            {layout.segments.map((seg, segIdx) => {
              const { node, depth, index } = seg;
              const expand = animatedExpand[node.id] || 0;
              const rIn = seg.rInner + (expand > 0 ? 1.5 : 0);
              const rOut = seg.rOuter + expand;
              const dPath = buildSectorPath(CX, CY, rIn, rOut, seg.startAngle, seg.endAngle);

              const shades = palette.ringShades[depth] || palette.ringShades[3];
              const baseFill = shades[index % shades.length];
              const isHovered = hoveredId === node.id;
              const isSelected = selectedId === node.id || popupNodeId === node.id;
              const isActive = isHovered || isSelected;

              const textStyle = palette.textForDepth[depth] || palette.textForDepth[3];
              const arcLen = seg.span * seg.midRadius;
              const bandThickness = seg.rOuter - seg.rInner;
              const useRadialText = bandThickness > 110 && arcLen < 54 && arcLen >= 13;
              const canCurvedText = !useRadialText && arcLen >= 38 && bandThickness >= 24;

              const maxChars = canCurvedText
                ? Math.max(3, Math.floor((arcLen - 12) / 6.3))
                : Math.max(4, Math.floor((bandThickness - 22) / 6.2));
              const rawTitle = node.shortName || node.name;
              const clippedTitle =
                rawTitle.length > maxChars
                  ? `${rawTitle.slice(0, Math.max(2, maxChars - 1))}…`
                  : rawTitle;

              // Radial spoke angle computation for dense single-ring leaf views
              const midDeg = (seg.midAngle * 180) / Math.PI - 90;
              const flipRadial = midDeg > 90 && midDeg < 270;
              const radialAngleDeg = flipRadial ? midDeg + 180 : midDeg;
              const radialTextPos = polarToSvg(CX, CY, seg.midRadius + expand * 0.4, seg.midAngle);

              return (
                <g
                  key={node.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`${node.name}, ${node.kind === 'app' ? 'application' : `${node.totalCount} items`}`}
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
                  onFocus={() => setHoveredId(node.id)}
                  onBlur={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
                  onClick={() => handleSegmentClick(node)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSegmentClick(node);
                    }
                  }}
                  style={{ cursor: 'pointer', outline: 'none' }}
                  filter={isActive ? 'url(#chart-grey-glow)' : undefined}
                >
                  <path
                    d={dPath}
                    fill={baseFill}
                    stroke={
                      isSelected
                        ? palette.activeStroke
                        : isHovered
                        ? palette.hoverStroke
                        : palette.seamStroke
                    }
                    strokeWidth={isSelected ? 2.1 : isHovered ? 1.5 : 1.2}
                    opacity={isHovered ? 0.96 : 1}
                  />

                  {canCurvedText && (
                    <text
                      fill={textStyle.primary}
                      fontSize={depth === 1 ? '10.5' : depth === 2 ? '9.5' : '8.5'}
                      fontFamily="var(--font-mono)"
                      fontWeight="700"
                      letterSpacing="0.03em"
                      pointerEvents="none"
                    >
                      <textPath
                        href={`#arc-text-${segIdx}`}
                        startOffset="50%"
                        textAnchor="middle"
                        dominantBaseline="central"
                      >
                        {clippedTitle}
                        {node.kind !== 'app' && arcLen > 74 ? ` (${node.totalCount})` : ''}
                      </textPath>
                    </text>
                  )}

                  {useRadialText && (
                    <text
                      x={radialTextPos.x}
                      y={radialTextPos.y}
                      transform={`rotate(${radialAngleDeg.toFixed(1)}, ${radialTextPos.x.toFixed(1)}, ${radialTextPos.y.toFixed(1)})`}
                      fill={textStyle.primary}
                      fontSize="8.5"
                      fontFamily="var(--font-mono)"
                      fontWeight="700"
                      textAnchor="middle"
                      dominantBaseline="central"
                      pointerEvents="none"
                    >
                      {clippedTitle}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Subtle Gap Arc Annotations (between ring layers) */}
            {layout.ringBands.map((band) => (
              <text
                key={`gap-label-${band.depth}`}
                fill={palette.gapLabelText}
                fontSize="7.5"
                fontFamily="var(--font-mono)"
                fontWeight="700"
                letterSpacing="0.12em"
                pointerEvents="none"
                opacity="0.82"
              >
                <textPath
                  href={`#gap-arc-${band.depth}`}
                  startOffset="50%"
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {getLayerLabel(band.depth)}
                </textPath>
              </text>
            ))}

            {/* Center Core Disc — navigates up or resets to root */}
            <g
              tabIndex={0}
              role="button"
              aria-label={
                activeFocusId === 'root'
                  ? 'OS Core overview'
                  : `Navigate back from ${focusNode?.name}`
              }
              onClick={() => {
                if (activeFocusId !== 'root') {
                  handleStepBack();
                } else {
                  setPopupNodeId('root');
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (activeFocusId !== 'root') handleStepBack();
                }
              }}
              style={{ cursor: 'pointer', outline: 'none' }}
            >
              <circle
                cx={CX}
                cy={CY}
                r={68}
                fill={palette.coreBg}
                stroke={palette.coreStroke}
                strokeWidth="2"
                filter={hoveredId === 'root' ? 'url(#chart-grey-glow)' : undefined}
              />
              <circle
                cx={CX}
                cy={CY}
                r={60}
                fill={palette.coreInner}
                stroke={palette.coreStroke}
                strokeWidth="0.75"
                strokeDasharray="2 3"
              />
              <text
                x={CX}
                y={CY - 12}
                textAnchor="middle"
                fill={palette.coreText}
                fontSize="10.5"
                fontFamily="var(--font-mono)"
                fontWeight="800"
                letterSpacing="0.06em"
              >
                {activeFocusId === 'root'
                  ? 'SYSTEM CORE'
                  : `← ${focusNode?.name?.slice(0, 12).toUpperCase()}`}
              </text>
              <text
                x={CX}
                y={CY + 5}
                textAnchor="middle"
                fill={palette.coreSubText}
                fontSize="8.5"
                fontFamily="var(--font-mono)"
                fontWeight="600"
              >
                {focusNode
                  ? `${focusNode.runningCount}/${focusNode.totalCount} active`
                  : 'Telemetry'}
              </text>
              <text
                x={CX}
                y={CY + 20}
                textAnchor="middle"
                fill={palette.coreSubText}
                fontSize="7"
                fontFamily="var(--font-mono)"
                fontWeight="700"
                letterSpacing="0.08em"
              >
                {activeFocusId === 'root' ? 'CLICK RING TO DRILL' : 'CLICK TO GO UP'}
              </text>
            </g>
          </svg>
        )}

        {/* Hover Compact Information Tooltip */}
        {hoveredNode && !popupNode && (
          <div
            style={{ left: tooltipPos.left, top: tooltipPos.top }}
            className="pointer-events-none absolute z-30 w-60 rounded-xl border border-[var(--border-color)] bg-[var(--card-bg)]/95 p-3 shadow-[3px_3px_0px_var(--shadow-color)] backdrop-blur-xs text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="font-extrabold text-[var(--foreground)] truncate">
                {hoveredNode.name}
              </div>
              <span className="font-mono text-[9px] uppercase px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--muted-text)] border border-[var(--border-subtle)] shrink-0">
                {hoveredNode.kind === 'app'
                  ? hoveredNode.runningCount
                    ? 'Running'
                    : 'Tracked'
                  : `${hoveredNode.totalCount} apps`}
              </span>
            </div>

            <div className="mt-1 font-mono text-[10px] text-[var(--subtle-text)] truncate">
              {hoveredNode.zone}
              {hoveredNode.appData?.primary_pid ? ` · PID ${hoveredNode.appData.primary_pid}` : ''}
            </div>

            {hoveredNode.path && (
              <div className="mt-1.5 font-mono text-[10px] text-[var(--muted-text)] truncate">
                {hoveredNode.path}
              </div>
            )}

            <div className="mt-2 pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] font-mono text-[var(--subtle-text)]">
              <span>
                {hoveredNode.children?.length > 0
                  ? 'Click to expand level'
                  : 'Click for metadata'}
              </span>
              {hoveredNode.activeSensorCount > 0 && (
                <span className="text-[var(--foreground)] font-bold">
                  Sensor: {hoveredNode.activeSensorCount}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Click Detailed Information Popup */}
        {popupNode && (
          <div
            className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setPopupNodeId(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Details for ${popupNode.name}`}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl border-2 border-[var(--border-color)] bg-[var(--card-bg)] shadow-[6px_6px_0px_var(--shadow-color)] overflow-hidden"
            >
              {/* Popup Header */}
              <div className="px-5 py-3.5 border-b-2 border-[var(--border-subtle)] bg-[var(--surface-subtle)] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--subtle-text)]">
                    {popupNode.zone} {popupNode.ring ? `· Ring ${popupNode.ring}` : ''}
                  </div>
                  <h3 className="text-base font-extrabold text-[var(--foreground)] truncate">
                    {popupNode.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPopupNodeId(null)}
                  aria-label="Close detail popup"
                  className="p-1.5 rounded-full border border-[var(--border-color)] text-[var(--foreground)] hover:bg-[var(--card-bg)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Popup Body — strictly real backend metadata */}
              <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto text-xs font-mono">
                {popupNode.kind === 'app' && popupNode.appData ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--subtle-text)] uppercase">Process</div>
                        <div className="font-bold text-[var(--foreground)] mt-0.5 truncate">
                          {popupNode.appData.process_name || 'Unavailable'}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--subtle-text)] uppercase">State &amp; PID</div>
                        <div className="font-bold text-[var(--foreground)] mt-0.5">
                          {popupNode.appData.is_running ? 'Running' : 'Not running'}
                          {popupNode.appData.primary_pid
                            ? ` · PID ${popupNode.appData.primary_pid}`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-1.5">
                        <span className="text-[var(--subtle-text)] shrink-0">Executable Path</span>
                        <span className="text-[var(--foreground)] text-right break-all">
                          {popupNode.appData.exe_path || popupNode.appData.path || 'Unavailable'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-1.5">
                        <span className="text-[var(--subtle-text)] shrink-0">Tracked PIDs</span>
                        <span className="text-[var(--foreground)] text-right">
                          {popupNode.appData.pids?.length > 0
                            ? popupNode.appData.pids.join(', ')
                            : 'None active'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-1.5">
                        <span className="text-[var(--subtle-text)] shrink-0">Sector Path</span>
                        <span className="text-[var(--foreground)] text-right">
                          {popupNode.appData.spatial?.sector_path?.join(' / ') || 'Unavailable'}
                        </span>
                      </div>
                    </div>

                    {/* Sensor & File Reach Section */}
                    <div className="space-y-2 pt-1">
                      <div className="text-[10px] uppercase tracking-wider text-[var(--subtle-text)] font-bold">
                        Hardware &amp; Filesystem Access
                      </div>

                      <div className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)] space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-[var(--muted-text)]">
                            <Mic className="w-3.5 h-3.5" /> Microphone
                          </span>
                          <span className="font-bold text-[var(--foreground)]">
                            {popupNode.appData.microphone?.active
                              ? 'Active'
                              : popupNode.appData.microphone?.last_start
                              ? `Last: ${popupNode.appData.microphone.last_start}`
                              : 'No recent access'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-[var(--muted-text)]">
                            <Video className="w-3.5 h-3.5" /> Webcam
                          </span>
                          <span className="font-bold text-[var(--foreground)]">
                            {popupNode.appData.webcam?.active
                              ? 'Active'
                              : popupNode.appData.webcam?.last_start
                              ? `Last: ${popupNode.appData.webcam.last_start}`
                              : 'No recent access'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-[var(--muted-text)]">
                            <FolderOpen className="w-3.5 h-3.5" /> Personal Folders
                          </span>
                          <span className="font-bold text-[var(--foreground)]">
                            {popupNode.appData.file_reach?.has_access
                              ? `${popupNode.appData.file_reach.folders_touched?.length || 0} folders`
                              : 'No access recorded'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--subtle-text)]">Tracked</div>
                        <div className="text-sm font-extrabold text-[var(--foreground)] mt-0.5">
                          {popupNode.totalCount}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--subtle-text)]">Running</div>
                        <div className="text-sm font-extrabold text-[var(--foreground)] mt-0.5">
                          {popupNode.runningCount}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-subtle)]">
                        <div className="text-[10px] text-[var(--subtle-text)]">Sensors Live</div>
                        <div className="text-sm font-extrabold text-[var(--foreground)] mt-0.5">
                          {popupNode.activeSensorCount}
                        </div>
                      </div>
                    </div>

                    {popupNode.path && (
                      <div className="flex justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
                        <span className="text-[var(--subtle-text)]">Directory</span>
                        <span className="text-[var(--foreground)] break-all text-right">
                          {popupNode.path}
                        </span>
                      </div>
                    )}

                    {popupNode.children?.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] uppercase tracking-wider text-[var(--subtle-text)]">
                          Direct Contents ({popupNode.children.length})
                        </div>
                        <div className="max-h-40 overflow-y-auto divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl">
                          {popupNode.children.slice(0, 20).map((cid) => {
                            const child = tree.nodesById.get(cid);
                            if (!child) return null;
                            return (
                              <button
                                type="button"
                                key={cid}
                                onClick={() => {
                                  setPopupNodeId(null);
                                  handleSegmentClick(child);
                                }}
                                className="w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-[var(--surface-subtle)] cursor-pointer"
                              >
                                <span className="truncate text-[var(--foreground)]">{child.name}</span>
                                <span className="text-[10px] text-[var(--subtle-text)] shrink-0 ml-2">
                                  {child.kind === 'app'
                                    ? child.runningCount
                                      ? 'Running'
                                      : 'Idle'
                                    : `${child.totalCount} items`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Popup Footer */}
              <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] flex items-center justify-between gap-2">
                {popupNode.children?.length > 0 && popupNode.id !== activeFocusId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFocusRootId(popupNode.id);
                      setSelectedId(popupNode.id);
                      setPopupNodeId(null);
                    }}
                    className="px-3.5 py-1.5 rounded-full border border-[var(--border-color)] bg-[var(--foreground)] text-[var(--background)] text-xs font-bold cursor-pointer"
                  >
                    Expand Level
                  </button>
                ) : (
                  <span className="text-[10px] font-mono text-[var(--subtle-text)]">
                    {telemetry?.meta?.scan_time ? `Scan: ${telemetry.meta.scan_time}` : ''}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setPopupNodeId(null)}
                  className="px-4 py-1.5 rounded-full border border-[var(--border-color)] bg-[var(--card-bg)] text-[var(--foreground)] text-xs font-bold cursor-pointer hover:bg-[var(--surface-subtle)]"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Compact Status Strip */}
      <div className="relative z-20 px-4 py-2 border-t border-[var(--border-subtle)] bg-[var(--card-bg)]/90 flex items-center justify-between gap-3 text-[11px] font-mono text-[var(--muted-text)]">
        <div className="truncate">
          {telemetry?.meta ? (
            <>
              <strong className="text-[var(--foreground)]">
                {telemetry.meta.running_apps_count}
              </strong>{' '}
              running / {telemetry.meta.total_apps_tracked} tracked · User:{' '}
              <strong className="text-[var(--foreground)]">{telemetry.meta.active_user}</strong>
            </>
          ) : (
            'Awaiting telemetry snapshot'
          )}
        </div>
        <div className="hidden sm:flex items-center gap-3 text-[10px] text-[var(--subtle-text)] shrink-0">
          <span>Hover: expand</span>
          <span>·</span>
          <span>Click: drill / inspect</span>
          <span>·</span>
          <span className="uppercase">{telemetryStatus}</span>
        </div>
      </div>
    </div>
  );
}
