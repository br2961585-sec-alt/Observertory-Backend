# Observatory — Integration Plan
**Stage 2 Design Document · v1.0 · Branch: dhanush-v1.2**

---

## 1. Implementation Overview

This plan defines the exact sequence for renovating the Observatory frontend. Each phase has clear entry criteria, deliverables, and exit criteria. No phase begins until its prerequisites are complete.

**Working branch:** `dhanush-v1.2` (or a feature branch from it — to be decided).
**Do not modify:** `acquired.py`, `assembly.js`, `launcher.py` (backend preserved as-is).

---

## 2. Phase Map

```
P1 Foundation ──────────────────────────────────────────────────────────► (required by all)
  │
  ├── P2 Sidebar UI ──────────────────────────────────────────────► (can run after P1)
  │
  ├── P3 Canvas Visualiser ─────────────────────────────────────► (can run after P1)
  │
  ├── P4 Inspector & Detail Page ──────────────────────────────► (can run after P1)
  │
  └── P5 Navbar & Settings ───────────────────────────────────► (can run after P1)

P2 + P3 + P4 + P5 all complete
  │
  └── P6 Landing & Page Cleanup ──────────────────────────────► (can run after P1)

All complete
  │
  └── P7 Dark Mode Polish ─────────────────────────────────────► (after P1–P6 all running)

Stable product
  │
  └── P8 Canvas Deep Integration ──────────────────────────────► (separate stage, deferred)
```

---

## 3. Phase Details

---

### P1 — Foundation
**Prerequisite:** None. This is the first phase.

**Goal:** Create the data backbone. All UI phases depend on this working correctly.

#### Tasks

**P1.1 — Create `/api/telemetry` route**
- Create: `my-app/app/api/telemetry/route.js`
- Read `collector.json` from disk using `fs.readFileSync`
- Compute `freshness` from `meta.timestamp`
- Return full JSON with freshness appended
- Handle file-not-found and parse errors → 503
- Support `OBSERVATORY_COLLECTOR_PATH` env variable override
- Test: `curl http://localhost:3000/api/telemetry` returns real data

**P1.2 — Rewrite `ObservatoryContext.jsx`**
- Replace mock data loading with `fetch('/api/telemetry')` polling
- Poll every 1500ms via `setInterval`
- State shape: `{ telemetry, daemonStatus, lastUpdated, selectedApp, visibleRings, filterQuery, polling, theme }`
- Include all actions: `setSelectedApp`, `toggleRing`, `setFilterQuery`, `togglePolling`, `toggleTheme`
- On mount: read `localStorage.getItem('observatory-theme')`; apply to `document.documentElement.dataset.theme`
- Handle offline/stale/live transitions
- Freeze last good data on offline (do not clear)

**P1.3 — Add dark mode token system to `globals.css`**
- Add all CSS custom property pairs (`--bg-primary`, `--bg-card`, `--text-primary`, etc.)
- Add `[data-theme="dark"]` block with dark values from reference/style.css palette
- Ring colour tokens for both themes
- Node state colour tokens
- Verify existing light theme unchanged by cross-checking current computed values

**P1.4 — Remove `UserContext.jsx`**
- Delete file or empty it to a no-op export
- Remove all `import UserContext` and `useUser()` calls from every component that references it

**P1.5 — Remove `mockData.js`**
- Delete or empty `my-app/data/mockData.js`
- Remove all `import ... from '@/data/mockData'` references

**Exit criteria:**
- `GET /api/telemetry` returns real data with `freshness` field
- `ObservatoryContext` distributes real telemetry to any consumer
- No component imports from `mockData.js` or `UserContext.jsx`
- Dark mode tokens in `globals.css`, switching works via `data-theme`

---

### P2 — Sidebar UI
**Prerequisite:** P1 complete.

**Goal:** Dashboard sidebar shows real data only.

#### Tasks

**P2.1 — Refactor `SystemPulse.jsx`**
- Replace all mock stats with `meta.*` fields from context
- Remove CPU, RAM, disk stats and their UI slots
- Remove fake sparklines and trend arrows
- Keep the card layout (looks good, just replace content)
- Add "Last scan" time display
- Loading state: `--` placeholder until data arrives
- Offline state: muted `--` on all values

**P2.2 — Refactor `ProcessList.jsx`**
- Replace mock `processes` data with `telemetry.apps[]` from context
- Implement filter: `filterQuery` substring match on `app_name` + `process_name`
- Implement ring filter: hide apps whose `spatial.ring` not in `visibleRings`
- Implement sort options: alphabetical, running-first, sensor-first, file-reach-first
- Each row: app name, process name, running dot, ring badge, mic/cam/file icons
- Remove CPU %, memory, risk score columns
- Clicking row → `setSelectedApp(app)`
- Empty state via `EmptyState.jsx`
- Shimmer skeleton via `LoadingState.jsx`

