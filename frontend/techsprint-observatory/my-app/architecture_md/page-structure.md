# Observatory — Page & Navigation Architecture
**Stage 2 Design Document · v1.0 · Branch: dhanush-v1.2**

---

## 1. Page Inventory — Before & After

| Route | Current Purpose | Decision | New Purpose |
|---|---|---|---|
| `/` | Landing with TechSprint identity, "Inspired by real observability" | **REWRITE** | Product overview — what Observatory is, how to start |
| `/dashboard` | Main observatory interface | **REFACTOR** | Primary monitor — keep all functional sections |
| `/details/[id]` | App deep-dive panel | **REFACTOR** | App Intelligence — real data only |
| `/profile` | Fake analyst identity, TPM, audit logs | **CONVERT** | `/status` — host info and daemon status |
| `/settings` | Config panel | **CLEAN** | Settings — wired to real controls |
| `/login` | Fake authentication | **REMOVE** | — |
| `/register` | Fake registration | **REMOVE** | — |

**Removed routes:** `/login`, `/register`
**Converted route:** `/profile` → `/status`

---

## 2. Navigation Structure

### Current navbar items (to be changed)
- Observatory (home)
- Dashboard
- Analyst ← **REMOVE** (links to /login)
- Analyst dropdown ← **REMOVE**
- Pause Orbit / Resume Orbit ← **REWIRE** to actual polling pause
- v3.2 badge ← **REMOVE** (hardcoded, meaningless)
- Evaluator badge ← **REMOVE** (TechSprint artefact)

### New navbar items
```
[Observatory logo + wordmark]    Overview   Dashboard   Status   Settings
                                                              [●] Daemon indicator
                                                              [☀/☾] Theme toggle
```

| Nav Item | Route | Description |
|---|---|---|
| Overview | `/` | Product overview and getting-started |
| Dashboard | `/dashboard` | Primary monitoring interface |
| Status | `/status` | Host information and daemon health |
| Settings | `/settings` | Configuration panel |
| Daemon indicator | — | Live/stale/offline pill, colour-coded |
| Theme toggle | — | Light ↔ Dark mode switch |

**Removed from navbar:** Analyst links, evaluator badge, hardcoded version badge, non-functional Pause Orbit button (or rewired to context polling toggle).

---

## 3. Page Specifications

---

### `/` — Overview

**Purpose:** Clean product landing. Explains what Observatory does, what the daemon provides, and how to get started.

**Sections:**
1. **Hero** — Product name, one-line description: *"Real-time Windows application monitoring."* Daemon start command. CTA → Dashboard.
2. **What Observatory sees** — Three cards: App Inventory, Sensor Access, Filesystem Reach. Each backed by a real `meta` counter.
3. **Getting started** — Two steps: (1) run `python acquired.py 1.5`, (2) open Dashboard.
4. **Architecture note** — Brief explanation of the collector → JSON → UI pipeline.

**What is REMOVED:**
- "Inspired by real observability platforms" section
- "Tech Week Sprint // Graded Milestone" text
- "EVALUATOR QUICK-FILL: DEMO" section
- "viva / interactive live demo" toggle
- All TechSprint / competition references
- Features checklist designed for graders

**Data used:** `meta.running_apps_count`, `meta.active_hardware_count`, `meta.apps_with_file_reach` (shown as counters if daemon is live, hidden if offline).

---

### `/dashboard` — Primary Monitor

**Purpose:** Main real-time monitoring interface. Three-column layout: left sidebar, centre canvas, right inspector.

#### Left Sidebar
**SystemPulse widget** (top of sidebar):
- Running apps: `meta.running_apps_count`
- Active hardware: `meta.active_hardware_count` (mic + cam live count)
- File reach: `meta.apps_with_file_reach`
- Last scan: `meta.scan_time` formatted as human duration
- **REMOVED:** CPU %, RAM %, Disk usage (not provided by backend)
- **REMOVED:** Fake sparklines and trend arrows

**ProcessList** (below SystemPulse):
- Lists all apps from `apps[]`
- Each row: app name, ring badge, running indicator, mic/cam/file icons
- Filterable by: name search, ring (1–4), running/all, sensor access
- Clicking a row → sets `selectedApp` → opens InspectorPanel
- **REMOVED:** CPU sort column, memory sort column, risk score column

#### Centre Canvas
**SolarCanvas** — 4-ring sunburst visualiser:
- Ring 1 (innermost solid disc): Windows Core apps
- Ring 2 (first annular band): Drive-level apps, segmented by drive
- Ring 3 (second annular band): User-level apps
- Ring 4 (outermost band): Active user apps, segmented by subdirectory
- Individual app nodes overlaid as coloured dots:
  - 🔴 **Alarm** — mic or webcam currently active (`microphone.active = true` or `webcam.active = true`)
  - 🟣 **Violet** — file reach present (`file_reach.has_access = true`)
  - ⚫ **Dull** — running but no sensor/file access
- Hovering a node → shows inline tooltip (app name, ring, state)
- Clicking a node → sets `selectedApp`, opens InspectorPanel
- Ring segment click → filters ProcessList to that ring/sector
- **REMOVED:** NodeFloatCard floating card (replaced by inline tooltip)
- **REMOVED:** Synthetic/hardcoded ring data

