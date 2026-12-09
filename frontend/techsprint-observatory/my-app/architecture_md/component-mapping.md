# Observatory — Component to Backend Data Mapping
**Stage 2 Design Document · v1.0 · Branch: dhanush-v1.2**

---

## 1. Overview

Every retained component is mapped below to:
- The exact `collector.json` field(s) it consumes
- The transformation required before rendering
- Its loading and error state behaviour
- Whether it polls or receives data via context

All components receive data through `ObservatoryContext` — no component makes its own `fetch()` call.

---

## 2. Layout Components

### `Navbar.jsx`

| Data Field | Usage | Transformation |
|---|---|---|
| `meta.active_user` | Display logged-in user | Capitalise first letter |
| `meta.scan_time` | Scan duration badge | Format as `{x.xx}s` |
| `freshness` | Daemon status pill | `'live'` → green, `'stale'` → yellow, `'offline'` → red |
| `context.theme` | Theme toggle icon | `'light'` → show moon icon, `'dark'` → show sun icon |
| `context.polling` | Pause/resume button | `true` → show "Pause", `false` → show "Resume" |

**Fields removed from current implementation:**
- Hardcoded `v3.2` version badge
- Evaluator/demo badge
- Analyst dropdown menu
- Login/register links

**New elements added:**
- Daemon status pill (live/stale/offline)
- Theme toggle button

**Loading state:** Navbar renders immediately — daemon indicator shows `'offline'` until first successful fetch.

---

### `Sidebar.jsx`

| Data Field | Usage | Transformation |
|---|---|---|
| `context.daemonStatus` | Daemon status indicator widget | Colour-coded pill |
| `meta.active_user` | User display in footer | Raw string |
| `meta.timestamp` | Last update time in footer | Format as local time string |

**Fields removed:** Fake user avatar, analyst credential text, hardcoded system labels.

**Loading state:** Skeleton shimmer on the user/time footer.

---

### `AppShell.jsx`

No direct data consumption. Structural wrapper only. Applies `data-theme` from context.

---

## 3. Dashboard Sidebar Components

### `SystemPulse.jsx`

| Data Field | Stat Label | Transformation |
|---|---|---|
| `meta.running_apps_count` | Running Apps | Display as integer |
| `meta.active_hardware_count` | Active Sensors | Display as integer (mic + cam live count) |
| `meta.apps_with_file_reach` | File Reach | Display as integer |
| `meta.total_apps_tracked` | Total Tracked | Display as integer |
| `meta.scan_time` | Last Scan | Format as `{x.xx}s` |
| `meta.refresh_interval_sec` | Refresh | Format as `{x}s` |

**Fields removed from current implementation:**
- CPU % (not provided by backend)
- RAM GB/MB (not provided by backend)
- Disk usage (not provided by backend)
- Fake sparkline trend arrows
- Fake trend percentages

**Loading state:** Each stat card shows `--` placeholder until data arrives.
**Error state:** If `freshness === 'offline'`, all stats show `--` with muted text.
**Polling:** Receives updates via `ObservatoryContext` — no internal polling.

---

### `ProcessList.jsx`

| Data Field | Usage | Transformation |
|---|---|---|
| `apps[]` | Full app list | Filter + sort client-side |
| `apps[i].app_name` | Display name | Truncate to 24 chars with ellipsis |
| `apps[i].process_name` | Secondary label | Truncate to 20 chars |
| `apps[i].is_running` | Running indicator | Green dot if `true`, grey dot if `false` |
| `apps[i].spatial.ring` | Ring badge | `ring1`→`R1`, `ring2`→`R2`, etc. with ring colour |
| `apps[i].microphone.active` | Mic icon | Show mic icon in alarm colour if `true` |
| `apps[i].webcam.active` | Cam icon | Show cam icon in alarm colour if `true` |
| `apps[i].file_reach.has_access` | File icon | Show folder icon in violet colour if `true` |
| `context.filterQuery` | Search filter | Case-insensitive substring match on `app_name` + `process_name` |
| `context.visibleRings` | Ring filter | Show only apps whose `spatial.ring` is in `visibleRings` |

**Sort options available:**
- Alphabetical (default)
- Running first
- Sensor access first
- File reach first
- Ring (1→4)