**P2.3 — Fix `Sidebar.jsx` footer**
- Remove fake analyst credential text
- Show `meta.active_user` and formatted `meta.timestamp`
- Show daemon status dot

**Exit criteria:**
- SystemPulse shows real 6 stats from `meta.*`
- ProcessList renders all 137 apps; filter and ring toggle work
- Clicking an app row updates InspectorPanel (even if P4 not complete — just sets context)

---

### P3 — Canvas Visualiser
**Prerequisite:** P1 complete.

**Goal:** SolarCanvas renders real ring structure with real app nodes.

#### Tasks

**P3.1 — Copy `assembly.js` to `my-app/lib/assembly.js`**
- Copy `observatory-backend/assembly.js` to `my-app/lib/assembly.js`
- Do not modify the file
- Verify exports work: `import { AssemblyEngine } from '@/lib/assembly'`

**P3.2 — Refactor `SolarCanvas.jsx`**
- Add `'use client'` directive
- Import `AssemblyEngine` with dynamic import (SSR safety):
  ```js
  const { AssemblyEngine } = await import('@/lib/assembly');
  ```
- On each telemetry update: call `computeSunburstGeometry(apps, skeleton)` + `processAppNodes(apps, geometry)`
- Draw rings proportional to running app count (not `sizeMB`)
- Draw individual app nodes with correct state colours (alarm/violet/dull)
- Implement hover → inline tooltip
- Implement click → `setSelectedApp(app)`
- Implement ring segment click → narrow `visibleRings`
- Apply `visibleRings` to hide/show rings
- Highlight `selectedApp` node
- Loading state: animated placeholder rings
- Empty/offline state: message overlaid on canvas

**P3.3 — Remove `NodeFloatCard.jsx`**
- Delete or stub out the file
- Confirm no other component imports it

**Exit criteria:**
- Canvas renders real 4-ring structure from `skeleton`
- App nodes appear in correct rings with correct state colours
- Hover shows tooltip; click sets selection; ring toggle works
- No hardcoded ring labels or fake sizing

---

### P4 — Inspector & Detail Page
**Prerequisite:** P1 complete.

**Goal:** Inspector panel and detail page show real app data only.

#### Tasks

**P4.1 — Refactor `InspectorPanel.jsx`**
- Replace mock selected-app data with `context.selectedApp`
- Render: app name, process, is_running, is_pwa, full_address breadcrumb, pids, paths
- Sensor section: mic active + last_start + wasapi_session; webcam active + last_start
- Filesystem section: folders_touched + recent_files (only if `has_access = true`)
- Empty state when `selectedApp === null`
- Remove: CPU, memory, network, security score, process control buttons, audit tab

**P4.2 — Refactor `LogStream.jsx`**
- Pull `file_summary.recent_events[]` from context
- When `selectedApp` has `file_reach.recent_files[]`, show app-specific events
- Format timestamps as `HH:MM:SS`
- Remove fake log entries
- Auto-scroll on update
- Empty state when no events

**P4.3 — Refactor `/details/[id]/page.js`**
- Look up app by `id` from `telemetry.apps[]` (match on slugified `app_name`)
- Render: header, spatial breadcrumb, sensor panel, filesystem reach, process IDs, ring context section
- Remove: CPU history chart, network panel, security section, related vulnerabilities
- Not-found state if no app matches `id`
- Link back to Dashboard

**Exit criteria:**
- Clicking any app in ProcessList or canvas → InspectorPanel shows correct real data
- `/details/[some-app-name]` renders without error; shows real data
- No mock data visible in either component

---

### P5 — Navbar & Settings
**Prerequisite:** P1 complete.

**Goal:** Navbar is clean and functional; settings controls are wired.

#### Tasks

**P5.1 — Clean `Navbar.jsx`**
- Remove: Analyst dropdown, evaluator badge, hardcoded `v3.2`, login/register links
- Add: daemon status pill (live/stale/offline), theme toggle button
- Rewire Pause/Resume → calls `context.togglePolling()`
- Nav links: Overview, Dashboard, Status, Settings

**P5.2 — Refactor `/settings/page.js`**
- Display section: theme toggle (wired to `context.toggleTheme()`), ring visibility toggles (wired to `context.toggleRing()`), node label toggle
- Polling section: refresh interval display (`meta.refresh_interval_sec`), pause/resume
- Daemon section: show `OBSERVATORY_COLLECTOR_PATH` or default path; daemon start command
- Remove: fake notification settings, fake user profile, fake API keys, fake export

