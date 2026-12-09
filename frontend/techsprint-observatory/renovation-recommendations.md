# Renovation Recommendations — Observatory

**Goal:** Transform Observatory from an assignment-heavy mock prototype into a **clean, minimal, professional Windows endpoint & privacy monitoring product** built strictly around the real capabilities of `acquired.py`, `collector.json`, and `assembly.js`, while preserving the Nothing OS / Neo-Brutalist visual direction.

---

## 1. Structural & Repo Housekeeping Decisions

1. **Confirm Backend Folder Path:** Rename or alias `my-app/observatory-backend-backup/` -> `my-app/observatory-backend/` (or update launcher scripts/API route paths cleanly) in the implementation phase so the structure matches team expectations.
2. **Backend-to-Next.js Telemetry Bridge:**
   - Add a lightweight Next.js API Route (`GET /api/telemetry`) reading `collector.json` directly from the backend folder on disk (with `Cache-Control: no-store`).
   - Return structured status (`live`, `stale` if `Date.now()/1000 - data.timestamp > 5`, or `offline` with empty/last-known state if `collector.json` is unavailable), eliminating the need to run a second static Python HTTP server when using the Next.js UI.
   - *(Optional minor enhancement to `acquired.py` only if explicitly desired later)*: Expose host OS/CPU/RAM via `psutil` or keep `acquired.py` untouched and drive the UI 100% from its current schema. **Recommendation: first build around existing `collector.json` without inventing unimplemented metrics.**

---

## 2. Content & Page Streamlining

### 2.1 Remove TechSprint / Assignment / Mock Theatre
- **Landing Page (`/`):**
  - Remove `"Tech Week Sprint // Graded Milestone"` pill and footer text.
  - Remove the `"Inspired by Real Observability Platforms"` 5-card Product Hunt / Antler section.
  - Replace fake stats (`8 ACTIVE PROCESSES`, `88/100 SECURITY SCORE`) and placeholder tags (`..../YOUTUBE`, `...../DOWNLOADS`) with clear, concise product copy explaining the **4-Tier Directory Architecture**, **Hardware Privacy Sensors (Mic/Cam)**, and **Personal Folder Reach Tracking**, plus a single primary CTA (`Open Observatory`).
- **Auth & Profile Pages (`/login`, `/register`, `/profile`):**
  - **Recommended:** Remove `/login` and `/register` gating and `EVALUATOR QUICK-FILL: DEMO` entirely, making `/` or `/dashboard` immediately accessible as a local desktop observability console.
  - **Alternative (if keeping `/profile`):** Replace `/profile` with a clean **Host & Collector Status** view (showing real `meta.active_user`, `skeleton.ring2_drive` partitions, `file_summary.monitored_folders`, and daemon scan diagnostics) instead of fake `Alex Mercer`, `Hardware TPM v2.0`, and fabricated `auditEvents`.
- **Clean Up Unused Assignment Docs:** Archive or move `PRODUCT-ASSUMPTIONS.md`, `WIREFRAME.md`, and `.md files/` once the renovation plan supersedes them.

