# Feature Classification — Observatory Renovation

Classification of every capability across the current frontend (`my-app/`) and backend (`my-app/observatory-backend-backup/`), strictly grounded in what the backend actually implements vs. what is mock/assignment bloat.

---

## Category A — Essential Features
*Directly supported by `acquired.py` / `collector.json` / `assembly.js` and core to a clean, minimal system & privacy monitoring product.*

| Feature | Frontend Location | Backend Support | Notes for Renovation |
|---|---|---|---|
| **4-Tier Spatial Directory Classification** | `SolarCanvas.jsx`, `app/page.js`, `settings/page.js` | `acquired.py` (`assign_ring_hierarchy`, `scan_user_sectors`), `assembly.js` | Needs alignment from 3 custom rings to the backend's 4 real rings (`1: Windows Core`, `2: Drive Space`, `3: User Profiles`, `4: User Subdirectories`). |
| **Interactive Concentric Sunburst / Radar Visualizer** | `SolarCanvas.jsx` | `assembly.js` (`computeSunburstGeometry`, `processAppNodes`), `reference/botony.js` | Core product centerpiece. Should ingest `apps[]` and `skeleton` dynamically (using real app counts, dynamic directory sectors, and interactive app nodes) while retaining the Neo-Brutalist crisp light theme. |
| **Running vs. Tracked Application Inventory** | `ProcessList.jsx` | `collector.json` (`apps[]`, `pids[]`, `primary_pid`, `is_running`, `path`, `exe_path`, `is_pwa`) | Real grouping of multi-PID apps (e.g. Chrome with 11 PIDs, Discord with 6 PIDs) + historical `ConsentStore` entries. |
| **Live Microphone & Webcam Access Detection** | Partial badge mentions in `mockData.js` (`permissions`) | `acquired.py` (`HardwareAccessChecker`: WASAPI `eCapture` + `ConsentStore\microphone` & `webcam`) | **Underutilized crown jewel of the backend.** Must be elevated to first-class UI alerts, filters, badges, and radar highlighting (`active`, `wasapi_session`, `last_start`). |
| **Personal Folder Reach Tracking** | Minimal mention in `SolarCanvas.jsx` (`ring3Raw`) | `acquired.py` (`FileReachTracker`: `Pictures`, `Documents`, `Desktop`, `Downloads` events + `rstrtmgr.dll` PID correlation) | Directly supported (`file_summary.recent_events`, `folder_counts`, per-app `file_reach`). Ideal replacement for fake `LogStream` entries. |
| **Live Daemon Connection & Scan Status** | `Navbar.jsx`, `SystemPulse.jsx`, `Sidebar.jsx` | `collector.json` (`meta.scan_time`, `meta.timestamp`, `refresh_interval_sec`, `total_apps_tracked`, `running_apps_count`, `active_hardware_count`, `apps_with_file_reach`) | Replace fake `"LIVE 100ms"` / `"PID: 4891"` with real collector freshness (`live` / `stale` / `offline`, `scan_time`, active user). |
| **Application Search & Inspection Drawer** | `ProcessList.jsx`, `InspectorPanel.jsx` | `apps[]` (`app_name`, `process_name`, `path`, `pids`, `spatial`, `microphone`, `webcam`, `file_reach`) | Keep search filtering and the right-side `InspectorPanel`, populated with real app metadata, PID list, hardware history timestamps, and touched files. |
| **Process Deep-Dive Page (`/details/[id]`)** | `app/details/[id]/page.js` | Single app entry in `apps[]` + `file_summary.recent_events` | Keep `/details/[id]` focused on real process attributes: all child PIDs, full launch path, spatial location keys, mic/cam session timeline, and file reach history. |

---

## Category B — Useful Features
*Valuable UX/UI foundations that should remain, simplified and rewired to real product behavior.*

