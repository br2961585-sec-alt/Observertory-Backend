# Observatory V2.0.3 — Changes Summary

Release / Extension on branch `chatbot-jeevan`

This update resolves missing application icons on the Botony 4-tier sunburst pie chart, removes hardcoded paths/hosts/ports across the backend, API bridge, and launcher, adds a Guest Testing Mode so you can explore the app without signing in, and prevents OneDrive `EBUSY` lock errors when launching the Next.js dashboard.

---

## 1. Fixed Missing Sunburst Icons & Git Ignore Rule
- **Created `Observatory-frontend/app/api/icons/[...path]/route.js`**
  - Added the missing `GET /api/icons/[...path]` dynamic Next.js App Router endpoint that `AssemblyEngine` requests when `collectorUrl` is `/api/telemetry`.
  - Validates path segments against directory traversal, supports `.png`, `.ico`, `.svg`, and `.webp` MIME types, sets `Cache-Control: public, max-age=300, stale-while-revalidate=60`, and returns clean `400`/`404` JSON responses without throwing `500`.
- **Fixed `.gitignore`**
  - Anchored `/icons/` instead of `icons/` so Git only ignores the root `/icons/` PNG cache and no longer strips `Observatory-frontend/app/api/icons/` across machines.
  - Added `acquired.server.json` to `.gitignore` so runtime server discovery state stays untracked.

---