### 2.2 Consolidate Dashboard & Detail Pages
- **`/dashboard` (Primary Product Screen):**
  - **Left Sidebar (`Sidebar.jsx`):**
    - Replace `SystemPulse` fake CPU/RAM/Ops bars with real **Telemetry Overview** counters: **Running Apps** (`running_apps_count` / `total_apps_tracked`), **Active Hardware Alerts** (`active_hardware_count` — Mic/Cam live), **File Reach Events** (`apps_with_file_reach`), and **Scan Freshness** (`meta.scan_time` + `1.5s` interval).
    - Update `ProcessList.jsx` to show real grouped apps with filter pills (`All`, `Hardware Active`, `File Reach`, `Running`, `Stopped History`), primary PID + process count (`+N`), Ring badge (`R1–R4`), and active Mic / Cam / File Reach badges. Remove fake CPU%, RAM MB, and `RISK` indicators.
    - Replace hardcoded `PID: 4891` in sidebar footer with collector status (`LIVE` / `STALE` / `OFFLINE` + `active_user`).
  - **Center Visualizer (`SolarCanvas.jsx`):**
    - Refactor `SolarCanvas.jsx` to consume `AssemblyEngine` (`my-app/observatory-backend-backup/assembly.js`) inside React while keeping the **light `#ffffff` / `#f4f4f6` + `#111111` border + `#ff4d00` accent Nothing OS aesthetic**!
    - Render all **4 concentric rings** (`Windows Core`, `Drive Space`, `User Profiles`, `User Subdirectories`), dynamic directory sector wedges, sector focus on hover/click, and **individual app nodes** inside sectors (with `#ff4d00` / red pulse for live Mic/Cam, amber/violet ring for File Reach, clean monochrome `#111111`/`#64748b` for normal apps).
    - Remove the cosmetic `"TAP TO GLOW"` gimmick and hardcoded `..../youtube` / `...../apps/downloads` banners.
  - **Floating Overlay & Inspector (`NodeFloatCard.jsx` + `InspectorPanel.jsx`):**
    - **Eliminate overlap:** Use a lightweight hover tooltip when hovering a dot/sector on the canvas (showing App Name, Process Name, Ring/Sector, Primary PID, and active Hardware/File status), and reserve `InspectorPanel` for click selection. Remove `NodeFloatCard.jsx` as a permanently overlapping duplicate card.
    - **Refactor `InspectorPanel.jsx`:**
      - Remove fake `Pause`, `Restart`, `Terminate`, and `"Toggle Risk Level"` demo buttons (unless real `terminate_by_pid` IPC is deliberately implemented and gated later).
      - Remove fabricated `TelemetryChart` sine wave, fake `Active Sockets`, fake `Memory Peak`, fake `Thread Lock`, and fake `payload`.
      - Display real backend telemetry: `app_name`, `process_name`, `is_running` status, `pids[]` chips, clickable `path` & `spatial.location_keys`, **Microphone Status & Last Active Timestamp** (`WASAPI` vs `ConsentStore`), **Webcam Status & Last Active Timestamp**, **File Reach Folders Touched**, and a `LogStream` populated from `file_reach.recent_files[]` (or global `file_summary.recent_events[]`).
      - Add a clean link: `Inspect Full Profile -> /details/[app_name]`.
- **`/details/[id]`:**
  - Look up app cleanly by slug/name (showing `EmptyState` if not found instead of silently showing `apps[0]`).
  - Display real metadata: All associated PIDs table/grid, Binary & Spatial Path breakdown, Microphone & Webcam ConsentStore timeline, and a `Table` of `file_reach.recent_files` (Timestamp, Folder, Action, Filename).
- **`/settings`:**
  - Wire **Ring Visibility Toggles (Rings 1–4)** directly into `ObservatoryContext` filtering for both `SolarCanvas` and `ProcessList`.
  - Wire **Polling Toggle (`Live` / `Paused`)** and **Frontend Poll Interval (`1500ms`, `3000ms`, `5000ms`)** cleanly to the `ObservatoryContext` fetch loop.
  - Display actual **Monitored Personal Folders** (`file_summary.monitored_folders`) and **Discovered Host Skeleton** (`skeleton.ring2_drive`, `ring3_users`, `ring4_active_user`) instead of fake i7-13700K/16GB RAM specs.

---

## 3. Recommended Target Architecture After Renovation

```
acquired.py (Windows telemetry daemon, 1.5s loop)
   └── writes collector.json
          │
          ▼
Next.js API Route: GET /api/telemetry
   └── reads collector.json + computes freshness (live | stale | offline)
          │
          ▼
ObservatoryContext.jsx (polls every 1.5s when tab active, manages filters & selection)
   ├── Sidebar: Telemetry Summary + Filterable ProcessList
   ├── SolarCanvas: AssemblyEngine 4-Ring Sunburst + App Nodes (Nothing OS Light HUD)
   ├── InspectorPanel: Real PIDs, Mic/Cam Sessions, ConsentStore Timestamps, File Reach Events
   ├── /details/[id]: Full App & File Reach Table
   └── /settings: Working Ring Filters, Poll Controls, Monitored Directories
```

---

## 4. Phased Implementation Plan (For Next Stage After Approval)

1. **Phase 1 — Telemetry Bridge & Context Rebuild:** Add `GET /api/telemetry`, rewrite `ObservatoryContext.jsx` to consume `collector.json` schema (`apps`, `skeleton`, `file_summary`, `meta`), and retire `mockData.js` / `UserContext.jsx` auth theatre.
2. **Phase 2 — Core Visualizer Upgrade:** Upgrade `SolarCanvas.jsx` to consume `AssemblyEngine` 4-ring geometry + interactive app nodes inside the Nothing OS visual style; replace overlapping `NodeFloatCard` with clean hover HUD.
3. **Phase 3 — Sidebar, Inspector & Detail Views:** Rewire `SystemPulse`, `ProcessList`, `InspectorPanel`, `LogStream`, and `/details/[id]` exclusively to real hardware, PID, spatial, and file-reach data; remove fake CPU/RAM/socket/control UI.
4. **Phase 4 — Settings, Landing & Cleanup:** Connect `/settings` ring filters & polling interval, simplify `/`, remove dead pages/TechSprint copy, and run full `eslint` + `next build` verification.