**Exit criteria:**
- Navbar has no assignment/auth/fake content
- Pause/Resume actually pauses polling
- Theme toggle works from settings page
- Ring toggles filter canvas and process list

---

### P6 — Landing & Page Cleanup
**Prerequisite:** P1 complete (P2–P5 ideally complete or in progress).

**Goal:** Remove assignment content, clean up page routes.

#### Tasks

**P6.1 — Rewrite `/` (Overview page)**
- Hero: product name + one-liner + daemon start command + CTA → Dashboard
- Three feature cards: App Inventory, Sensor Access, Filesystem Reach (with real `meta.*` counters if daemon is live)
- Getting started: 2-step guide (run daemon, open Dashboard)
- Architecture note: brief collector → JSON → UI explanation
- Remove: all TechSprint/assignment text, grader checklists, competition references, "Inspired by real observability" section, evaluator demo toggle

**P6.2 — Delete `/login` and `/register` pages**
- Delete: `my-app/app/login/`
- Delete: `my-app/app/register/`
- Confirm no other page links to these routes

**P6.3 — Convert `/profile` to `/status`**
- Rename: `my-app/app/profile/` → `my-app/app/status/`
- Rewrite content: daemon status, active session, host skeleton, monitored folders, telemetry summary
- Remove: analyst persona, TPM, audit log, threat timeline

**Exit criteria:**
- `/` loads with clean product content, no assignment text
- `/login` and `/register` return 404
- `/status` renders host and daemon info from real data
- `git grep -r "TechSprint\|Prompt Battle\|Inspired by real observ\|EVALUATOR\|viva" my-app/` → 0 results

---

### P7 — Dark Mode Polish
**Prerequisite:** P1–P6 all producing working UI.

**Goal:** Dark mode works correctly across every component.

#### Tasks

**P7.1 — Audit all components for hardcoded colours**
- Search for hardcoded hex values, `rgb()`, `rgba()` in JSX and inline styles
- Replace each with the corresponding CSS token

**P7.2 — Canvas dark mode**
- SolarCanvas draw calls must use CSS variable values (read via `getComputedStyle(document.documentElement).getPropertyValue('--ring1-color')`)
- Verify ring colours, node colours, background fill all respond to theme switch

**P7.3 — Test all pages in both themes**
- Light: existing look preserved
- Dark: dark background, light text, accent unchanged, ring colours per reference palette

**P7.4 — `prefers-color-scheme` media query fallback**
- If no `localStorage` value set, read OS preference:
  ```js
  window.matchMedia('(prefers-color-scheme: dark)').matches
  ```

**Exit criteria:**
- Theme toggle on any page switches all colours instantly
- No white flash on dark-mode reload
- Canvas ring and node colours correct in both themes
- All pages pass visual check in both themes

---

### P8 — Canvas Deep Integration *(Deferred — Separate Stage)*
**Prerequisite:** P1–P7 complete and stable.

**Goal:** Full sunburst interactivity including sector drill-down, animated transitions, and accordion focus.

**Scope (to be detailed in a Stage 3 document):**
- Smooth sector expand/collapse animations on ring segment click
- Sector label rendering inside ring bands
- Zoom-to-sector behaviour
- App node density handling for rings with many apps
- Ring segment tooltip showing sector name + app count

**This phase is intentionally deferred.** The basic canvas (P3) must prove stable first.

---

## 4. Dependency Graph

```
P1 (Foundation)
  ↓ enables all
  ├── P2 (Sidebar)        → independent, can start immediately after P1
  ├── P3 (Canvas)         → independent, can start immediately after P1
  ├── P4 (Inspector)      → independent, can start immediately after P1
  ├── P5 (Navbar+Settings)→ independent, can start immediately after P1
  └── P6 (Landing+Cleanup)→ independent, can start immediately after P1

P7 (Dark mode polish)
  → after P2+P3+P4+P5+P6 all rendered and stable

P8 (Canvas deep integration)
  → after P7, as a separate stage
```

P2 through P6 can be executed in parallel by different developers, or sequentially — they do not depend on each other. Each only requires that P1 produces a working context.

---

