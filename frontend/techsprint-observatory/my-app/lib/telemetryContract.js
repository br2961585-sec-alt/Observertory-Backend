/**
 * Normalized V2 telemetry schema utilities and constants shared across server and client.
 * Matches backend-v2/acquired.py and backend-v2/assembly.js semantics.
 */

export const RING_CONFIG = [
  {
    id: 1,
    title: 'Windows Core',
    shortName: 'CORE',
    zone: 'Windows Core',
    path: 'C:\\Windows\\System32',
    description: 'Core OS services, system executables, and kernel pseudo-processes',
  },
  {
    id: 2,
    title: 'Drive Space',
    shortName: 'DRIVE',
    zone: 'Drive Space',
    path: 'C:\\Program Files',
    description: 'System-wide installed applications, Store packages, and shared runtimes',
  },
  {
    id: 3,
    title: 'User Profiles',
    shortName: 'PROFILES',
    zone: 'User Profile',
    path: 'C:\\Users',
    description: 'Per-user profile directories outside the active user subdirectories',
  },
  {
    id: 4,
    title: 'User Subdirectories',
    shortName: 'USER SPACE',
    zone: 'User Subdirectory',
    path: 'C:\\Users\\<active_user>\\AppData',
    description: 'Active user AppData binaries, Downloads, user tools, and PWAs',
  },
];

export const PSEUDO_OS_IDENTITIES = new Set([
  'system',
  'registry',
  'memcompression',
  'memory compression',
  'secure system',
  'system idle process',
  'idle',
  'gameinput',
]);

export const CORE_OS_PROTECTED_EXES = new Set([
  'svchost.exe',
  'lsass.exe',
  'csrss.exe',
  'services.exe',
  'wininit.exe',
  'smss.exe',
  'dwm.exe',
  'fontdrvhost.exe',
  'winlogon.exe',
  'audiodg.exe',
  'conhost.exe',
  'sihost.exe',
  'ctfmon.exe',
  'taskhostw.exe',
  'spoolsv.exe',
  'dashost.exe',
  'searchindexer.exe',
  'aggregatorhost.exe',
]);

export function sanitizeDisplayText(value) {
  return String(value ?? '')
    .replace(/\u0000.*$/g, '')
    .replace(/[\x00-\x1f]/g, '')
    .trim();
}

