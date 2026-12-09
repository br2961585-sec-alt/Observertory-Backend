# Frontend Audit — Observatory (`my-app/`)

**Branch Verified:** `dhanush-v1.2` (clean working tree)  
**Scope:** Complete read-only inspection of `my-app/app/`, `my-app/components/`, `my-app/context/`, `my-app/data/`, `my-app/lib/`, and styling configuration.  
**Note:** No application code or functionality was modified during this audit.

---

## 1. Tech Stack & Runtime Entry (`my-app/package.json`, `app/layout.js`, `app/globals.css`)

- **Framework:** Next.js `16.4.6` (App Router, bundled with `--webpack`), React `19.3.0`, Tailwind CSS `4.3.3` (`@tailwindcss/postcss`), `lucide-react` `^1.74.0`.
- **Root Layout (`app/layout.js`):**
  - Loads `Plus Jakarta Sans` (`--font-plus-jakarta`) and `JetBrains Mono` (`--font-jetbrains-mono`) via `next/font/google`.
  - Wraps the entire app in `<UserProvider>` and `<ObservatoryProvider>` (both client contexts).
  - Hardcodes metadata title `"Observatory // Endpoint Security & Telemetry Twin"` and description mentioning `"inspired by modern observability platforms"`.
- **Global Styles (`app/globals.css`):**
  - Clean CSS custom properties (`--background: #f4f4f6`, `--foreground: #111111`, `--card-bg: #ffffff`, `--border-color: #111111`, `--accent-orange: #ff4d00`).
  - Utilities: `.dot-grid` (`radial-gradient(#d1d5db 1px, transparent 1px)` at `20px` spacing), `.nothing-card`, `.nothing-card-sm`, `.nothing-btn`, `.nothing-input`, and custom industrial scrollbars.

---

## 2. Current Design System & Colour Palette

The frontend uses a cohesive **Nothing OS / Neo-Brutalist** visual language (`my-app/DESIGN-SYSTEM.md`, `app/globals.css`):

| Token | Hex / Value | Usage |
|---|---|---|
| Canvas Base (`--background`) | `#f4f4f6` | App background & dot-grid surface |
| Surface Card (`--card-bg`) | `#ffffff` | Cards, panels, inspector, navbar |
| Primary Ink / Border (`--foreground`) | `#111111` | Typography, `2px` crisp borders, offset shadows (`2px–6px`) |
| Energy Accent (`--accent-orange`) | `#ff4d00` | Primary CTAs, active tabs, telemetry highlights, beacons |
| Secondary Muted Text | `#525866` / `#666666` | Subtitles, metadata, labels |
| Surface Muted | `#e4e7eb` | Inactive controls & track backgrounds |
| Semantic Risk Tokens (`lib/utils.js`) | `#ef4444` (critical), `#ff4d00` (high), `#f59e0b` (medium), `#10b981` (low/optimal) | Risk badges & status tags |

**Visual Assessment:** The colour palette, typography pairing (`Plus Jakarta Sans` + `JetBrains Mono`), `2px` black borders, and crisp offset shadows give the product a distinctive, readable, professional identity that should be retained.

---

## 3. Complete Page & Section Inventory (7 Routes)