**Fields removed:**
- CPU % column (data unavailable)
- Memory MB column (data unavailable)
- Risk score column (invented)
- Threat level badge (invented)

**Loading state:** Shimmer skeleton rows (8 rows).
**Error state:** Empty state: *"No apps match current filters"* or *"Daemon offline"*.
**Row click:** Sets `context.selectedApp` → InspectorPanel opens.
**Polling:** Via context — list re-renders on each telemetry update.

---

## 4. Canvas Component

### `SolarCanvas.jsx`

| Data Field | Usage | Transformation |
|---|---|---|
| `apps[]` | App nodes | Passed to `AssemblyEngine.processAppNodes()` |
| `skeleton` | Ring structure | Passed to `AssemblyEngine.computeSunburstGeometry()` |
| `skeleton.ring1_windows` | Ring 1 label | Used as Ring 1 centre label |
| `skeleton.ring2_drive[]` | Ring 2 segments | Drive letters = sector dividers |
| `skeleton.ring3_users[]` | Ring 3 segments | User directories = sector dividers |
| `skeleton.ring4_active_user.subdirectories[]` | Ring 4 segments | Active user subdirs = sector dividers |
| `apps[i].spatial.ring` | Ring placement | Maps app to its ring |
| `apps[i].spatial.sector_path[]` | Sector placement | Maps app to ring sector |
| `apps[i].microphone.active` | Node state | Alarm (red) state |
| `apps[i].webcam.active` | Node state | Alarm (red) state (OR with microphone) |
| `apps[i].file_reach.has_access` | Node state | Violet state (if not alarm) |
| `apps[i].is_running` | Node visibility | Dull state if not running, hidden if `visibleRings` excludes ring |
| `context.visibleRings` | Ring filter | Hides entire rings if not in set |
| `context.selectedApp` | Node highlight | Highlights the selected app node |

**Geometry computation:**
```
AssemblyEngine.computeSunburstGeometry(apps, skeleton)
  → { rings: [{ id, label, innerR, outerR, sectors: [{ key, startAngle, endAngle, appCount }] }] }

AssemblyEngine.processAppNodes(apps, geometry)
  → [{ app, x, y, ring, state: 'alarm'|'violet'|'dull', sector }]
```

Ring sizing: proportional to running app count in each ring (not disk size).

**Interaction:**
- Hover node → inline tooltip (app name, ring, state description)
- Click node → `setSelectedApp(app)`
- Click ring sector → filter ProcessList to that ring+sector
- Scroll/pinch → zoom in/out on canvas

**Fields removed:**
- Hardcoded ring labels (youtube, downloads, etc.)
- Synthetic `sizeMB`-based sizing
- NodeFloatCard (replaced by inline tooltip)
- Fake gradient rings not tied to real data

**Loading state:** Animated placeholder rings (3 concentric circles, pulsing).
**Error state:** "No data" message overlaid on canvas if `apps` is empty.
**Client only:** `'use client'` directive required. `assembly.js` imported dynamically.

---

### Tooltip (replaces `NodeFloatCard.jsx`)

`NodeFloatCard.jsx` is **removed**. Replaced by an inline canvas tooltip:

| Field | Source |
|---|---|
| App name | `app.app_name` |
| Process | `app.process_name` |
| Ring | `app.spatial.ring` |
| State label | Derived: "Alarm — Microphone active", "File access", "Running" |

Tooltip renders as a small positioned `<div>` over the canvas on hover — no floating card component.

---

## 5. Inspector Component

### `InspectorPanel.jsx`