export function slugifyAppId(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isProtectedApp(app) {
  if (!app) return false;
  const pid = Number(app.primary_pid || 0);
  if (app.is_running && pid > 0 && pid <= 4) return true;
  if (String(app.integrity_level || '') === 'System') return true;
  const procLower = String(app.process_name || '').trim().toLowerCase();
  const appLower = String(app.app_name || '').trim().toLowerCase();
  if (CORE_OS_PROTECTED_EXES.has(procLower) || PSEUDO_OS_IDENTITIES.has(procLower)) {
    return true;
  }
  if (PSEUDO_OS_IDENTITIES.has(appLower)) {
    return true;
  }
  return false;
}

export function computeEffectiveRing(app, activeUser = '') {
  const sp = app?.spatial || {};
  const raw = Math.min(4, Math.max(1, Number(sp.ring) || 2));
  const pathStr = String(app?.path || app?.exe_path || sp.full_address || '')
    .replace(/\//g, '\\')
    .toLowerCase();
  const keys = (sp.location_keys || []).map((k) => String(k || '').toLowerCase());
  const names = [app?.app_name, app?.process_name, keys[0], keys[keys.length - 1]]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase());

  if (raw === 1) return 1;
  if (names.some((n) => PSEUDO_OS_IDENTITIES.has(n) || CORE_OS_PROTECTED_EXES.has(n))) return 1;
  if (/^[a-z]:\\windows(?:\\|$)/i.test(pathStr)) return 1;
  if (sp.is_pwa) return 4;
  if (pathStr.endsWith('.lnk')) {
    if (pathStr.includes('\\appdata\\')) return 4;
    if (pathStr.includes('\\users\\')) return 3;
  }
  const usersMatch = pathStr.match(/^[a-z]:\\users\\([^\\]+)(?:\\([^\\]+))?/i);
  if (usersMatch) {
    const profile = usersMatch[1];
    const subdir = usersMatch[2];
    if (!activeUser || profile === activeUser.toLowerCase()) {
      return subdir ? 4 : 3;
    }
    return 3;
  }
  return raw;
}

export function resolveSafeIconUrl(iconField, { rewriteIconUrls = true } = {}) {
  if (!iconField || typeof iconField !== 'string') return null;
  const raw = iconField.trim();
  if (!raw) return null;
  if (!rewriteIconUrls) return raw;
  const filename = raw.replace(/^\/?icons\//i, '');
  if (!/^[a-f0-9]{8,32}\.png$/i.test(filename)) return null;
  return `/api/icons/${filename}`;
}

export function normalizeCollectorPayload(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.apps)) {
    throw new Error('Collector JSON missing required apps array.');
  }

  const metaInput = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
  const activeUser = sanitizeDisplayText(
    metaInput.active_user || raw.skeleton?.ring4_active_user?.username || ''
  );

  const meta = {
    version: sanitizeDisplayText(metaInput.version || '2.0.0'),
    timestamp: Number(metaInput.timestamp ?? raw.timestamp ?? 0),
    scan_time: sanitizeDisplayText(metaInput.scan_time ?? raw.scan_time ?? ''),
    refresh_interval_sec: Number(metaInput.refresh_interval_sec ?? raw.refresh_interval_sec ?? 1.5),
    active_user: activeUser,
    total_apps_tracked: Number(metaInput.total_apps_tracked ?? raw.total_apps_tracked ?? raw.apps.length),
    running_apps_count: Number(metaInput.running_apps_count ?? raw.running_apps_count ?? 0),
    active_hardware_count: Number(metaInput.active_hardware_count ?? raw.active_hardware_count ?? 0),
    active_location_count: Number(metaInput.active_location_count ?? raw.active_location_count ?? 0),
    apps_with_file_reach: Number(metaInput.apps_with_file_reach ?? raw.apps_with_file_reach ?? 0),
  };

  const skeleton = {
    ring1_windows: Array.isArray(raw.skeleton?.ring1_windows) ? raw.skeleton.ring1_windows : ['Windows'],
    ring2_drive: Array.isArray(raw.skeleton?.ring2_drive) ? raw.skeleton.ring2_drive : [],
    ring3_users: Array.isArray(raw.skeleton?.ring3_users) ? raw.skeleton.ring3_users : [],
    ring4_active_user: {
      username: sanitizeDisplayText(raw.skeleton?.ring4_active_user?.username || activeUser),
      subdirectories: Array.isArray(raw.skeleton?.ring4_active_user?.subdirectories)
        ? raw.skeleton.ring4_active_user.subdirectories
        : [],
    },
  };

  const file_summary = {
    monitored_folders: Array.isArray(raw.file_summary?.monitored_folders)
      ? raw.file_summary.monitored_folders
      : [],
    folder_counts:
      raw.file_summary?.folder_counts && typeof raw.file_summary.folder_counts === 'object'
        ? raw.file_summary.folder_counts
        : {},
    recent_events: Array.isArray(raw.file_summary?.recent_events)
      ? raw.file_summary.recent_events
      : [],
    app_activity:
      raw.file_summary?.app_activity && typeof raw.file_summary.app_activity === 'object'
        ? raw.file_summary.app_activity
        : {},
  };

  const location_status = {
    service_state: sanitizeDisplayText(raw.location_status?.service_state || 'Unknown'),
    hkcu_consent: sanitizeDisplayText(raw.location_status?.hkcu_consent || 'Unknown'),
    hklm_consent: sanitizeDisplayText(raw.location_status?.hklm_consent || 'Unknown'),
  };

  const nonpackaged_permissions = {
    microphone: sanitizeDisplayText(raw.nonpackaged_permissions?.microphone || 'Unknown'),
    webcam: sanitizeDisplayText(raw.nonpackaged_permissions?.webcam || 'Unknown'),
    location: sanitizeDisplayText(raw.nonpackaged_permissions?.location || 'Unknown'),
  };

  const usedIds = new Set();

  const apps = raw.apps.filter(Boolean).map((item, idx) => {
    const appName = sanitizeDisplayText(item.app_name || item.process_name || `App ${idx}`);
    const processName = sanitizeDisplayText(item.process_name || '');
    const appPath = sanitizeDisplayText(item.path || '');
    const exePath = sanitizeDisplayText(item.exe_path || item.path || '');
    const effectiveRing = computeEffectiveRing(item, activeUser);
    const pids = Array.isArray(item.pids)
      ? Array.from(new Set(item.pids.map((p) => Number(p)).filter((p) => Number.isFinite(p) && p > 0)))
      : [];
    const primaryPid =
      item.primary_pid != null && Number(item.primary_pid) > 0
        ? Number(item.primary_pid)
        : pids[0] || null;

    const baseKey =
      (appName || processName || appPath || String(primaryPid || idx)).toLowerCase();
    let stableKey = baseKey;
    let suffix = 1;
    while (usedIds.has(stableKey)) {
      suffix += 1;
      stableKey = `${baseKey}#${suffix}`;
    }
    usedIds.add(stableKey);

    const slugBase = slugifyAppId(appName || processName || `app-${idx}`) || `app-${idx}`;
    const slug = suffix > 1 ? `${slugBase}-${suffix}` : slugBase;

    const mic = item.microphone || {};
    const cam = item.webcam || {};
    const loc = item.location || {};
    const fileReach = item.file_reach || {};

    const normalized = {
      id: stableKey,
      slug,
      app_name: appName,
      process_name: processName,
      path: appPath,
      exe_path: exePath,
      package_family_name: sanitizeDisplayText(item.package_family_name || ''),
      per_app_permissions_supported: Boolean(item.per_app_permissions_supported),
      icon: resolveSafeIconUrl(item.icon, options),
      raw_icon: item.icon || null,
      integrity_level: sanitizeDisplayText(item.integrity_level || 'Unknown'),
      spatial: {
        ring: Number(item.spatial?.ring || effectiveRing),
        effective_ring: effectiveRing,
        zone: sanitizeDisplayText(
          item.spatial?.zone ||
            RING_CONFIG.find((r) => r.id === effectiveRing)?.zone ||
            'Drive Space'
        ),
        location_keys: Array.isArray(item.spatial?.location_keys)
          ? item.spatial.location_keys.map(sanitizeDisplayText).filter(Boolean)
          : [],
        sector_path: Array.isArray(item.spatial?.sector_path)
          ? item.spatial.sector_path.map(sanitizeDisplayText).filter(Boolean)
          : [],
        full_address: sanitizeDisplayText(item.spatial?.full_address || appPath || ''),
        parent_dir: sanitizeDisplayText(item.spatial?.parent_dir || ''),
        is_pwa: Boolean(item.spatial?.is_pwa),
      },
      pids,
      primary_pid: primaryPid,
      is_running: item.is_running !== false,
      microphone: {
        active: Boolean(mic.active),
        permission: sanitizeDisplayText(mic.permission || 'Unknown'),
        last_start: mic.last_start || null,
        wasapi_session: Boolean(mic.wasapi_session),
        device: mic.device ? sanitizeDisplayText(mic.device) : null,
      },
      webcam: {
        active: Boolean(cam.active),
        permission: sanitizeDisplayText(cam.permission || 'Unknown'),
        last_start: cam.last_start || null,
      },
      location: {
        active: Boolean(loc.active),
        permission: sanitizeDisplayText(loc.permission || 'Unknown'),
        last_start: loc.last_start || null,
        last_stop: loc.last_stop || null,
        source: loc.source || null,
      },
      file_reach: {
        folders_touched: Array.isArray(fileReach.folders_touched)
          ? fileReach.folders_touched
          : [],
        recent_files: Array.isArray(fileReach.recent_files) ? fileReach.recent_files : [],
        has_access: Boolean(fileReach.has_access),
      },
    };

    normalized.is_protected = isProtectedApp(normalized);
    normalized.has_active_hardware = Boolean(
      normalized.microphone.active || normalized.webcam.active
    );
    normalized.has_active_location = Boolean(normalized.location.active);
    return normalized;
  });

  return {
    meta,
    location_status,
    nonpackaged_permissions,
    skeleton,
    file_summary,
    apps,
    freshness: raw.freshness || 'snapshot',
  };
}