| Route | File | Line Count | Sections Present | Key Observations |
|---|---|---|---|---|
| `/` | `app/page.js` | 296 | 1. Top `Navbar`<br>2. Hero with dot-grid + pill badge + CTAs + 3-stat strip<br>3. "4-Tier Computing Decomposition" grid (4 cards)<br>4. "Core Capabilities" 3-card grid<br>5. "Inspired by Real Observability Platforms" 5-card grid<br>6. Footer | Heavy TechSprint assignment framing (`Tech Week Sprint // Graded Milestone`, `Assignment Mandate`, Product Hunt/Antler credits); hardcoded stats (`8 ACTIVE PROCESSES`, `88/100 SECURITY SCORE`); tier names (`..../YOUTUBE`, `...../DOWNLOADS`) do not match backend rings. |
| `/login` | `app/login/page.js` | 143 | 1. `Navbar`<br>2. Header icon + title<br>3. Login Form (`name`, `badgeId`, `accessCode`)<br>4. "EVALUATOR QUICK-FILL: DEMO" switcher (Alex Mercer / Elena Rostova)<br>5. Link to `/register` | Fake authentication; clicking submit updates `UserContext` in memory and redirects after `400ms` regardless of passcode. Contains evaluator/demo copy. |
| `/register` | `app/register/page.js` | 154 | 1. `Navbar`<br>2. Header<br>3. Registration form (`Name`, `Badge ID`, `Email`, `Department`, `Role`)<br>4. Static "ACCESS TIER: LOCAL 127.0.0.1 TELEMETRY" info box<br>5. Link to `/login` | Simulated account provisioning (`UserContext.login()`); no backend auth or persistence. |
| `/dashboard` | `app/dashboard/page.js` | 34 | 1. `AppShell` (`Navbar` + `Sidebar` + main + `InspectorPanel`)<br>2. Left `Sidebar`: `SystemPulse` + `ProcessList`<br>3. Center: `SolarCanvas` + `NodeFloatCard`<br>4. Right: `InspectorPanel` | Clean composition layout, but `SolarCanvas` and `Sidebar` widgets consume static `mockData.js` rather than live backend telemetry. |
| `/details/[id]` | `app/details/[id]/page.js` | 216 | 1. `Navbar`<br>2. Breadcrumb + `Restart Process` / `Terminate PID` buttons<br>3. Process Header Banner (CPU%, RAM, Disk Footprint)<br>4. 2-col grid: `Binary Integrity & System Attributes` + `TelemetryChart`<br>5. `Bound Network Sockets & Sinks` `Table`<br>6. `LogStream` | Falls back silently to `apps[0]` if `id` doesn't match (`apps.find(...) \|\| apps[0]`). Signature status (`Valid Authenticode`), CPU%, RAM, Disk Footprint, outbound sockets table, and logs are all fake/mock data. |
| `/profile` | `app/profile/page.js` | 244 | 1. `Navbar`<br>2. Header + `Return to Dashboard` / `Sign Out`<br>3. Analyst Identity Card + `Operational Role` dropdown<br>4. 3 Credential Cards (`Clearance Tier`, `Hardware Token`, `Active Station`)<br>5. `Recent Security Audit Trail` `Table` | Hardcoded workstation (`DESKTOP-SEC01`, `Win 11 x64`, `4d 12h 18m`), fake TPM/Secure Boot/session token strings, and static 3-row `auditEvents` array. |
| `/settings` | `app/settings/page.js` | 212 | 1. `Navbar`<br>2. Header + `Open Dashboard` / `Save Config`<br>3. `Concentric Tier Visibility` 4-card grid<br>4. 2-col grid: `Simulation Engine & Sampling` + `Host Telemetry Hardware Target` | `samplingRate` state (`100ms`) is local UI state with zero effect; `visibleLayers` toggles in context are **unused** by `SolarCanvas.jsx` or `ProcessList.jsx`; `Save Config` shows a toast without persisting; host specs come from static `mockData.system`. |

---

## 4. Existing Component Inventory

### 4.1 Layout Shell (`components/layout/`)
- **`Navbar.jsx` (112 lines):** Brand badge (`OBSERVATORY // OS v3.2`), telemetry status indicator (`Telemetry Live` / `Sampling Paused`), 4 nav links (`/`, `/dashboard`, `/profile`, `/settings`), `Pause Orbit` / `Resume Orbit` button, and analyst profile pill (or `Analyst Login` link).
- **`Sidebar.jsx` (36 lines):** Responsive `340px–380px` left column with scrollable slot and static footer (`ENGINE: ONLINE/STANDBY` + hardcoded `PID: 4891`).
- **`AppShell.jsx` (36 lines):** Full-viewport flex layout hosting `Navbar`, `Sidebar`, central `<main>`, and sliding `InspectorPanel`.

### 4.2 UI Primitives (`components/ui/`) — Pure Props-Only Components
- **`Button.jsx` (58 lines):** 6 variants (`primary`, `secondary`, `dark`, `outline`, `danger`, `ghost`), 4 sizes (`sm`, `md`, `lg`, `icon`). Solid, clean implementation.
- **`Card.jsx` (72 lines):** 4 variants (`default`, `elevated`, `dotgrid`, `tinted`), optional icon/title/subtitle/badge/action header.
- **`Badge.jsx` (66 lines):** 8 variants (`critical`, `high`, `medium`, `low`, `optimal`, `system`, `dark`, `neutral`) with optional ping indicator.
- **`Input.jsx` (84 lines):** Label, left icon, right slot, monospace toggle, error/helper states.
- **`Dropdown.jsx` (77 lines):** Styled native `<select>` with chevron icon and error/helper text.
- **`Modal.jsx` (92 lines):** Accessible Escape-key closing, blurred backdrop, footer slot. *(Currently unused anywhere in `app/` or `components/`.)*
- **`Table.jsx` (86 lines):** Structured data table with custom cell renderers and empty message. Used on `/details/[id]` and `/profile`.
- **`LoadingState.jsx` (53 lines):** Full card and inline telemetry loading states. *(Currently unused anywhere in `app/` or `components/`.)*
- **`EmptyState.jsx` (46 lines):** Empty filter fallback with CTA button. Used in `ProcessList.jsx`.