**Navbar controls (canvas area):**
- Pause/Resume polling toggle (actually pauses `setInterval` in ObservatoryContext)
- Ring visibility toggles (1–4)
- Filter query input

#### Right Inspector Panel
**InspectorPanel** — shows detail for `selectedApp`:
- App name, process name, `is_running` badge
- Ring & sector path: `spatial.full_address`
- PIDs: `pids[]`
- Microphone: `microphone.active`, `microphone.last_start`, `microphone.wasapi_session`
- Webcam: `webcam.active`, `webcam.last_start`
- File reach folders: `file_reach.folders_touched[]`
- Recent files: `file_reach.recent_files[]`
- PWA indicator: `spatial.is_pwa`
- **REMOVED:** CPU, memory, network fields
- **REMOVED:** "Security risk score" section
- **REMOVED:** Process control buttons (kill/restart — no IPC endpoint)
- **REMOVED:** Authenticode/signature verification section

**LogStream** (bottom of inspector or separate tab):
- Shows `file_summary.recent_events[]` (up to 30 events)
- Each event: timestamp, folder, app name
- Auto-scrolls on new data
- **REMOVED:** Fake log entries from mockData.js

---

### `/details/[id]` — App Intelligence

**Purpose:** Deep-dive into a single application. `[id]` = `app.app_name` (slugified) or `app.primary_pid`.

**Sections:**
1. **App Header** — name, process name, running/stopped badge, ring badge, PWA indicator
2. **Spatial Address** — full ring path visualised as breadcrumb: `Ring1 › Drive C › Users › dhanu › AppData`
3. **Sensor Access Panel** — microphone and webcam with live/historical indicators
4. **Filesystem Reach** — folders touched, recent files accessed
5. **Process Identifiers** — PID list, exe path, install path
6. **Ring Context** — which other apps share the same ring/sector

**REMOVED sections:**
- CPU / memory history charts (data unavailable)
- Network connections panel (data unavailable)
- Security posture section (data unavailable)
- "Related vulnerabilities" (invented)
- Logs tab with synthetic data

**Navigation:** Back to Dashboard button. Breadcrumb: Overview › Dashboard › [App Name]

---

### `/status` — Host & Daemon Status
*(Converted from `/profile`)*

**Purpose:** Shows the host system identity and daemon operational status. No fake analyst persona.

**Sections:**
1. **Daemon Status** — Running / Stale / Offline indicator, last write timestamp, collector.json path, refresh interval
2. **Active Session** — `meta.active_user`, `skeleton.ring4_active_user.username`, `skeleton.ring4_active_user.subdirectories[]`
3. **Host Skeleton** — `skeleton.ring1_windows`, `skeleton.ring2_drive[]`, `skeleton.ring3_users[]`
4. **Monitored Folders** — `file_summary.monitored_folders[]`, folder file counts
5. **Telemetry Summary** — `meta.total_apps_tracked`, `meta.running_apps_count`, ring distribution counts

**REMOVED:**
- Analyst persona (name, avatar, fake credentials)
- TPM and hardware security section
- Audit log section (not provided by backend)
- Threat timeline (invented)

---

### `/settings` — Configuration

**Purpose:** Actual working controls for Observatory behaviour.

**Sections:**
1. **Display** — theme toggle (light/dark), ring visibility toggles (1–4), node label toggle
2. **Polling** — refresh interval display (`meta.refresh_interval_sec`), pause/resume toggle
3. **Daemon** — Collector path configuration (read from env or manual override), daemon start command reminder
4. **Filters** — Default filter state (ring filter, sensor filter)

**REMOVED:**
- Fake notification preferences
- Fake user profile settings
- API key configuration (no external API)
- Fake data export (no stored history)

---

## 4. Sidebar Navigation Design

The left sidebar of the application shell (`AppShell.jsx`) provides page navigation.

```
┌─────────────────────────┐
│  ◉ Observatory          │  ← Product wordmark
├─────────────────────────┤
│  ⊞  Overview      /     │
│  ◎  Dashboard   /dash.. │  ← active
│  ◈  Status      /status │
│  ⚙  Settings   /sett.. │
├─────────────────────────┤
│  DAEMON                 │
│  ● Live  12:34:56       │  ← daemon status widget
│  Scan: 0.42 s           │
│  dhanu @ Windows Core   │
└─────────────────────────┘
```

---

## 5. AppShell Layout

```
┌─────────────────── Navbar (top) ──────────────────────────────────┐
│  [◉ Observatory]   Overview  Dashboard  Status  Settings   [●][☾] │
└───────────────────────────────────────────────────────────────────┘
┌──── Sidebar ────┬──────────────────────────────────────────────────┐
│  Nav links      │                                                  │
│  Daemon status  │          Page content area                       │
│                 │                                                  │
└─────────────────┴──────────────────────────────────────────────────┘
```

Dashboard overrides this with its own 3-column layout (sidebar / canvas / inspector).

---

## 6. Daemon Offline State

When `freshness === 'offline'`:
- Full-page overlay banner: *"Observatory daemon is offline. Run `python acquired.py 1.5` to resume monitoring."*
- Last known data remains frozen and dimmed.
- Daemon indicator in navbar shows red pill.
- No data-dependent UI errors — empty states render gracefully.
