# Observatory // Next.js Botony Dashboard (`Observatory-frontend`)

Interactive Next.js 16 + D3 v7 privacy radar dashboard wired directly to the untouched V2 Python telemetry engine (`acquired.py` + `assembly.js`).

> **Zero machine-specific configuration:** All process lists, user directories, icons, drive roots, and hardware/location states are collected live on whichever Windows 10/11 device runs the dashboard.

---

## Prerequisites (Windows 10 / 11)

- **Python 3.9+** (`python` or `py -3` in PATH — zero third-party `pip` packages required; `acquired.py` uses Python's standard library + Win32 `ctypes`).
- **Node.js 18.18+ or 20+** (with `npm`).
- *(Optional)* Run from an **Administrator** prompt only if you want `End Task` or permission changes to control elevated/system-protected processes.

---

## Quick Start (One-Click on Any Windows PC)

Double-click or run from Command Prompt / PowerShell:

```bat
Observatory-frontend\start_full_dashboard.bat
```

What this launcher automatically handles on any Windows device:
1. Detects a real **Python 3.9+** interpreter (`python`, `py -3`, or `python3`), ignoring the built-in 0-byte Microsoft Store `WindowsApps\python.exe` stub.
2. Installs frontend dependencies (`npm install`) on first run.
3. Finds an active or free loopback port in `8765–8775` for `acquired.py 1.5 --serve` and in `3000–3010` for Next.js (preventing collisions with other local apps).
4. Opens `http://localhost:<port>/dashboard` automatically once Next.js finishes compiling.

---

## Manual Two-Terminal Launch

If you prefer running backend and frontend separately:

**Terminal 1 (Repo root `observatory-backend`):**
```bat
python acquired.py 1.5 --serve
```
*(or `py -3 acquired.py 1.5 --serve`)*

**Terminal 2 (`Observatory-frontend`):**
```bat
npm install
npm run dev
```
Then open `http://localhost:3000/dashboard`.

---

## Architecture & Routes

| Layer | File(s) | Role |
|---|---|---|
| **V2 Backend Daemon** | `../acquired.py` | Win32/PEB scan, WASAPI mic capture, ConsentStore, `lfsvc`, `ReadDirectoryChangesW`, icon PNG extraction, loopback control API (`:8765–8775`) |
| **Spatial Engine** | `../assembly.js` | 4-ring physical classification, area-proportional ring radii, deterministic Vogel/golden-ratio node placement, accordion focus math |
| **Next.js API Proxy** | `app/api/{telemetry,capabilities,terminate,permission,open-settings,icons}` | Bridges `collector.json`, extracted icons, and token-secured loopback control POSTs without browser Origin/CORS issues |
| **Botony D3 Radar** | `components/observatory/SolarCanvas.jsx`, `lib/botonyRenderer.js` | Interactive D3 v7 4-tier sunburst radar synced bidirectionally with sidebar, inspector drawer, and detail view |

### Available Routes
- `/` — Public overview, dynamic 4-tier filesystem hierarchy cards, and Tech Sprint 2.0 highlights
- `/login` & `/register` — Firebase Authentication (Email/Password + Google Sign-In)
- `/dashboard` *(protected)* — Live Botony sunburst radar, searchable process sidebar, and inspector controls
- `/watchlist` *(protected)* — Full per-user CRUD security watchlist backed by Firebase Realtime Database
- `/advisories` *(protected)* — Live NIST NVD CVE 2.0 public REST API explorer (loading, error, empty states)
- `/chat` *(protected)* — Google Gemini + LangChain AI chatbot with persistent per-user RTDB history
- `/status` *(protected)* — Host diagnostics, daemon connectivity, location/`ConsentStore` scope, and personal file reach log
- `/settings` *(protected)* — Theme (`Light`/`Dark`/`Match System`), polling interval, ring visibility, and live backend port/user status
- `/details/[id]` *(protected)* — Deep-dive telemetry, executable path, recent file events, permission controls, and process termination

---

## Tech Sprint 2.0 Setup (Firebase + Gemini AI)

1. Copy `.env.example` to `.env.local` in `Observatory-frontend/` (never commit `.env.local`):
   - Fill in `NEXT_PUBLIC_FIREBASE_*` from your Firebase Web App settings.
   - Add your server-side `GOOGLE_API_KEY` from [Google AI Studio](https://aistudio.google.com/app/apikey).
   - Optional: override `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`).
2. In **Firebase Console → Authentication → Sign-in method**:
   - Enable **Email/Password**.
   - Enable **Google** (select a support email).
   - Under **Authentication → Settings → Authorized domains**, ensure `localhost` and your deployed domain are listed.
3. In **Firebase Console → Realtime Database → Rules**:
   - Paste and **Publish** the contents of [`database.rules.json`](./database.rules.json).
   - Rules restrict every user strictly to `users/{uid}/watchlist` and `users/{uid}/chats`.

---

## Optional Environment Overrides

Set these only if you run `Observatory-frontend` outside the `observatory-backend` directory or on custom targets:

| Variable | Purpose |
|---|---|
| `OBSERVATORY_BACKEND_DIR` | Explicit path to the folder containing `acquired.py` and `assembly.js` |
| `OBSERVATORY_COLLECTOR_PATH` | Explicit path to `collector.json` (`icons/` is resolved next to it) |
| `OBSERVATORY_CONTROL_URL` | Explicit URL of `--serve` control server (default probes `127.0.0.1:8765–8775`) |
| `OBSERVATORY_NO_BROWSER=1` | Skip auto-opening the browser when running `start_full_dashboard.bat` |

---

## Verification Commands

```bat
cd Observatory-frontend
npm run lint
npm run build
```