## 5. Risk Register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| `assembly.js` UMD import fails in Next.js | Medium | High | Use dynamic import with `ssr: false`. If still fails, extract the two key functions (`computeSunburstGeometry`, `processAppNodes`) into a plain ES module by reading the source. |
| `collector.json` path wrong in production | Medium | High | Use `OBSERVATORY_COLLECTOR_PATH` env variable. Document clearly in README. |
| Windows backslash in `path.join` | Low | Medium | `path.join` handles this natively. Test with `console.log(COLLECTOR_PATH)` on startup. |
| `acquired.py` not running during testing | High | Low | App degrades gracefully to 'offline' state. Test offline state explicitly. |
| Canvas draw performance with 137 nodes | Low | Medium | Nodes are simple circles — 137 is well within canvas performance budget. Deferred animations (P8) can use `requestAnimationFrame`. |
| `assembly.js` geometry computation is slow | Low | Medium | Computation runs client-side on each poll. Profile first; if >100ms, consider `useMemo` or `useCallback` gating. |
| Tailwind class conflicts with CSS tokens | Low | Low | Use CSS variables in Tailwind config: `extend.colors: { bg: 'var(--bg-primary)' }`. |

---

## 6. File Change Summary

### Files to CREATE
```
my-app/app/api/telemetry/route.js
my-app/app/status/page.js           (converted from /profile)
my-app/lib/assembly.js              (copied from observatory-backend/assembly.js)
```

### Files to REWRITE
```
my-app/context/ObservatoryContext.jsx
my-app/app/globals.css              (add dark mode tokens)
my-app/app/page.js                  (landing page)
my-app/app/settings/page.js
my-app/app/details/[id]/page.js
my-app/components/layout/Navbar.jsx
my-app/components/layout/Sidebar.jsx
my-app/components/observatory/SolarCanvas.jsx
my-app/components/observatory/SystemPulse.jsx
my-app/components/observatory/ProcessList.jsx
my-app/components/observatory/InspectorPanel.jsx
my-app/components/observatory/LogStream.jsx
```

### Files to DELETE
```
my-app/app/login/                   (entire directory)
my-app/app/register/                (entire directory)
my-app/app/profile/                 (entire directory — replaced by /status)
my-app/context/UserContext.jsx
my-app/data/mockData.js
my-app/components/observatory/NodeFloatCard.jsx
my-app/components/observatory/TelemetryChart.jsx  (or stub if kept for P8)
```

### Files to PRESERVE UNCHANGED
```
my-app/observatory-backend/acquired.py
my-app/observatory-backend/assembly.js
my-app/observatory-backend/launcher.py
my-app/observatory-backend/collector.json
my-app/components/ui/              (all 9 UI primitives — unchanged)
my-app/lib/utils.js
my-app/app/layout.js               (minor: remove UserContext provider)
my-app/tailwind.config.js          (minor: add CSS token aliases)
my-app/package.json                (unchanged)
```

---

## 7. Environment Setup

### `.env.local` (create if not present)
```
# Optional: override default collector.json path
# OBSERVATORY_COLLECTOR_PATH=C:\path\to\collector.json
```

### Running the full stack
```bash
# Terminal 1 — Start the daemon (Windows only)
cd my-app/observatory-backend
python acquired.py 1.5

# Terminal 2 — Start the frontend
cd my-app
npm run dev
```

### Verifying the bridge
```bash
curl http://localhost:3000/api/telemetry
# Should return JSON with freshness: "live" if daemon is running
# Should return { freshness: "offline" } if daemon is stopped
```

---

## 8. Definition of Done

The renovation is complete when:

- [ ] `/api/telemetry` returns real data with freshness field
- [ ] ObservatoryContext distributes real telemetry to all components
- [ ] SystemPulse shows 6 real `meta.*` stats, no fake stats
- [ ] ProcessList lists real 137 apps; filter, sort, and ring toggle work
- [ ] SolarCanvas renders real 4 rings with real app nodes; hover tooltip works
- [ ] InspectorPanel shows real app data; no mock fields visible
- [ ] LogStream shows real `file_summary.recent_events[]`
- [ ] `/details/[id]` renders real app data, no mock fields
- [ ] `/` page contains no TechSprint/assignment content
- [ ] `/login` and `/register` return 404
- [ ] `/status` shows real host and daemon info
- [ ] Navbar has no assignment/auth/fake content; daemon pill works
- [ ] Settings controls are wired to real context actions
- [ ] Dark mode toggle works on all pages and canvas
- [ ] `git grep -r "TechSprint\|Prompt Battle\|EVALUATOR\|viva\|graded milestone\|Inspired by real observ" my-app/app my-app/components my-app/context my-app/data` → 0 results
- [ ] `acquired.py` and `assembly.js` are unmodified
- [ ] Application works with daemon running (live) and daemon stopped (offline banner)
