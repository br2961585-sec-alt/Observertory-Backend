# API & Telemetry Data Mapping — Observatory

This document maps every real data source in `my-app/observatory-backend-backup/` to its current or target consumer in `my-app/`.

---

## 1. Current Transport Architecture Gap

- **Backend Output:** `acquired.py` writes atomic snapshots every `1.5s` to `my-app/observatory-backend-backup/collector.json` (also served statically over `python -m http.server 8000` by `launcher.py`).
- **Frontend Consumption:** `my-app/` currently consumes **zero backend data** — `ObservatoryContext.jsx` reads exclusively from `my-app/data/mockData.js`.
- **Integration Requirement:** Because there is no REST framework in Python (`acquired.py` uses stdlib + atomic file writes), the cleanest bridge is a **Next.js App Router Route Handler** (e.g., `GET /api/telemetry` in `my-app/app/api/telemetry/route.js`) that reads `collector.json` directly from disk (with safe fallback/status metadata if the file is missing or `timestamp` is stale >5s), polled by `ObservatoryContext` every `1500ms`.

---

## 2. Backend-to-Frontend Field Mapping

### 2.1 Global / Collector Metadata (`meta` + `file_summary`)

| Backend Field (`collector.json`) | Type / Example Value | Target Frontend Consumer | Current Frontend Mock Field (to Replace) | Status |
|---|---|---|---|---|
| `meta.version` | `"1.0.0"` | `Navbar.jsx` version badge | Hardcoded `"v3.2"` | Mapped |
| `meta.timestamp` / `meta.scan_time` | `1795784152.01`, `"2026-11-27 18:25:52"` | `Navbar.jsx`, `SystemPulse.jsx` freshness check (`live` / `stale` / `offline`) | Hardcoded `"LIVE 100ms"` / `"Sampling: 100ms"` | Mapped |
| `meta.refresh_interval_sec` | `1.5` | Polling cadence display & timer | Hardcoded `1800ms` / `"100ms"` | Mapped |
| `meta.active_user` | `"dhanu"` | `Navbar.jsx` / host header badge | `UserContext` (`"Alex Mercer"`) | Mapped |
| `meta.total_apps_tracked` | `137` | `SystemPulse.jsx` & `ProcessList.jsx` counter | `apps.length` (`7`) | Mapped |
| `meta.running_apps_count` | `120` | `SystemPulse.jsx` primary counter | `8 ACTIVE PROCESSES` | Mapped |
| `meta.active_hardware_count` | `1` | `SystemPulse.jsx` & `Navbar.jsx` alert pill | Unmapped (previously `securityScore: 88`) | Mapped |
| `meta.apps_with_file_reach` | `0` | `SystemPulse.jsx` & alert filter | Unmapped | Mapped |
| `file_summary.monitored_folders` | `["Pictures (...)", ...]` | `/settings` monitored paths readout | Static `layerConfig` paths | Mapped |
| `file_summary.folder_counts` | `{ Pictures, Documents, Desktop, Downloads }` | `SystemPulse.jsx` / File Activity summary | Unmapped (`queueVelocity`) | Mapped |
| `file_summary.recent_events[]` | `[{ timestamp, folder, action, filename, filepath, app_name, process_name, pid }]` | `LogStream.jsx` (global activity feed) | Fabricated `mockData` `logs[]` | Mapped |

---

### 2.2 Spatial Disk Skeleton (`skeleton`)

| Backend Field (`collector.json`) | Example Value | Target Frontend Consumer | Notes |
|---|---|---|---|
| `skeleton.ring1_windows` | `["Windows"]` | `SolarCanvas.jsx` (Ring 1 Core), `/settings` | Replaces hardcoded `C:\WINDOWS` core card |
| `skeleton.ring2_drive` | `["C:\\Program Files", "C:\\Program Files (x86)", "C:\\ProgramData", "D:\\"]` | `SolarCanvas.jsx` (Ring 2 sectors), `/settings` | Dynamic drives & program directories |
| `skeleton.ring3_users` | `["All Users", "Default", "dhanu", "Public", ...]` | `SolarCanvas.jsx` (Ring 3 sectors), `/settings` | Populated only for running Ring 3 apps |
| `skeleton.ring4_active_user` | `{ username: "dhanu", subdirectories: ["AppData", "Downloads", ...] }` | `SolarCanvas.jsx` (Ring 4 sectors), `/settings` | Active user profile directory split |

---

### 2.3 Application & Process Object (`apps[]` item -> UI Components)

