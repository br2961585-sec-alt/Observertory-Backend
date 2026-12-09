# Backend Audit — Observatory (`my-app/observatory-backend-backup/`)

**Branch Verified:** `dhanush-v1.2` (clean working tree)  
**Directory Path Note:** The user request references `my-app/observatory-backend/`, whereas in branch `dhanush-v1.2` the backend directory is currently named `my-app/observatory-backend-backup/` (introduced in commit `53e3250`). All findings below reflect the exact files inside `my-app/observatory-backend-backup/`.

---

## 1. Server Architecture & Execution Model

Observatory's backend is **not a traditional REST API server** (there is no Express, FastAPI, Flask, or WebSocket server, and no database). Instead, it uses a **local daemon + static JSON snapshot + UMD client geometry engine** architecture:

1. **Telemetry Collector Daemon (`acquired.py`, 1,342 lines):**
   - Runs continuously on Windows 10/11 (64-bit) with a default scan interval of `1.5` seconds (configurable via CLI argument `python acquired.py <interval>`).
   - Writes the complete host snapshot to `collector.json` atomically (`collector.json.tmp` -> `os.replace(temp_file, STATE_FILE)`).
   - Manages single-instance execution via `acquired.pid`.
   - **Zero-Dependency Native Win32 Support:** Can run with pure Python stdlib (`ctypes` + `winreg` calling `kernel32`, `user32`, `version.dll`, `rstrtmgr.dll`), or automatically use optional accelerators listed in `requirements.txt` (`psutil>=5.9.0`, `pycaw>=20240101`, `comtypes>=1.4.0`, `watchdog>=3.0.0`).
2. **Orchestrator (`launcher.py`, 126 lines) & Batch Scripts (`run_observatory.bat`, `run_acquired.bat`, `install_dependencies.bat`):**
   - Checks/installs Python packages, spawns `acquired.py 1.5`, launches Python's built-in `python -m http.server <port>` (starting at port `8000`) rooted at the backend folder, and opens `reference/index.html` in the browser.
3. **Client Telemetry & Geometry Engine (`assembly.js`, 1,017 lines):**
   - UMD module usable via `<script>`, CommonJS, or ES modules (`AssemblyEngine`, `RING_DEFS`, `TAU`).
   - Polls `collector.json` over HTTP GET (`fetch("${collectorUrl}?_t=${Date.now()}", { cache: "no-store" })`) every `1500ms`, pausing automatically when `document.visibilityState === "hidden"`.
4. **Reference Prototype (`reference/`):**
   - `index.html` (68 lines), `botony.js` (1,156 lines), `style.css` (756 lines), `d3.v7.min.js`, `assembly.js` (1,003 lines — lacks the final UMD export wrapper present in root `assembly.js`).
   - Standalone dark-themed D3 v7 implementation demonstrating live polling, ring/sector rendering, D3 force-directed node simulation, zoom/pan, keyboard accessibility, and hover HUD tooltips.

---

## 2. API Endpoints & Transport Mechanism

- **Implemented Endpoints:** **None (no dynamic REST/GraphQL/WebSocket API routes exist).**
- **Implemented Data Transport:**
  - `GET <backend-http-root>/collector.json` (served statically by `python -m http.server 8000` in `launcher.py`).
  - `AssemblyEngine` polls this single JSON snapshot file every `1500ms` with a `4000ms` `AbortController` timeout.
- **Implication for Next.js Frontend (`my-app/`):** Because Next.js dev/prod server typically runs on port `3000` while `collector.json` is written on disk inside the backend folder (or served on port `8000`), a Next.js integration needs either a Next.js Route Handler (`/api/telemetry`) reading `collector.json` directly from disk (plus optional daemon health/control) OR serving/proxying the file to avoid CORS issues across ports.

---

## 3. Data Structures (`collector.json` Schema)

Audited directly from `acquired.py` (lines 1221–1245) and the live captured `collector.json` (5,653 lines, scanned `2026-11-27 18:25:52` for user `dhanu`):

### 3.1 Top-Level Object
```json
{
  "meta": {
    "version": "1.0.0",
    "timestamp": 1795784152.0166228,
    "scan_time": "2026-11-27 18:25:52",
    "refresh_interval_sec": 1.5,
    "active_user": "dhanu",
    "total_apps_tracked": 137,
    "running_apps_count": 120,
    "active_hardware_count": 1,
    "apps_with_file_reach": 0
  },
  // Note: timestamp, scan_time, refresh_interval_sec, total_apps_tracked,
  // active_hardware_count, running_apps_count, apps_with_file_reach are
  // duplicated at the root level alongside `meta`.
  "skeleton": { ... },
  "file_summary": { ... },
  "apps": [ ... ]
}
```

