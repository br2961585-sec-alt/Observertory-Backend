# Observatory — Data Flow
**Stage 2 Design Document · v1.0 · Branch: dhanush-v1.2**

---

## 1. End-to-End Data Flow

```
acquired.py                   collector.json              /api/telemetry
(Windows daemon)              (disk file)                 (Next.js route)
─────────────────             ───────────────             ───────────────────────────────
                              
1. Daemon wakes               
   every ~1.5 s               
                              
2. Collects telemetry         
   · kernel32 / user32        
   · winreg ConsentStore      
   · rstrtmgr.dll             
   · WM_EVENT_LOG             
                              
3. Builds JSON snapshot       
                              
4. Writes to temp file        
   (acquired_tmp_XXXX.json)   
                              
5. os.replace(tmp →  ──────► 6. collector.json            7. GET /api/telemetry
   STATE_FILE)                   on disk (always valid)       fires every 1500ms
   (atomic — no corrupt                                        from ObservatoryContext
   reads possible)             
                                                           8. Node.js fs.readFileSync()
                                                              reads collector.json
                                                              
                                                           9. JSON.parse(raw)
                                                           
                                                          10. Compute freshness:
                                                              age = now/1000 - meta.timestamp
                                                              age ≤ 5s   → 'live'
                                                              5–10s      → 'stale'
                                                              > 10s or   → 'offline'
                                                              file error
                                                              
                                                          11. Return:
                                                              { ...collectorData, freshness }
                                                              HTTP 200
                                                              or HTTP 503 + { freshness:'offline' }
```

---

## 2. Frontend Data Flow

```
ObservatoryContext.jsx
─────────────────────────────────────────────────────────────────────

setInterval(fetchTelemetry, 1500ms)                 ← matches daemon cadence
  │
  ▼
fetch('/api/telemetry')
  │
  ├─ Success (200)
  │    parse JSON
  │    setState({ telemetry: data, daemonStatus: data.freshness, lastUpdated: now })
  │
  └─ Failure (503 / network error)
       setState({ daemonStatus: 'offline', telemetry: prevTelemetry })
       ← previous data frozen, not cleared



Context value distributed to all subscribers:
  │
  ├──► Navbar.jsx
  │      reads: meta.active_user, meta.scan_time, daemonStatus, theme, polling
  │
  ├──► Sidebar.jsx
  │      reads: daemonStatus, meta.active_user, meta.timestamp
  │
  ├──► SystemPulse.jsx
  │      reads: meta.running_apps_count, meta.active_hardware_count,
  │             meta.apps_with_file_reach, meta.total_apps_tracked,
  │             meta.scan_time, meta.refresh_interval_sec
  │
  ├──► ProcessList.jsx
  │      reads: apps[], filterQuery, visibleRings
  │      computes: filtered + sorted list client-side
  │
  ├──► SolarCanvas.jsx
  │      reads: apps[], skeleton, visibleRings, selectedApp
  │      computes: AssemblyEngine.computeSunburstGeometry(apps, skeleton)
  │               AssemblyEngine.processAppNodes(apps, geometry)
  │      renders: Canvas draw calls
  │
  ├──► InspectorPanel.jsx
  │      reads: selectedApp (full app object)
  │      renders: when selectedApp !== null
  │
  └──► LogStream.jsx
         reads: file_summary.recent_events[]
                selectedApp?.file_reach.recent_files[] (when app selected)
```

---

## 3. AssemblyEngine Data Flow

```
SolarCanvas.jsx (client component, 'use client')
─────────────────────────────────────────────────

On mount:
  import AssemblyEngine from '@/lib/assembly'   ← copied from observatory-backend/assembly.js
  engine = new AssemblyEngine()

On each telemetry update (via context):
  
  apps[]  ──────────┐
  skeleton ─────────┼──► engine.computeSunburstGeometry(apps, skeleton)
                    │      → rings[] with sectors + angle ranges + app counts
                    │
                    ├──► engine.processAppNodes(apps, geometry)
                    │      → nodes[] each with:
                    │          { app, x, y, ring, sector, state }
                    │
                    └──► Canvas draw():
                           draw ring bands (using ring geometry)
                           draw sector dividers (using sector angle data)
                           draw app nodes (using node x/y/state)
                           draw hover tooltip (if hoverNode !== null)
                           highlight selectedApp node
```

**Node state priority:**
```
if (app.microphone.active || app.webcam.active)  → state = 'alarm'   (red)
else if (app.file_reach.has_access)               → state = 'violet'  (purple)
else                                              → state = 'dull'    (grey)
```

---

## 4. Daemon Status State Machine