| Backend Field (`apps[i]`) | Type / Example | Target Frontend Consumer | Current Frontend Mock Field | Mapping Notes |
|---|---|---|---|---|
| `app_name` | `"Discord"` | `ProcessList.jsx`, `InspectorPanel.jsx`, `/details/[id]`, `SolarCanvas` node tooltip | `app.name` | Use `encodeURIComponent(app_name)` or slug as deterministic ID for `/details/[id]`. |
| `process_name` | `"Discord.exe"` | `ProcessList.jsx`, `InspectorPanel.jsx`, `/details/[id]` | None | New useful sub-label under `app_name`. |
| `path` / `exe_path` | `"C:\\Users\\dhanu\\AppData\\...\\Discord.exe"` | `ProcessList.jsx`, `InspectorPanel.jsx`, `/details/[id]` | `app.path` | May be `.lnk` path for Chromium PWAs when `spatial.is_pwa === true`. |
| `is_running` | `true` / `false` | `ProcessList.jsx` filter, `SolarCanvas.jsx` (`is_running !== false`), `Badge` | `app.status` (`'running'`/`'idle'`/`'terminated'`) | Stopped apps (`is_running: false`) come from historical `ConsentStore` mic/cam usage. |
| `primary_pid` | `6660` (or `null` if stopped) | `ProcessList.jsx`, `InspectorPanel.jsx` | `app.pid` | Real primary PID. |
| `pids[]` | `[6660, 10836, ...]` | `InspectorPanel.jsx`, `/details/[id]` | None (single `pid` only) | Enables accurate multi-process badge (e.g., `11 processes` for Chrome). |
| `spatial.ring` | `1 \| 2 \| 3 \| 4` | `SolarCanvas.jsx`, `ProcessList.jsx`, `/settings` (`visibleLayers`) | `app.layer` (`1..4`, misaligned) | Direct 1:1 mapping to Rings 1–4. |
| `spatial.zone` | `"Windows Core"`, `"Drive Space"`, `"User Profile"`, `"User Subdirectory"` | `InspectorPanel.jsx`, `/details/[id]`, `SolarCanvas` | `app.directoryTier` | Canonical zone name. |
| `spatial.sector_path` & `spatial.location_keys` | `["Users", "dhanu", "AppData"]` | `SolarCanvas.jsx` sector grouping, `/details/[id]` key pills | Hardcoded `ring1Raw`–`ring3Raw` | Drives sector partitioning in `AssemblyEngine`. |
| `spatial.is_pwa` | `false` / `true` | `InspectorPanel.jsx`, `/details/[id]` | None | Useful badge for Chrome/Edge PWAs. |
| `microphone.active` | `true` / `false` | `SolarCanvas` node alarm state, `ProcessList` alert badge, `InspectorPanel` | `permissions` (`perm-microphone`) | Real-time capture indicator. |
| `microphone.wasapi_session` | `true` / `false` | `InspectorPanel.jsx`, `/details/[id]` | None | Indicates active WASAPI audio session binding. |
| `microphone.last_start` | `"2026-07-26 23:13:22"` / `"WASAPI Session"` / `null` | `InspectorPanel.jsx`, `/details/[id]` | None | Historical telemetry from Windows ConsentStore. |
| `webcam.active` | `false` / `true` | `SolarCanvas` node alarm state, `ProcessList` alert badge, `InspectorPanel` | `permissions` (`perm-camera`) | Real-time webcam streaming state. |
| `webcam.last_start` | `"2026-07-20 23:46:30"` / `null` | `InspectorPanel.jsx`, `/details/[id]` | None | Last camera access timestamp. |
| `file_reach.has_access` | `true` / `false` | `SolarCanvas` node violet state, `ProcessList` badge | `permissions` (`perm-filesystem`) | Real-time personal folder touch flag. |
| `file_reach.folders_touched[]` | `["Documents", "Desktop"]` | `InspectorPanel.jsx`, `/details/[id]` | None | Specific personal vaults touched. |
| `file_reach.recent_files[]` | `[{ folder, action, filename, time }]` | `InspectorPanel.jsx` (`LogStream`), `/details/[id]` (`Table`) | `app.logs[]` | Exact file interaction trail. |

---

## 3. Sunburst / Pie Chart Data Mapping (`SolarCanvas.jsx` vs `assembly.js`)

| Aspect | Current `SolarCanvas.jsx` | Backend `assembly.js` + `collector.json` | Recommended Mapping Strategy |
|---|---|---|---|
| **Ring Count** | Core + 3 Rings | 4 Concentric Rings (Ring 1 = solid core disc; Rings 2–4 = segmented annular bands) | Upgrade `SolarCanvas.jsx` to 4 rings matching `AssemblyEngine.RING_DEFS`. |
| **Ring Sizing Basis** | Fixed pixel radii + `sizeMB` sector angles | Area-proportional ring radii & sector spans based on **running app count** | Port/import `AssemblyEngine.computeSunburstGeometry()` to derive ring radii and sector angles from live `apps[]` and `skeleton`. |
| **Individual App Dots** | Not rendered (only directory wedges exist) | Deterministic Vogel spiral (Ring 1) + golden-ratio annular coordinates (`processAppNodes`) | Render interactive app circles inside each sector colored by privacy state: `#ff4d00` / `#ef4444` (Mic/Cam live), violet/amber (File Reach), muted ink/slate (normal). |
| **Hover / Focus Physics** | Radial swell (`outerRadius + 10px`), static click expand | Accordion focus (`2.2x` sector weight anchored at original mid-angle) | Preserve crisp Nothing OS sector fill/border transitions while adopting `AssemblyEngine` sector geometry. |

---

## 4. Unmapped Frontend Fields (No Backend Source)

These fields currently exist in frontend views (`mockData.js`, components, pages) with **no corresponding field in `collector.json` or `acquired.py`**:
- **System Hardware:** `hostname`, `os`, `uptime`, `kernel`, `architecture`, `cpuModel`, `totalRam`, `usedRam`, `cpuUsage`, `queueVelocity`, `securityScore`.
- **Per-App Resource / Threat:** `cpu`, `ram`, `sizeMB`, `riskLevel`, `publisher`, `payload`, `logs[]`, `connections[]`, `protection[]`, Authenticode signature status.
- **User / RBAC:** `badgeId`, `department`, `role`, `email`, `Hardware TPM`, `Secure Boot`, `Session Token`, `auditEvents[]`.
- **Control Actions:** Remote/HTTP process `terminate`, `restart`, `pause`, `updateAppRisk`.