| Feature | Current State | How to Simplify / Adapt |
|---|---|---|
| **Nothing OS / Neo-Brutalist Visual Design System** | `globals.css`, 9 `components/ui/` primitives (`Button`, `Card`, `Badge`, `Input`, `Dropdown`, `Modal`, `Table`, `LoadingState`, `EmptyState`) | Retain palette (`#f4f4f6`, `#111111`, `#ff4d00`), dot-grid, `Plus Jakarta Sans` + `JetBrains Mono`, and UI primitives. Fix unused `LoadingState` and `Modal` by using `LoadingState` during initial `collector.json` fetch. |
| **Summary Overview / Landing Page (`/`)** | `app/page.js` (296 lines) | Strip assignment copy and fake stats; condense into a minimal product entry screen showing live/summary host telemetry overview, what the 4 rings monitor, and a direct CTA to `/dashboard`. |
| **Overview Counters / Pulse Widget (`SystemPulse.jsx`)** | `SystemPulse.jsx` (shows fake CPU/RAM/Ops bars) | Keep the sidebar summary card visual container, but replace fake CPU/RAM jitter with **real collector summary metrics**: Running Apps, Tracked Apps, Active Mic/Cam Count, File Reach Events, and Active User. |
| **Recent Activity Log Console (`LogStream.jsx`)** | `LogStream.jsx` (fake stdout strings) | Keep the terminal stream UI component, and bind it to real `file_summary.recent_events` (or per-app `file_reach.recent_files` and hardware state changes). |
| **Layer / Ring Visibility & View Settings (`/settings`)** | `app/settings/page.js` (`visibleLayers`, `isSimulating`, `viewMode`) | Keep `/settings` minimal and functional: wire `visibleLayers` (Rings 1–4) so `SolarCanvas` & `ProcessList` actually filter by ring, wire polling toggle (`Pause Polling` / `Resume Polling`) + actual configurable polling interval, and remove non-existent host specs unless backend adds them. |
| **Sunburst Accordion Focus / Ring Expansion** | `SolarCanvas.jsx` (`viewMode` focused/expanded, `expandedRing`) | Replace hardcoded `INITIAL FOCUS (..../youtube)` / `EXPANDED DISK` buttons with clean ring focus or hardware-active-only highlight mode matching `assembly.js` sector focus. |
| **Data Tables (`Table.jsx`)** | Used in `/details/[id]` and `/profile` | Reuse `Table.jsx` on `/details/[id]` (for `file_reach.recent_files` and `pids[]`) and optionally a File Activity view, rather than fake network sockets/audit trails. |

---

## Category C — Unnecessary Features
*Complicated, repetitive, assignment-specific, or low-value UI elements that bloat the product.*

| Feature | Location | Reason for Classification |
|---|---|---|
| **TechSprint Assignment Branding & Badges** | `app/page.js` (`Tech Week Sprint // Graded Milestone`, `Tech Week Sprint Milestone`), `.md` assignment artifacts | Exists strictly for academic submission/evaluation; unprofessional in a real monitoring product. |
| **"Inspired by Real Observability Platforms" Showcase** | `app/page.js:59-85, 232-270` (5 cards: Middleware, OpenObserve, Dash0 & OTelBin, Proxyman, BugBase + Antler/Product Hunt copy) | Explicit `Assignment Mandate` marketing filler unrelated to running host telemetry. |
| **Hardcoded Demo Path Tags (`..../youtube`, `...../apps/downloads`)** | `SolarCanvas.jsx`, `app/page.js`, `app/settings/page.js`, `mockData.js` | Residual artifacts from an early wireframe example; confusing on any real machine. |
| **Evaluator Quick-Fill & Simulated Auth Pages (`/login`, `/register`)** | `app/login/page.js` (`EVALUATOR QUICK-FILL: DEMO`), `app/register/page.js`, `UserContext.jsx` | Local single-user host monitor has no multi-user backend auth; login/register gates are pure simulation. Should be removed or replaced with zero-friction direct entry into `/dashboard` (unless a real auth backend is planned). |
| **Duplicate `NodeFloatCard.jsx` Overlay** | `components/observatory/NodeFloatCard.jsx` | Clicking any node sets `selectedNode` and opens `InspectorPanel` simultaneously, causing `NodeFloatCard` to overlap redundantly with the inspector drawer. Hover tooltip (as in `reference/botony.js`) + click-to-open `InspectorPanel` is cleaner. |
| **Viva / Live Demo `"Toggle Risk Level"` Mutator** | `InspectorPanel.jsx:147-153`, `ObservatoryContext.jsx:44-55` | Explicitly commented `"for viva / interactive live demo"`; manually flipping fake risk labels undermines real telemetry integrity. |
| **Static Kernel Core Glow Toggle (`handleCoreClick`)** | `SolarCanvas.jsx:266-283` (`● TAP TO GLOW` -> synthetic PID 4 `sizeMB: 24800`) | Pure cosmetic gimmick; clicking Ring 1 core should inspect real Ring 1 Windows Core processes. |