### 3.2 `skeleton` Object (`scan_user_sectors()`)
Captures the host filesystem structure dynamically:
- `ring1_windows`: `["Windows"]`
- `ring2_drive`: Array of discovered drive installation roots & non-system drives (e.g., `["C:\\Program Files", "C:\\Program Files (x86)", "C:\\ProgramData", "D:\\"]`).
- `ring3_users`: Array of user profile folders under `C:\Users` (e.g., `["All Users", "Default", "Default User", "dhanu", "Public", ...]`).
- `ring4_active_user`: `{ username: "dhanu", subdirectories: ["AppData", "Downloads", "Documents", "Music", "Videos"] }` (whichever standard folders exist under `%USERPROFILE%`).

### 3.3 `file_summary` Object (`FileReachTracker`)
Tracks recent creations/modifications in personal folders (`Pictures`, `Documents`, `Desktop`, `Downloads` — resolved via `HKCU\...\User Shell Folders` to support OneDrive redirection + localized Windows, plus fallback paths):
- `monitored_folders`: Array of formatted strings, e.g. `"Desktop (C:\\Users\\dhanu\\OneDrive\\Desktop)"`.
- `folder_counts`: `{ "Pictures": int, "Documents": int, "Desktop": int, "Downloads": int }`.
- `recent_events`: Up to 30 most recent file events:
  `{ timestamp: "HH:MM:SS", folder, action: "Created"|"Modified"|..., filename, filepath, app_name, process_name, pid }`.
- `app_activity`: Dictionary keyed by `app_name` -> up to 10 recent `{ folder, action, filename, time }`.

### 3.4 `apps[]` Array (137 tracked / 120 running in snapshot)
Processes sharing a resolved display name (extracted via Windows `version.dll` `FileDescription`/`ProductName` or Chromium PWA `.lnk` `--app-id=` resolution) are **grouped into a single app entry**:
```json
{
  "app_name": "Discord",
  "process_name": "Discord.exe",
  "path": "C:\\Users\\dhanu\\AppData\\Local\\Discord\\app-1.0.9270\\Discord.exe",
  "exe_path": "C:\\Users\\dhanu\\AppData\\Local\\Discord\\app-1.0.9270\\Discord.exe",
  "spatial": {
    "ring": 4,
    "zone": "User Subdirectory",
    "location_keys": ["Users", "dhanu", "AppData", "Discord"],
    "sector_path": ["Users", "dhanu", "AppData"],
    "full_address": "C:\\Users\\dhanu\\AppData\\Local\\Discord\\app-1.0.9270\\Discord.exe",
    "parent_dir": "C:\\Users\\dhanu\\AppData\\Local\\Discord\\app-1.0.9270",
    "is_pwa": false
  },
  "pids": [6660, 10836, 27840, 31904, 33040, 36264],
  "primary_pid": 6660,
  "is_running": true,
  "microphone": {
    "active": true,
    "last_start": "2026-07-26 23:13:22",
    "wasapi_session": true
  },
  "webcam": {
    "active": false,
    "last_start": "2026-07-20 23:46:30"
  },
  "file_reach": {
    "folders_touched": [],
    "recent_files": [],
    "has_access": false
  }
}
```
Note: `apps[]` also includes **stopped apps** (`is_running: false`, `pids: []`, `primary_pid: null` — 17 entries in `collector.json`) discovered from Windows `CapabilityAccessManager\ConsentStore` historical microphone/webcam entries.

---

## 4. Storage & Persistence Mechanisms

- **No database.**
- **Atomic Snapshot File:** `collector.json` (~169 KB) overwritten in place every `1.5s` while `acquired.py` runs.
- **Rolling In-Memory Queues:** `FileReachTracker.recent_events` holds max `60` events (`deque(maxlen=60)`), exposing latest `30` in `collector.json`; `app_activity` keeps max `10` events per app. File reach events reset when `acquired.py` restarts.
- **Registry History (Read-Only):** Historical `LastUsedTimeStart` / `LastUsedTimeStop` timestamps come directly from Windows `HKCU\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore`.

---

## 5. Exact Backend Capabilities Matrix

