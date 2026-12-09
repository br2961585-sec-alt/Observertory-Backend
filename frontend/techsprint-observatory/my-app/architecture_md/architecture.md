# Observatory — System Architecture
**Stage 2 Design Document · v1.0 · Branch: dhanush-v1.2**

---

## 1. Product Identity

Observatory is a **Windows system-monitoring and application-intelligence platform** that provides real-time visibility into which applications are installed and running on a machine, what system resources and sensors they access, and how they are spatially organised across the filesystem.

There are no TechSprint, Prompt Battle, assignment, or competition references anywhere in the product.

---

## 2. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────┐
│  Windows Host Machine                                               │
│                                                                     │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │  acquired.py  (Windows daemon — started manually by user)   │   │
│  │  · Polls kernel32, user32, winreg, rstrtmgr, ConsentStore   │   │
│  │  · Runs every ~1.5 s (configurable)                         │   │
│  │  · Writes atomically via os.replace(tmp → collector.json)   │   │
│  └────────────────────┬────────────────────────────────────────┘   │
│                       │  writes                                     │
│                       ▼                                             │
│  ┌────────────────────────────────────┐                            │
│  │  collector.json                    │                            │
│  │  (single-file telemetry snapshot)  │                            │
│  │  · Atomic replace — always valid   │                            │
│  │  · Contains meta, skeleton, apps   │                            │
│  │    file_summary                    │                            │
│  └────────────────────┬───────────────┘                            │
│                       │  read (Node.js fs)                         │
│                       ▼                                             │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │  Next.js App (npm run dev / npm run start)                  │   │
│  │                                                             │   │
│  │  ┌───────────────────────────────────────────────────┐     │   │
│  │  │  /api/telemetry  (App Router Route Handler)        │     │   │
│  │  │  GET — reads collector.json with Node.js fs        │     │   │
│  │  │  Adds: { freshness: 'live'|'stale'|'offline' }     │     │   │
│  │  │  Returns: full JSON payload + freshness            │     │   │
│  │  └────────────────────┬──────────────────────────────┘     │   │
│  │                       │  JSON over localhost                │   │
│  │                       ▼                                     │   │
│  │  ┌────────────────────────────────────────────────────┐    │   │
│  │  │  ObservatoryContext.jsx  (React Context + Polling) │    │   │
│  │  │  · fetch('/api/telemetry') every 1500 ms            │    │   │
│  │  │  · State: telemetry, daemonStatus, selectedApp      │    │   │
│  │  │          visibleRings, filterQuery, theme, polling  │    │   │
│  │  └────────────────────┬──────────────────────────────┘     │   │
│  │                       │  Context value                      │   │
│  │                       ▼                                     │   │
│  │  ┌───────────────────────────────────────────────────┐     │   │
│  │  │  React UI Components                               │     │   │
│  │  │  SolarCanvas · SystemPulse · ProcessList           │     │   │
│  │  │  InspectorPanel · LogStream · Navbar · Settings    │     │   │
│  │  └───────────────────────────────────────────────────┘     │   │
│  │                                                             │   │
│  │  ┌───────────────────────────────────────────────────┐     │   │
│  │  │  assembly.js  (Client-side geometry engine)        │     │   │
│  │  │  · Imported as ES module in SolarCanvas.jsx        │     │   │
│  │  │  · computeSunburstGeometry(apps, skeleton)         │     │   │
│  │  │  · processAppNodes(apps, geometry)                 │     │   │
│  │  │  · Pure computation — no network calls             │     │   │
│  │  └───────────────────────────────────────────────────┘     │   │
│  └─────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 3. Component Roles

| Component | Technology | Role |
|---|---|---|
| `acquired.py` | Python 3 · Windows-only | Daemon — collects telemetry, writes collector.json |
| `collector.json` | JSON file on disk | Single-file state store — read by Next.js API |
| `/api/telemetry` | Next.js App Router Route Handler | API bridge — reads file, computes freshness, returns JSON |
| `ObservatoryContext.jsx` | React Context + `useEffect` | Polling hub — distributes telemetry to all components |
| `assembly.js` | Vanilla JS UMD module | Geometry engine — computes 4-ring sunburst layout |
| `SolarCanvas.jsx` | React + Canvas/SVG | Primary visualiser — renders ring diagram with app nodes |
| UI components | React | Sidebar, inspector, process list, navbar, settings |

---

## 4. Next.js API Bridge — `/api/telemetry`

### Design
```js
// app/api/telemetry/route.js
import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const COLLECTOR_PATH = path.join(
  process.cwd(),
  'observatory-backend',
  'collector.json'
);
const STALE_THRESHOLD_S = 5;

export async function GET() {
  try {
    const raw = fs.readFileSync(COLLECTOR_PATH, 'utf8');
    const data = JSON.parse(raw);

    const ageSeconds = Date.now() / 1000 - (data.meta?.timestamp ?? 0);
    const freshness =
      ageSeconds > STALE_THRESHOLD_S * 2 ? 'offline'
      : ageSeconds > STALE_THRESHOLD_S   ? 'stale'
      :                                    'live';

    return NextResponse.json({ ...data, freshness });
  } catch {
    return NextResponse.json(
      { freshness: 'offline', error: 'collector_unavailable' },
      { status: 503 }
    );
  }
}
```

### Path Resolution Strategy
- **Development:** `collector.json` is expected at `my-app/observatory-backend/collector.json` relative to the project root (`process.cwd()` = `my-app/`).
- **Override:** An optional `OBSERVATORY_COLLECTOR_PATH` environment variable allows the absolute path to be set without code changes (useful when daemon writes elsewhere).
- **Windows paths:** `path.join` handles backslash/forward-slash differences automatically.