---

## Category D — Unsupported Features
*Frontend features displaying fabricated/dummy data with NO backend implementation in `my-app/observatory-backend-backup/`.*

| Frontend Feature | Frontend Location | Fabricated Data Shown | Backend Gap |
|---|---|---|---|
| **CPU Load % (Host & Per-Process)** | `SystemPulse.jsx`, `ProcessList.jsx`, `InspectorPanel.jsx`, `/details/[id]` | Random `14–88%` CPU jitter; hardcoded `cpu: 11.2%` etc. | `acquired.py` never calls `psutil.cpu_percent()`. *(Technically feasible later via `psutil`, currently unimplemented.)* |
| **RAM Footprint (GB / MB) & Memory Peak** | `SystemPulse.jsx`, `ProcessList.jsx`, `InspectorPanel.jsx`, `/details/[id]`, `/settings` | Static `8.4 / 16.0 GB`, `940 MB`, `ram * 1.2` peak. | `acquired.py` does not read `psutil.virtual_memory()` or `memory_info()`. |
| **Disk Footprint (`sizeMB`) Proportional Scaling** | `SolarCanvas.jsx` (all sector angles), `/details/[id]` | Hardcoded `1240 MB`, `980 MB`, `24800 MB`. | Backend sizes rings/sectors by **running app count**, never directory/binary disk sizes. |
| **Ops Velocity (`ops/sec`)** | `SystemPulse.jsx` | Random `120–290 ops/sec` jitter. | No syscall/ops queue metric exists in backend. |
| **Real-Time Telemetry Sparkline (`TelemetryChart.jsx`)** | `InspectorPanel.jsx`, `/details/[id]` | 16-point `Math.sin`/`Math.cos` curve labeled `Sampling: 100ms`. | Backend outputs point-in-time `collector.json` snapshots; no per-process time-series load history exists (only timestamps of `file_summary.recent_events`). |
| **Outbound Network Sockets & IP Sinks** | `/details/[id]` (`Bound Network Sockets & Sinks` table), `InspectorPanel.jsx` (`Active Sockets`), `mockData.js` (`connections[]`) | Hardcoded Google CDN, Cloudflare, `194.26.29.112:8443 NL`, `dataIn`/`dataOut`. | Only referenced in `REFERENCES.md` (Simplewall/Portmaster); zero network/socket code in `acquired.py`. |
| **Process Control Actions (Pause, Restart, Terminate PID)** | `InspectorPanel.jsx`, `/details/[id]`, `ObservatoryContext.jsx` | Simulated state toggles + fake `SIGTERM` log line. | No HTTP POST/control API exists in backend (`terminate_by_pid` in `acquired.py` is private to daemon startup). |
| **Authenticode Signature Verification & Risk / Security Score (`88/100`)** | `app/page.js`, `/details/[id]`, `/settings`, `mockData.js` | Hardcoded `88/100`, `"Valid Authenticode"`, `"Unsigned binary reflection invocation"`. | No signature verification, token integrity RID inspection, or numeric risk scoring exists in `acquired.py`. |
| **Command-Line Arguments & JSON Payload Viewer** | `InspectorPanel.jsx:195-205`, `mockData.js` (`payload`) | Hardcoded JSON (`executionPolicy: Bypass`, `extensions: 14`). | `acquired.py` only inspects `cmdline` internally for `--app-id=` PWA matching and discards it. |
| **GPS / Location & Display Capture Permissions** | `mockData.js` (`permissions[]`) | `perm-location`, `perm-screen`, `perm-notifications`. | Backend tracks `microphone`, `webcam`, and `file_reach` only. |
| **Analyst Profile, Hardware TPM Token, Workstation Metadata & Audit Trail** | `/profile`, `UserContext.jsx`, `/settings` (`Hardware Target` card) | `Alex Mercer`, `Hardware TPM: ACTIVE v2.0`, `DESKTOP-SEC01`, `i7-13700K`, `4d 12h 18m`, 3 static `auditEvents`. | No auth backend, no TPM/hardware spec collector, no session audit DB. |
| **Process Console Output Logs (`stdout`/stderr)** | `LogStream.jsx`, `mockData.js` (`logs[]`) | Fabricated `TLS Handshake`, `VP9 1080p60` lines. | Backend has **file reach events** (`file_summary.recent_events`), not process stdout/stderr logs. |