## 2. Lightweight, Multi-Fallback Icon Engine & Portable Python Server (`acquired.py`)
- **Removed hardcoded path assumptions in icon discovery:**
  - Updated `_find_appx_logo_png()` to scan up to 3 parent directories for `AppxManifest.xml` without requiring a hardcoded `\windowsapps\` path.
  - Updated `PWAShortcutResolver.get_pwa_map()` to resolve `%APPDATA%` dynamically (falling back to `%USERPROFILE%\AppData\Roaming`).
  - Added `OBSERVATORY_ICONS_DIR` environment variable support to `IconResolver`.
  - Included `meta.icons_dir` in generated `collector.json` snapshots for automatic downstream discovery.
- **Lightweight, resilient icon extraction:**
  - Switched `encode_rgba_png()` to `zlib.compress(..., level=1)` for fast PNG encoding of small icons and expanded `_hicon_to_png_bytes()` dimension support up to `512×512`.
  - Added multi-stage extraction fallback in `extract_icon_to_png()`:
    1. Store `AppxManifest.xml` PNG logo lookup
    2. `SHGetFileInfoW` large icon (`0x100`)
    3. `SHGetFileInfoW` small icon (`0x101`)
    4. `ExtractIconExW` (`shell32.dll`)
    5. Automatic retry against `exe_path` (`fallback_path`) when `launch_path` (e.g. `.lnk` shortcut) fails.
  - Updated `IconResolver` with bounded per-tick synchronous extraction (`max_sync_per_tick=8`), a single daemon worker thread (`ObservatoryIconWorker`) for overflow, PNG header/size validation (`_is_valid_png_file`), a 30-second retry TTL for transient failures, and `ensure_icon_by_id()` for on-demand extraction.
- **Portable HTTP Server (`create_control_http_server` & `run_daemon`):**
  - Added `--host` (`OBSERVATORY_HOST`, default `127.0.0.1`) and updated `--port` (`OBSERVATORY_PORT`, supporting `--port 0` for ephemeral OS-assigned ports and automatic fallback to `0` if candidate ports are occupied).
  - Served `/collector.json`, `/icons/<filename>`, and `/api/icon` directly from resolved runtime paths (even when `--output` or `OBSERVATORY_ICONS_DIR` points outside `runtime_dir`), with on-demand icon extraction.
  - Dynamically computed `_is_allowed_origin()` from the bound host/port plus optional `OBSERVATORY_ALLOWED_ORIGINS`.
  - Added `acquired.server.json` runtime discovery file writing on `--serve` startup and cleanup on shutdown.

---

## 3. Zero-Hardcode Backend Bridge, API Discovery & UI Copy
- **`Observatory-frontend/lib/backendBridge.js`**
  - Replaced hardcoded `../../backend-v2` and fixed `127.0.0.1:8765..8775` assumptions with dynamic directory walk-up, `acquired.server.json` discovery, and environment overrides (`OBSERVATORY_BACKEND_DIR`, `OBSERVATORY_COLLECTOR_PATH`, `OBSERVATORY_ICONS_DIR`, `OBSERVATORY_CONTROL_URL`, `OBSERVATORY_CONTROL_HOST`, `OBSERVATORY_CONTROL_PORT`, `OBSERVATORY_CONTROL_PORT_START`, `OBSERVATORY_CONTROL_PORT_COUNT`).
  - Added `resolveIconsDir()` auto-discovery (`OBSERVATORY_ICONS_DIR` → `acquired.server.json` → `/api/capabilities` → `meta.icons_dir` → relative `app.icon` prefix).
  - Added `fetchIconAsset()` with a bounded 256-entry in-memory TTL cache, non-blocking `fs.promises.readFile`, and upstream live-server fallback.
- **`Observatory-frontend/next.config.mjs`**
  - Replaced hardcoded `../../backend-v2/assembly.js` path with dynamic upward search from `__dirname` and `process.cwd()` (plus `OBSERVATORY_BACKEND_DIR`).
- **`Observatory-frontend/lib/telemetryAdapter.js`, `botonyRenderer.js`, `ObservatoryContext.jsx`**
  - Added `getApiBaseUrl()` and `getCollectorUrl()` helpers (`NEXT_PUBLIC_BASE_PATH` and `NEXT_PUBLIC_COLLECTOR_URL` aware) to eliminate duplicated hardcoded `/api/*` strings.
  - Removed hardcoded `--port 8765` and `8765–8775` strings from `botonyRenderer.js`, `SolarCanvas.jsx`, and `app/settings/page.js`.

---

## 4. Guest Testing Mode (No Sign-In Credentials Required)
- **`Observatory-frontend/context/AuthContext.jsx`**
  - Added `signInAsGuest()` (`uid: 'guest'`, `isGuest: true`), persisted across refreshes in `sessionStorage` and cleared cleanly on `logout()`.
  - Works even when Firebase environment variables are missing.
- **`Observatory-frontend/components/auth/AuthFormCard.jsx` & `app/page.js`**
  - Added **Continue as Guest (Testing Mode)** button on `/login` and `/register` and **Try as Guest** button on `/`.
- **`Observatory-frontend/components/layout/Navbar.jsx` & `ProtectedRoute.jsx`**
  - Added an amber **Guest** status indicator in the navbar and updated session verification copy.
- **`Observatory-frontend/lib/rtdbService.js` & `app/chat/page.js`**
  - Backed Watchlist CRUD and Chat thread CRUD with browser `localStorage` when `uid === 'guest'`, preventing Firebase `PERMISSION_DENIED` errors while testing `/watchlist`, `/details/[id]`, `/advisories`, and `/chat`.
  - Added a clear Guest Mode notice in `/chat` explaining that Gemini AI calls still require a signed-in Firebase account.

---

## 5. OneDrive `EBUSY` Lock Fix & Smart Launcher (`Observatory-frontend/start_full_dashboard.bat`)
- **Fixed OneDrive `EBUSY: resource busy or locked` 500 errors:**
  - `start_full_dashboard.bat` now checks whether `.next\BUILD_ID` is missing or stale relative to `app/`, `components/`, `context/`, `lib/`, `public/`, `next.config.mjs`, `package.json`, `.env.local`, or `assembly.js`, runs `npm run build` automatically when needed, and launches `npm run start` instead of `npm run dev` (preventing OneDrive from locking freshly emitted `.next\dev\server` files).
  - Hot-reload dev mode remains available by setting `OBSERVATORY_DEV=1`, and forced rebuilds via `OBSERVATORY_REBUILD=1`.
- **Dynamic Port & Host Discovery:**
  - Added `OBSERVATORY_HOST`, `BACKEND_PORT` / `OBSERVATORY_PORT`, and `DASH_PORT` overrides, `acquired.server.json` reuse detection, and OS-assigned ephemeral port fallback (`TcpListener(0)`).

---

## 6. Automated Tests & Verification (`tests/test_backend.py`)
- Added `fallback_path` recovery assertions to `test_icon_engine_extracts_real_exe_and_pwa_lnk`.
- Added `test_icon_http_server_serves_and_auto_extracts_from_custom_dirs` covering custom `icons_dir` / `state_file`, ephemeral `--port 0` HTTP server, `/api/capabilities`, `/collector.json`, on-demand icon re-extraction after cache deletion, and `404` handling.
- **Verified checks:**
  - `python -m unittest discover -s tests -p "test_*.py" -v`: **21/21 passed** (`OK` in 2.830s).
  - `npm run lint` and `npm run build` in `Observatory-frontend`: passed (`exit code 0`).
  - End-to-end `start_full_dashboard.bat` + headless Chrome verification across `/`, `/register`, `/login`, Guest Mode, `/dashboard`, `/watchlist`, `/advisories`, `/chat`, `/status`, `/settings`, and `/details/system`: **0 errors**, **0 failed requests**, and live sunburst app icons rendered via `/api/icons/[...path]`.