```
           ┌─────────────────────────────────────────────────────────┐
           │  OFFLINE (initial)                                      │
           │  collector.json not found or unreadable                 │
           │  freshness = 'offline'                                  │
           └──────────────────────┬──────────────────────────────────┘
                                  │ file readable + meta.timestamp
                                  │ age ≤ 10 s
                                  ▼
           ┌─────────────────────────────────────────────────────────┐
           │  LIVE                                                   │
           │  freshness = 'live'                                     │
           │  age ≤ 5 s                                              │
           └──────────────────────┬──────────────────────────────────┘
                                  │ age > 5 s
                                  ▼
           ┌─────────────────────────────────────────────────────────┐
           │  STALE                                                  │
           │  freshness = 'stale'                                    │
           │  5 s < age ≤ 10 s                                       │
           │  data shown but yellowed, stale badge in navbar         │
           └──────────────────────┬──────────────────────────────────┘
                                  │ age > 10 s or file error
                                  ▼
           ┌─────────────────────────────────────────────────────────┐
           │  OFFLINE                                                │
           │  freshness = 'offline'                                  │
           │  full-page banner shown                                 │
           │  last good data frozen (not cleared)                    │
           └──────────────────────┬──────────────────────────────────┘
                                  │ file readable again + fresh timestamp
                                  ▼
                               LIVE (↑ recovers automatically)
```

---

## 5. File Path Resolution

### Development
`acquired.py` writes to `collector.json` in the same directory as itself.
The daemon directory is `my-app/observatory-backend/`.

```js
// In /api/telemetry/route.js:
import path from 'path';

const COLLECTOR_PATH = process.env.OBSERVATORY_COLLECTOR_PATH
  ?? path.join(process.cwd(), 'observatory-backend', 'collector.json');
```

`process.cwd()` in Next.js App Router = the project root = `my-app/`.
So the default path resolves to: `my-app/observatory-backend/collector.json`

### Environment variable override
Set `OBSERVATORY_COLLECTOR_PATH` in `.env.local`:
```
OBSERVATORY_COLLECTOR_PATH=C:\Users\dhanu\OneDrive\Desktop\skill-lab-observatory\my-app\observatory-backend\collector.json
```

This allows the daemon to write anywhere without changing source code.

### Windows path safety
`path.join()` on Windows produces backslash paths. `fs.readFileSync()` accepts both.
No manual path manipulation needed.

---

## 6. Dark Mode Data Flow

```
localStorage                 ObservatoryContext            HTML document
────────────────             ───────────────────           ─────────────────────

On app mount:
  getItem('observatory-theme')
     │
     ▼
  theme = stored ?? 'light'
  setState({ theme })──────────────────────────────► document.documentElement
                                                      .dataset.theme = theme
                                                      CSS: [data-theme="dark"] {...}

On toggleTheme():
  newTheme = theme === 'light' ? 'dark' : 'light'
  setState({ theme: newTheme })
  setItem('observatory-theme', newTheme)──────────► document.documentElement
                                                      .dataset.theme = newTheme

All components:
  Use CSS var(--bg-primary), var(--text-primary), etc.
  Theme switch happens automatically via CSS cascade
  No JS color calculations in components
```

---

## 7. Error Handling Summary

| Error Condition | `/api/telemetry` Response | `ObservatoryContext` Behaviour | UI Behaviour |
|---|---|---|---|
| `collector.json` not found | 503, `{ freshness: 'offline' }` | `daemonStatus = 'offline'`, telemetry unchanged | Offline banner |
| `collector.json` invalid JSON | 503, `{ freshness: 'offline' }` | Same as above | Offline banner |
| `meta.timestamp` stale (5–10s) | 200, `{ ..., freshness: 'stale' }` | `daemonStatus = 'stale'` | Yellow pill, stale badge |
| `meta.timestamp` very old (>10s) | 200, `{ ..., freshness: 'offline' }` | `daemonStatus = 'offline'` | Offline banner |
| Network error (Next.js down) | — | Catch block → `daemonStatus = 'offline'` | Offline banner |
| `apps[]` empty | 200, normal | `telemetry.apps = []` | Empty state in ProcessList, empty canvas |
| `selectedApp` no longer in `apps[]` | — | `setSelectedApp(null)` on mismatch | InspectorPanel closes |

---

## 8. Polling Control Flow

```
ObservatoryContext:

polling = true  →  setInterval(fetchTelemetry, 1500)
polling = false →  clearInterval → polling paused, last data frozen

togglePolling() inverts polling state.
Navbar "Pause/Resume" button calls togglePolling().
```

Pausing polling does not clear telemetry data — it freezes the last known state.

---

## 9. Data Transformation Reference

### `meta.timestamp` → human-readable age
```js
const ageMs  = Date.now() - meta.timestamp * 1000;
const ageSec = Math.floor(ageMs / 1000);
const label  = ageSec < 60 ? `${ageSec}s ago` : `${Math.floor(ageSec/60)}m ago`;
```

### `app.spatial.full_address` → breadcrumb
```js
// full_address example: "Ring1\Windows\System32\..."
const parts = app.spatial.full_address.split('\\');
// → ['Ring1', 'Windows', 'System32', ...]
```

### `file_summary.recent_events[].timestamp` → `HH:MM:SS`
```js
const d = new Date(event.timestamp * 1000);
const label = d.toLocaleTimeString('en-GB', { hour12: false });
```

### `apps[i].spatial.ring` → ring display
```js
const ringLabel = { ring1: 'R1', ring2: 'R2', ring3: 'R3', ring4: 'R4' };
const ringColour = {
  ring1: 'var(--ring1-color)',
  ring2: 'var(--ring2-color)',
  ring3: 'var(--ring3-color)',
  ring4: 'var(--ring4-color)',
};
```