| Domain | Status | What Is Actually Implemented | What Is Missing / Unavailable |
|---|---|---|---|
| **OS Info** | Partial | Active Windows username (`getpass.getuser()`), `SystemRoot` / `SystemDrive`, mounted drive letters, user profile list, active user subdirectories. | Hostname, OS build/version string (`Windows 11 Pro 23H2`), uptime, CPU model string, total physical RAM. |
| **OS Core Processes** | Implemented | Kernel pseudo-processes (`System`, `Registry`, `MemCompression`, `Secure System`, `Idle`, `GameInput`) and `C:\Windows\*` binaries mapped to **Ring 1 (`Windows Core`)**. Note: explicitly filters out `svchost.exe`, `lsass.exe`, `csrss.exe`, `services.exe`, `wininit.exe`, `smss.exe` from live System32 scanning (lines 1069–1072), though historical `ConsentStore` entries like `svchost.exe` still appear with `is_running: false`. | Per-service breakdown of filtered Windows core services. |
| **Running Apps & Processes** | Implemented | Dynamic process enumeration via `psutil` or Win32 `CreateToolhelp32Snapshot`, grouping child PIDs under one `app_name`, extracting binary display names (`version.dll`), resolving Chromium/Edge PWA `--app-id=` shortcuts to `.lnk` paths, plus stopped historical apps from `ConsentStore`. | Process termination/restart API (only an internal helper `terminate_by_pid` exists to replace a duplicate `acquired.py` daemon), process pause/resume, command-line arguments export (other than checking `--app-id=`). |
| **Application Directories & 4-Tier Hierarchy** | Implemented | Exact 4-tier ring classifier (`assign_ring_hierarchy`):<br>• **Ring 1:** `Windows Core` (`C:\Windows\*` & pseudo-OS)<br>• **Ring 2:** `Drive Space` (`C:\Program Files`, `C:\Games`, secondary drives)<br>• **Ring 3:** `User Profile` (`C:\Users\<other>\*`)<br>• **Ring 4:** `User Subdirectory` (`C:\Users\<active_user>\<subdir>\*`, plus PWAs in `assembly.js`) | Disk footprint (`sizeMB`) of app folders/binaries is **not computed**. |
| **Resource Monitoring (CPU / RAM / Queue)** | **Unavailable** | Although `psutil` is an optional dependency, `acquired.py` only requests `["pid", "name", "exe", "ppid"]`. | Host CPU %, per-process CPU %, host RAM used/total, per-process RAM MB, disk sizeMB, ops/queue velocity, time-series CPU sparkline history. |
| **Hardware Permissions & Access** | **Implemented** | **Microphone:** Dual-engine tracking via WASAPI Core Audio (`pycaw` `eCapture` sessions -> exact `wasapi_session` + active `State == 1`) AND Windows Registry `ConsentStore\microphone` (`NonPackaged` + packaged UWP apps, computing active streaming from `start > 0 and (stop == 0 or stop < start)`).<br>**Webcam:** Registry `ConsentStore\webcam` active streaming + `last_start` timestamp.<br>**Priority Sorting:** Sorts `apps[]` by hardware active -> file reach -> WASAPI session -> prior hardware usage -> running. | GPS/Location, Display Capture/Screen Recording, System Notifications, and permission revocation controls. |
| **Personal File Reach Telemetry** | **Implemented** | Watches `Pictures`, `Documents`, `Desktop`, `Downloads` (non-recursive `recursive=False` via `watchdog` `PollingObserver` at `0.25s` or stdlib `os.scandir` at `1.0s` fallback). Correlates file `Created`/`Modified` events with PIDs using Windows Restart Manager (`rstrtmgr.dll` `RmGetList`) or foreground window (`user32.GetForegroundWindow`). | Recursive subfolder monitoring (`recursive=False`), file read tracking (only modifications/creations visible to `os.scandir`/`watchdog`), full system disk access monitoring. |
| **Network Connections & Sockets** | **Unavailable** | Listed conceptually in `REFERENCES.md` (Simplewall, Portmaster), **not implemented in `acquired.py`**. | Outbound IP addresses, ports, protocols, country codes, bytes in/out, DNS names, firewall state. |
| **Security Integrity / Risk Scores / Auth** | **Unavailable** | `REFERENCES.md` mentions `TokenIntegrityChecker` (`advapi32`), **not implemented in `acquired.py`**. | Token integrity RIDs, Authenticode signature verification, calculated 0–100 security score, risk scores, analyst login/RBAC, audit logs. |

---

## 6. Chart & Geometry Engine (`assembly.js` + `reference/botony.js`)

The backend's geometry engine computes a **4-tier concentric radar/sunburst** directly from `collector.json`:
1. **Ring Radii Formula (`computeSunburstGeometry`):**
   - Uses area-proportional ring bands (`Area_k = π(r_k² - r_{k-1}²)`) weighted by the **count of running apps** in each ring (floor `0.08` when occupied, `0.006` hairline when vacant), rather than disk `sizeMB`.
   - Ring 1 is always a solid inner disc (`r0 = 0`).
   - Rings 2–4 divide into angular sectors alphabetically by directory (`sectorKeyFor`), with angular span proportional to app count.
   - Supports **accordion focus** on hover/focus: focused sector weight multiplies by `2.2x` while sibling sectors shrink to `0.7x`, anchored around the focused sector's original mid-angle so it does not drift away from the cursor.
2. **Deterministic Node Placement (`processAppNodes`):**
   - Ring 1 nodes: Vogel sunflower spiral (`i * GOLDEN_ANGLE`).
   - Rings 2–4 nodes: area-weighted radial distance + golden-ratio (`0.618...`) angular offset inside the sector, preserving `x, y, vx, vy` across `1.5s` updates so dots do not jump during D3 force collision settlement.
   - Node encoding is privacy-centric:
     - `alarm` (`radius: 14`, `#ff0055`, pulsing): live microphone or camera active.
     - `file` (`radius: 10.5`, `#a855f7`): recent personal folder reach.
     - `dull` (`radius: 6`, ring-tinted): normal running app.