### 4.3 Domain / Observatory Components (`components/observatory/`)
- **`SolarCanvas.jsx` (607 lines):** Interactive radial sunburst SVG (`viewBox="0 0 820 760"`). Detailed separately in Section 5.
- **`SystemPulse.jsx` (99 lines):** Displays 3 metrics: `CPU Load` bar, `RAM Footprint` bar (`8.4 / 16.0 GB`), and `Ops Velocity` badge (`ops/sec`). Runs a `setInterval` every `1800ms` mutating `liveCpu` and `liveQueue` via `Math.random()`, while labeling itself `"LIVE 100ms"`.
- **`ProcessList.jsx` (117 lines):** Searchable process cards filtered by `filterQuery` (matches `name`, `pid`, `directoryTier`, `description`). Displays fake CPU%, RAM MB, single `pid`, `layer`, executable path, and `RISK` flag.
- **`NodeFloatCard.jsx` (96 lines):** Floating top-right overlay (`top-16 right-4`) when `selectedNode` is non-null. Shows `name`, `pid`, `layer`, `status`, `cpu`, `ram`/`sizeMB`, `riskLevel`, and an `Expand Full Inspector` button. *(Overlaps visually with `InspectorPanel` when both are open, since `selectNode()` opens both simultaneously!)*
- **`InspectorPanel.jsx` (230 lines):** Sliding right drawer (`420px–500px`) containing:
  - Header with fake process control buttons (`Pause`, `Restart`, `Terminate`) and close button.
  - `TelemetryChart` sparkline.
  - `LogStream` console.
  - `Process Attributes` card with `"Toggle Risk Level"` demo button, `Threat Surface`, `Directory Tier`, `Binary Path`, `Memory Allocation`, `Active Sockets`.
  - Optional `Input Arguments & Flags` JSON block (`selectedNode.payload`).
  - `Diagnostics Trace` static message block.
  - Footer with fabricated `Memory Peak` (`ram * 1.2`) and hardcoded `"Thread Lock: Unlocked"`.
- **`TelemetryChart.jsx` (109 lines):** Pure SVG line + gradient area chart (`viewBox="0 0 360 90"`). Plots a fabricated 16-point trigonometric wave (`Math.sin(i * 1.4) * 10 + Math.cos(i * 0.7) * 6`) around `currentLoad`, stamped with hardcoded `"Sampling: 100ms"`.
- **`LogStream.jsx` (52 lines):** Monospace log viewer with keyword color highlighting (`ALERT`/`ERROR`/`SIGTERM`, `WARN`, `EXEC`/`STREAM`) and hardcoded `"Auto-scroll: ON"` label (no actual auto-scroll ref implemented).

---

## 5. Deep Dive: Existing Pie / Sunburst Chart (`SolarCanvas.jsx`) & Data Structure

### 5.1 Rendering Geometry & Math (`SolarCanvas.jsx` + `lib/utils.js`)
- Uses `polarToCartesian(centerX, centerY, radius, angleInRadians)` and `describeArcSector(x, y, innerRadius, outerRadius, startAngle, endAngle)` from `lib/utils.js`.
- **Center Core (`r0 = 58`):** Hardcoded `C:\WINDOWS` / `KERNEL LEVEL 0` circle at `(410, 370)`. Clicking toggles `isCoreGlowing` state (adds `#kernel-glow` Gaussian blur + radial amber gradient) and selects a synthetic core object (`pid: 4`, `sizeMB: 24800`).
- **Concentric Rings (3 outer rings around core, NOT 4):**
  - **Ring 1 (`r: 76 → 146/162`):** 4 hardcoded sectors (`ring1Raw`: `sec-pf-google` 1240 MB, `sec-pf-teams` 820 MB, `sec-sys32-pwsh` 480 MB, `sec-pf-common` 360 MB).
  - **Ring 2 (`r: +26 gap → +74/92`):** 4 hardcoded sectors (`ring2Raw`: `sec-usr-youtube` 640 MB, `sec-usr-vscode` 750 MB, `sec-usr-discord` 480 MB, `sec-usr-spotify` 390 MB). Separated from Ring 1 by a hardcoded banner `RING 02 · USER APPLICATIONS · [ ..../YOUTUBE ]`.
  - **Ring 3 (`r: +26 gap → +76/96`):** 5 hardcoded sectors (`ring3Raw`: `sec-out-downloads` 980 MB, `sec-out-media` 640 MB, `sec-out-workspace` 520 MB, `sec-out-docs` 410 MB, `sec-out-temp` 350 MB). Separated from Ring 2 by a hardcoded banner `RING 03 · USER DIRECTORIES · [ ...../APPS/DOWNLOADS ]`.
