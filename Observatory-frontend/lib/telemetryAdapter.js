import { AssemblyEngine, RING_DEFS } from '@observatory-assembly';

export { AssemblyEngine, RING_DEFS };

/** Resolve Next.js basePath-aware API base URL (empty string for root deployments). */
export function getApiBaseUrl() {
  const raw = (process.env.NEXT_PUBLIC_BASE_PATH || '').trim();
  if (!raw || raw === '/') return '';
  const withLeading = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeading.replace(/\/+$/, '');
}

/** Resolve collector telemetry endpoint without hardcoding across views. */
export function getCollectorUrl() {
  const override = (process.env.NEXT_PUBLIC_COLLECTOR_URL || '').trim();
  if (override) return override;
  return `${getApiBaseUrl()}/api/telemetry`;
}

export const RING_CONFIG = [
  {
    id: 1,
    name: RING_DEFS[1].title,
    zone: RING_DEFS[1].zone,
    shortName: 'WINDOWS CORE',
    path: '%SystemRoot%\\',
    accent: RING_DEFS[1].accent,
    description: 'Core OS services, system binaries, and kernel pseudo-processes',
  },
  {
    id: 2,
    name: RING_DEFS[2].title,
    zone: RING_DEFS[2].zone,
    shortName: 'DRIVE SPACE',
    path: '%ProgramFiles% · %ProgramData%',
    accent: RING_DEFS[2].accent,
    description: 'Installed desktop software across Program Files and system drives',
  },
  {
    id: 3,
    name: RING_DEFS[3].title,
    zone: RING_DEFS[3].zone,
    shortName: 'USER PROFILES',
    path: '%SystemDrive%\\Users\\<Profile>\\',
    accent: RING_DEFS[3].accent,
    description: 'Standalone binaries and tools under Windows user profile directories',
  },
  {
    id: 4,
    name: RING_DEFS[4].title,
    zone: RING_DEFS[4].zone,
    shortName: 'USER SUBDIRS',
    path: '%USERPROFILE%\\AppData · Downloads',
    accent: RING_DEFS[4].accent,
    description: 'AppData runtimes, portable apps, PWAs, and Downloads binaries',
  },
];

/**
 * Derive live Ring 1-4 display paths from collector.json's skeleton when available.
 */
export function getRingConfigForSkeleton(skeleton) {
  if (!skeleton || typeof skeleton !== 'object') {
    return RING_CONFIG;
  }

  const ring1Root = Array.isArray(skeleton.ring1_windows) && skeleton.ring1_windows[0];
  const driveRoots = Array.isArray(skeleton.ring2_drive) ? skeleton.ring2_drive.filter(Boolean) : [];
  const activeUser = skeleton.ring4_active_user?.username;
  const subdirs = Array.isArray(skeleton.ring4_active_user?.subdirectories)
    ? skeleton.ring4_active_user.subdirectories.filter(Boolean)
    : [];

  return RING_CONFIG.map((cfg) => {
    if (cfg.id === 1 && ring1Root) {
      return { ...cfg, path: `%SystemDrive%\\${ring1Root}\\` };
    }
    if (cfg.id === 2 && driveRoots.length > 0) {
      return { ...cfg, path: driveRoots.slice(0, 2).join(' · ') };
    }
    if (cfg.id === 3 && activeUser) {
      return { ...cfg, path: `Users\\${activeUser} (+${Math.max(0, (skeleton.ring3_users?.length || 1) - 1)})` };
    }
    if (cfg.id === 4 && activeUser) {
      const subLabel = subdirs.slice(0, 2).join(' · ') || 'AppData';
      return { ...cfg, path: `${activeUser}\\${subLabel}` };
    }
    return cfg;
  });
}

const lower = (value) => String(value == null ? '' : value).toLowerCase();

/**
 * Normalize raw collector.json apps using V2 AssemblyEngine rules so every
 * dashboard view shares identical IDs, rings, sectors, and icon URLs.
 */