| Data Field | Section | Transformation |
|---|---|---|
| `selectedApp.app_name` | Header | Display as title |
| `selectedApp.process_name` | Header | Display as subtitle |
| `selectedApp.is_running` | Header | Green/grey badge |
| `selectedApp.spatial.is_pwa` | Header | "PWA" badge if `true` |
| `selectedApp.spatial.full_address` | Spatial section | Display as breadcrumb path |
| `selectedApp.spatial.ring` | Spatial section | Ring badge |
| `selectedApp.spatial.sector_path[]` | Spatial section | Joined with `›` |
| `selectedApp.pids[]` | Process section | Display as comma-separated list |
| `selectedApp.primary_pid` | Process section | Bold first |
| `selectedApp.path` | Process section | Monospace path display |
| `selectedApp.exe_path` | Process section | Monospace path display |
| `selectedApp.microphone.active` | Sensor section | Live indicator |
| `selectedApp.microphone.last_start` | Sensor section | Format as local time |
| `selectedApp.microphone.wasapi_session` | Sensor section | Display session key |
| `selectedApp.webcam.active` | Sensor section | Live indicator |
| `selectedApp.webcam.last_start` | Sensor section | Format as local time |
| `selectedApp.file_reach.folders_touched[]` | Filesystem section | List with folder icons |
| `selectedApp.file_reach.recent_files[]` | Filesystem section | List with file icons |
| `selectedApp.file_reach.has_access` | Filesystem section | Section visible only if `true` |

**Fields removed:**
- CPU / memory metrics
- Network / socket connections
- Security risk score
- Authenticode signature status
- Process control buttons (kill/restart/pause)
- Audit log tab

**Loading state:** Skeleton shimmer for each section.
**Empty state:** *"Select an application from the list or canvas"* placeholder.
**Updates:** Re-renders on each telemetry update if `selectedApp` matches an updated app in `apps[]`.

---

## 6. Event Log Component

### `LogStream.jsx`

| Data Field | Usage | Transformation |
|---|---|---|
| `file_summary.recent_events[]` | Event list | Display newest-first |
| `event.timestamp` | Event time | Format as `HH:MM:SS` |
| `event.folder` | Event target | Show folder icon + name |
| `event.app` | Event source | App name label |

**When app selected:**
- If `selectedApp.file_reach.recent_files[]` is non-empty, show app-specific file events instead of global events.

**Fields removed:**
- Fake log entries from `mockData.js`
- System error/warning level badges (not provided by backend)
- Fake process start/stop events

**Loading state:** 3 shimmer rows.
**Empty state:** *"No file events recorded"* if `recent_events` is empty.
**Auto-scroll:** Scrolls to bottom on each new batch of events.

---

## 7. Removed Components

| Component | Reason | Replacement |
|---|---|---|
| `NodeFloatCard.jsx` | Replaced by simpler inline tooltip | Inline canvas tooltip `<div>` |
| `TelemetryChart.jsx` | Shows CPU/RAM/Network — none available from backend | Removed entirely. Deferred to future phase if file event frequency chart is added. |
| `UserContext.jsx` | Supported fake auth system | Removed. Auth removed entirely. |
| `mockData.js` | All fake data | Removed. All data from `ObservatoryContext` ← `/api/telemetry`. |

---

## 8. UI Primitive Components — Unchanged

The following components in `components/ui/` are clean, well-built and require no changes other than consuming CSS tokens for dark mode:

| Component | Usage |
|---|---|
| `Button.jsx` | All clickable actions |
| `Card.jsx` | All stat and info panels |
| `Badge.jsx` | Ring labels, running indicators, sensor state |
| `Input.jsx` | Filter search field |
| `Dropdown.jsx` | Sort selector in ProcessList |
| `Modal.jsx` | Confirmation dialogs if needed |
| `Table.jsx` | File reach tables in InspectorPanel |
| `LoadingState.jsx` | Skeleton shimmer — used by all data components |
| `EmptyState.jsx` | No-data empty states — used by ProcessList, LogStream, InspectorPanel |

---

## 9. Context Mapping

### `ObservatoryContext.jsx` — New State Shape

```js
{
  // Telemetry data
  telemetry: null | CollectorJSON,     // full parsed collector.json
  daemonStatus: 'live'|'stale'|'offline',
  lastUpdated: Date | null,

  // Selection state
  selectedApp: null | AppObject,       // currently focused app

  // Filter/display state
  visibleRings: Set<'ring1'|'ring2'|'ring3'|'ring4'>,  // default: all 4
  filterQuery: '',                      // text search
  
  // Control state
  polling: true,                        // whether interval is active
  
  // Theme
  theme: 'light' | 'dark',

  // Actions
  setSelectedApp: (app) => void,
  toggleRing: (ring) => void,
  setFilterQuery: (q) => void,
  togglePolling: () => void,
  toggleTheme: () => void,
}
```

### `UserContext.jsx` — REMOVED
No auth system. Removed entirely.