- **Angular Proportioning (`computeProportionalSectors`):**
  - Sector sweep angle = `(item.sizeMB / totalSizeOfRing) * 2π`, starting at `-π/2` (12 o'clock).
  - Labels render inside the arc midpoint when `arcDegrees > 14`, showing `pathTag || app.name || shortName` and `formatBytes(sizeMB) (percentage%)`.
- **Interactions:**
  - Hovering a sector swells `outerRadius + 10px` and `innerRadius - 2px`, updating `hoveredItem` displayed in the bottom telemetry bar.
  - Clicking a sector sets `viewMode` to `'expanded'`, toggles `expandedRing` (`ringOuter + 16px/+20px`), and calls `selectNode()` (which opens both `NodeFloatCard` and `InspectorPanel`).
  - Top-right switcher toggles `viewMode` between `'focused'` (highlights only `sec-usr-youtube` and `sec-out-downloads` in orange while dimming all other sectors) and `'expanded'`.

### 5.2 Underlying Frontend Data Structure (`data/mockData.js`)
The sunburst and dashboard rely on two static exports in `my-app/data/mockData.js` (416 lines):
1. `layerConfig` (4 entries): mixes Windows paths with assignment-artifact path tags (`'User Workspace (..../youtube)'`, `'User Storage (...../apps/downloads)'`).
2. `systemData`:
   - `system`: hardcoded machine specs (`DESKTOP-SEC01`, `Windows 11 Pro 23H2`, `Intel Core i7-13700K`, `16.0 GB` RAM, `cpuUsage: 28`, `queueVelocity: 184`, `securityScore: 88`).
   - `apps` (7 items): Chrome, Teams, VS Code, Discord, Spotify, YouTube Desktop, `pwsh-daemon`. Each carries fabricated `cpu`, `ram`, `sizeMB`, `riskLevel`, `publisher`, single `pid`, `logs[]`, `payload`, `permissions[]`, `connections[]`.
   - `permissions` (6 items): Webcam, Microphone, Disk File System, GPS & Location, Display Capture, System Notifications — also assigned synthetic `sizeMB` and `layer: 4`.
   - `connections` (5 items): Google Edge CDN, Cloudflare Proxy, Microsoft Telemetry, GitHub API Gateway, External Socket Sink (`194.26.29.112:8443`, `NL`) with synthetic `dataIn`/`dataOut` and `sizeMB`.
   - `protection` (2 items): `Windows Defender Real-time` and `Host Stateful Firewall`.

---

## 6. Hardcoded & Dummy Data Audit

- **Every metric shown in the UI is hardcoded or randomly generated client-side:**
  - `ObservatoryContext.jsx` initializes directly from `mockData.js`. No `fetch()` calls exist anywhere in the frontend.
  - `SystemPulse.jsx` uses `Math.random()` inside a `1800ms` timer to jiggle fake CPU% and Ops/sec.
  - `TelemetryChart.jsx` synthesizes a deterministic sine/cosine wave from a single scalar `currentLoad`.
  - `ObservatoryContext.restartApp` invents a random CPU% (`Math.random() * 8 + 2`) and appends a fake timestamped log line while keeping the exact same PID.
  - `ObservatoryContext.terminateApp` sets `status: 'terminated'` in React state without communicating with the OS.
  - `UserContext.jsx` hardcodes `Alex Mercer / SEC-8942` (`isAuthenticated: true` by default!) and generates random 4-digit badge IDs on login if blank.
  - `SolarCanvas.jsx` duplicates sector data locally (`ring1Raw`, `ring2Raw`, `ring3Raw`) with hardcoded `sizeMB` numbers rather than deriving geometry dynamically from `data/apps`.

---

## 7. TechSprint Assignment, Competition & Assignment-Only Content Found

Exact occurrences identified in frontend source code:
1. **`my-app/app/page.js:97`** — Hero pill: `"Tech Week Sprint // Graded Milestone"`.
2. **`my-app/app/page.js:59-85, 232-270`** — Full section `{/* Real Product Inspiration Credits (Assignment Mandate) */}` titled `"Inspired by Real Observability Platforms"`, subtitle `"Referenced from Product Hunt and Antler ecosystem platforms to ground our assumptions in production systems."`, plus 5 cards (Middleware, OpenObserve, Dash0 & OTelBin, Proxyman, BugBase).
3. **`my-app/app/page.js:278`** — Footer label: `"· Tech Week Sprint Milestone"`.
4. **`my-app/app/login/page.js:102-108`** — Comment `{/* Quick Demo Preset Switcher for Evaluator */}` and visible UI heading `"EVALUATOR QUICK-FILL:"` with `"DEMO"` badge.
5. **`my-app/context/ObservatoryContext.jsx:44`** — Code comment `// Mutate process threat risk dynamically (for viva / interactive live demo)` backing `updateAppRisk` and the `"Toggle Risk Level"` button in `InspectorPanel.jsx:147-153`.
6. **Hardcoded Demo Path Tags (`app/page.js:47,55`, `data/mockData.js:27,36`, `SolarCanvas.jsx:90,142,314,385,411`, `settings/page.js:160`):** References to `..../youtube` and `...../apps/downloads` carried over from earlier static mockups.
7. **Prompt Battle Check:** Search across `my-app/app`, `components`, `context`, `data`, `lib`, and markdown files confirmed **0 literal occurrences** of `"Prompt Battle"` in the frontend codebase; the competition/assignment framing appears solely as `"Tech Week Sprint"`, `"Graded Milestone"`, `"Evaluator"`, `"viva"`, and `"Assignment Mandate"`.
8. **Assignment Docs in Repo:** `my-app/.md files/` and `my-app/` contain `PRODUCT-ASSUMPTIONS.md`, `WIREFRAME.md`, `DESIGN-SYSTEM.md`, `README.md`, and `AGENTS.md` authored specifically for the Tech Week Sprint rubric.

---

## 8. Unnecessarily Complicated or Redundant Frontend Elements

1. **Duplicate Selection Surfaces (`NodeFloatCard.jsx` + `InspectorPanel.jsx`):** `selectNode()` in `ObservatoryContext.jsx:24-29` immediately sets `selectedNode` AND `isInspectorOpen = true`. Consequently, clicking any node opens both `NodeFloatCard` (floating top-right over the canvas) and `InspectorPanel` (right drawer) at the same time — displaying redundant CPU/RAM/Risk fields simultaneously.
2. **Broken / Disconnected Global Controls:**
   - `Navbar.jsx` & `Settings` toggle `isSimulating` (`Pause Orbit` / `Resume Orbit`), yet `SolarCanvas.jsx` has no orbital animation — it only stops random CPU jitter in `SystemPulse.jsx`.
   - `Settings` toggles `visibleLayers` (`[1,2,3,4]`), which neither `SolarCanvas` nor `ProcessList` reads.
   - `Settings` has a `Sampling Refresh Cadence` dropdown (`50ms`–`1000ms`) stored only in local component state (`useState('100ms')`), disconnected from everything else.
   - `InspectorPanel` has a local `isPaused` button that only drops `TelemetryChart` load to `1.2` without affecting any real or simulated process state.
3. **Auth Theatre (`/login`, `/register`, `/profile`):** Since the product is a local single-machine Windows telemetry monitor running on `localhost`, multi-department enterprise RBAC forms (`Threat Response Division`, `Hardware TPM v2.0`, `Badge ID`) add friction and misrepresent what the tool actually is.
4. **Disconnected `SolarCanvas.jsx` Hardcoding:** Instead of computing concentric rings directly from live/normalized telemetry data (like the backend's `assembly.js`), `SolarCanvas.jsx` mixes direct hardcoded arrays (`ring1Raw`, `ring2Raw`, `ring3Raw`) with partial lookups (`apps.find(...)`).