export function normalizeTelemetryApps(telemetry) {
  if (!telemetry || !Array.isArray(telemetry.apps)) {
    return [];
  }

  const engine = new AssemblyEngine({ collectorUrl: getCollectorUrl() });
  engine.setSkeleton(telemetry.skeleton || {});

  const nameOf = (app) => String((app && (app.app_name || app.process_name)) || '');
  const pidOf = (app) => (app && (app.primary_pid || (app.pids && app.pids[0]))) || 0;

  const running = telemetry.apps.filter((app) => app && app.is_running !== false);
  const stopped = telemetry.apps.filter((app) => app && app.is_running === false);

  const buckets = { 1: [], 2: [], 3: [], 4: [] };
  for (const app of running) {
    const ring = engine.effectiveRing(app);
    (buckets[ring] || buckets[2]).push(app);
  }
  for (const ring of [1, 2, 3, 4]) {
    buckets[ring].sort(
      (a, b) =>
        nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base' }) ||
        pidOf(a) - pidOf(b)
    );
  }

  const usedIds = new Set();
  const normalized = [];

  const pushApp = (app, ring, indexFallback) => {
    const baseId =
      lower(app.app_name || app.process_name || app.path || app.primary_pid || 'app') ||
      `app-${indexFallback}`;
    let id = baseId;
    let suffix = 1;
    while (usedIds.has(id)) {
      suffix += 1;
      id = `${baseId}#${suffix}`;
    }
    usedIds.add(id);

    const pids = Array.isArray(app.pids) ? app.pids.filter(Boolean) : [];
    const primaryPid = app.primary_pid || pids[0] || null;
    const sectorName = engine.sectorNameFor(app, ring);
    const sectorKey = engine.sectorKeyFor(app, ring);
    const ringInfo = RING_DEFS[ring] || RING_DEFS[2];
    const iconUrl = engine._iconUrlFor(app, ring);

    const micActive = Boolean(app.microphone?.active);
    const camActive = Boolean(app.webcam?.active);
    const locationActive = Boolean(app.location?.active);
    const fileReach = Boolean(app.file_reach?.has_access);
    const isRunning = app.is_running !== false;

    const level =
      micActive || camActive
        ? 'alarm'
        : locationActive
        ? 'location'
        : fileReach
        ? 'file'
        : 'dull';

    normalized.push({
      id,
      slug: encodeURIComponent(id),
      app_name: app.app_name || app.process_name || 'Unknown App',
      name: app.app_name || app.process_name || 'Unknown App',
      process_name: app.process_name || '',
      path: app.path || app.exe_path || '',
      exe_path: app.exe_path || app.path || '',
      packageFamilyName: app.package_family_name || '',
      perAppPermissionsSupported: Boolean(app.per_app_permissions_supported),
      integrityLevel: app.integrity_level || 'Unknown',
      isRunning,
      status: isRunning ? 'running' : 'stopped',
      pid: primaryPid,
      primary_pid: primaryPid,
      pids,
      ring,
      layer: ring,
      zone: ringInfo.zone,
      ringTitle: ringInfo.title,
      sectorKey,
      sectorName,
      directoryTier: ring === 1 ? ringInfo.title : `${ringInfo.title} · ${sectorName}`,
      icon: app.icon || null,
      iconUrl,
      spatial: app.spatial || {},
      microphone: app.microphone || { active: false, permission: 'Unknown' },
      webcam: app.webcam || { active: false, permission: 'Unknown' },
      location: app.location || { active: false, permission: 'Unknown' },
      file_reach: app.file_reach || { folders_touched: [], recent_files: [], has_access: false },
      micActive,
      camActive,
      locationActive,
      fileReach,
      hasLiveSensor: micActive || camActive || locationActive,
      level,
      isProtectedCore: ring === 1 && (app.integrity_level || 'Unknown') === 'System',
      raw: app,
    });
  };

  for (const ring of [1, 2, 3, 4]) {
    buckets[ring].forEach((app, idx) => pushApp(app, ring, idx));
  }

  stopped.forEach((app, idx) => {
    const ring = engine.effectiveRing(app);
    pushApp(app, ring, idx);
  });

  return normalized;
}

/**
 * Filter a raw collector.json payload down to the enabled directory rings before
 * passing it into Botony's AssemblyEngine geometry pass.
 */
export function filterTelemetryByLayers(telemetry, visibleLayers) {
  if (!telemetry || !Array.isArray(telemetry.apps)) return telemetry;
  if (!Array.isArray(visibleLayers) || visibleLayers.length >= 4) return telemetry;

  const allowed = new Set(visibleLayers);
  const probe = new AssemblyEngine();
  probe.setSkeleton(telemetry.skeleton || {});

  return {
    ...telemetry,
    apps: telemetry.apps.filter((app) => allowed.has(probe.effectiveRing(app))),
  };
}

/**
 * Build chronological log strings from real file_reach events + ConsentStore timestamps.
 */
export function buildAppEventLogs(app) {
  if (!app) return [];
  const lines = [];

  const recentFiles = Array.isArray(app.file_reach?.recent_files)
    ? app.file_reach.recent_files
    : [];
  for (const ev of recentFiles) {
    const time = ev.time || ev.timestamp || '--:--:--';
    const action = String(ev.action || 'ACCESS').toUpperCase();
    lines.push(`[${time}] EXEC ${action} ${ev.folder || ''}\\${ev.filename || ''}`);
  }

  if (app.micActive) {
    lines.push(
      `[LIVE] ALERT Microphone active${app.microphone?.device ? ` (${app.microphone.device})` : ''}${app.microphone?.wasapi_session ? ' · WASAPI eCapture' : ''}`
    );
  } else if (app.microphone?.last_start) {
    lines.push(`[${app.microphone.last_start}] STREAM Last microphone usage`);
  }

  if (app.camActive) {
    lines.push('[LIVE] ALERT Webcam capture active');
  } else if (app.webcam?.last_start) {
    lines.push(`[${app.webcam.last_start}] STREAM Last webcam usage`);
  }

  if (app.locationActive) {
    lines.push(
      `[LIVE] WARN Location query active${app.location?.source ? ` (${app.location.source})` : ''}`
    );
  } else if (app.location?.last_start) {
    lines.push(`[${app.location.last_start}] WARN Last location usage`);
  }

  return lines;
}