### Freshness States
| State | Condition | UI Behaviour |
|---|---|---|
| `live` | Age ≤ 5 s | Normal display, green daemon indicator |
| `stale` | 5 s < Age ≤ 10 s | Yellow indicator, data displayed with "stale" badge |
| `offline` | Age > 10 s or file unreadable | Red indicator, full-page "Daemon Offline" banner, last good data frozen |

---

## 5. AssemblyEngine Integration

`assembly.js` is a **client-side-only** module. It must not be imported in server components or API routes.

### Strategy
```js
// In SolarCanvas.jsx — dynamic import, client component only
'use client';
import dynamic from 'next/dynamic';

// Or: direct named import after copying assembly.js into the Next.js lib folder
import { AssemblyEngine } from '@/lib/assembly';
```

**Usage pattern:**
```js
const engine = new AssemblyEngine();
const geometry = engine.computeSunburstGeometry(telemetry.apps, telemetry.skeleton);
const nodes    = engine.processAppNodes(telemetry.apps, geometry);
// nodes → array of { app, x, y, ring, state: 'alarm'|'violet'|'dull' }
```

`assembly.js` is preserved exactly as-is. No modifications.

---

## 6. Dark Mode Architecture

### Token System
CSS custom properties defined in `globals.css` with both a light set (default) and a `[data-theme="dark"]` override set.

```css
/* globals.css */
:root {
  /* Light theme — existing palette preserved */
  --bg-primary:    #f4f4f6;
  --bg-card:       #ffffff;
  --text-primary:  #111111;
  --text-muted:    #6b7280;
  --accent:        #ff4d00;
  --border:        #111111;
  --shadow-offset: 4px;

  /* Ring colours (light) */
  --ring1-color:   #1a1a2e;
  --ring2-color:   #4a4a6a;
  --ring3-color:   #7a5a9a;
  --ring4-color:   #2f8f7c;

  /* Node states */
  --node-alarm:    #ff4d00;
  --node-violet:   #9b59b6;
  --node-dull:     #6b7280;
}

[data-theme="dark"] {
  /* Dark theme — derived from reference/style.css radar palette */
  --bg-primary:    #0a0e14;
  --bg-card:       #111820;
  --text-primary:  #dce7f3;
  --text-muted:    #8fa8c0;
  --accent:        #ff4d00;   /* accent unchanged — brand identity */
  --border:        #1e2d3d;
  --shadow-offset: 4px;

  /* Ring colours (dark) — from reference/style.css */
  --ring1-color:   #33506e;
  --ring2-color:   #3d7ea6;
  --ring3-color:   #6d5bb0;
  --ring4-color:   #2f8f7c;
}
```

### Theme Toggle Mechanism
1. `ObservatoryContext` holds `theme: 'light' | 'dark'` and a `toggleTheme()` function.
2. On mount, reads `localStorage.getItem('observatory-theme')` and applies it.
3. `toggleTheme()` flips the value, writes `localStorage`, and updates `document.documentElement.dataset.theme`.
4. All components consume tokens — no hardcoded colour values in JSX.

### Typography — preserved
- UI font: **Plus Jakarta Sans**
- Mono/labels: **JetBrains Mono**
- Both already in `globals.css` via Google Fonts import — unchanged.

---

## 7. Windows-Specific Requirements

| Requirement | Detail |
|---|---|
| `acquired.py` runs as local user process | Must be started manually by the user: `python acquired.py 1.5`. Not managed by Next.js. |
| Windows 10/11 x64 only | `acquired.py` calls `ctypes.windll.kernel32`, `ctypes.windll.user32`, `winreg`, `rstrtmgr.dll` — will not run on Linux/macOS |
| File path | Default: `my-app/observatory-backend/collector.json`. Env var override available. |
| Atomic write | `acquired.py` uses `os.replace(tmp, STATE_FILE)` — always produces valid JSON on disk |
| No admin required | ConsentStore, rstrtmgr, and WinAPI calls operate at standard user privilege |

---

## 8. Unavailable Telemetry — Graceful Degradation

The following data is **not collected by `acquired.py`** and must never be shown as if it were real:

| Metric | Handling |
|---|---|
| CPU % (host or per-process) | Remove from UI entirely |
| RAM usage (MB/GB) | Remove from UI entirely |
| Disk footprint per app | Remove from UI entirely |
| Network sockets / IP / ports | Remove from UI entirely |
| Security scores / risk ratings | Remove from UI entirely |
| Process control (kill/restart) | Remove from UI entirely |
| Time-series history / sparklines | Remove from UI entirely |
| Multi-user authentication | Remove from UI entirely |

Wherever existing components display these values with mock data, the component is either removed or replaced with a real data equivalent.

---

## 9. No Database, No WebSocket

- **No database** — `collector.json` is the only storage. Historical data is not persisted.
- **No WebSocket** — polling every 1500 ms is sufficient and matches `acquired.py`'s write cadence.
- **No REST API rewrite** — a single `GET /api/telemetry` route is the entire API surface.
- **No authentication** — Observatory is a local tool. Auth pages (`/login`, `/register`) are removed.

---

## 10. Technology Stack — Unchanged

| Layer | Technology |
|---|---|
| Frontend framework | Next.js 14 (App Router) |
| UI library | React 18 |
| Styling | Tailwind CSS + CSS custom properties |
| Canvas/visualisation | HTML Canvas via `assembly.js` geometry |
| Fonts | Plus Jakarta Sans, JetBrains Mono |
| Daemon | Python 3.10+ (Windows-only) |
| Package manager | npm |
