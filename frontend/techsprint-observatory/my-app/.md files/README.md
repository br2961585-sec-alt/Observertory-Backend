# Observatory // System Telemetry & Kernel HUD

> **Tech Week Sprint — 25-Marks Graded Milestone Assignment**  
> **Team:** Student 1 (Lead Systems Architect / Frontend Lead) & Student 2 (UI/UX Designer & State Engine Specialist)  
> **Stack:** Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Lucide React · Zero External Backend  
> **Aesthetic:** Nothing OS 2.0 Neo-Brutalism (`#f4f4f6`, `#111111`, `#ff4d00`) + Concentric Sunburst Visualizer

---

## 1. Executive Summary & Vision

**Observatory** is an ultra-fast, zero-backend kernel and process telemetry monitor designed for systems engineers, site reliability teams, and security analysts. Inspired by modern developer platforms like **OpenObserve**, **Middleware**, and **Dash0**, Observatory replaces clunky, tabular process lists with an interactive **concentric radial sunburst visualizer** that renders memory footprint, CPU utilization, thread hierarchies, and IPC socket descriptors in real time.

All operational telemetry is managed through pure client-side **React 19 Context**, ensuring zero external network dependencies, deterministic testability, instant responsiveness, and full compliance with academic security sandboxes.

---

## 2. Industry Inspirations & Architectural Mapping

| Platform | Core Inspiration | How It Is Implemented in Observatory |
|---|---|---|
| **OpenObserve** | Ultra-lean, low-overhead metric & log indexing | `LogStream.jsx` terminal logs with real-time autoscroll and instantaneous search filtering without heavy database overhead. |
| **Middleware** | Unified full-stack observability across tiers | 4-tier radial classification (Kernel Core, System Daemons, Middleware/Runtimes, User Space) modeled in `mockData.js`. |
| **Dash0** | OpenTelemetry-native visual aesthetics | High-contrast sparklines (`TelemetryChart.jsx`) built with zero-dependency pure SVG paths and responsive viewport scaling. |
| **Proxyman** | Surgical inspector drawer for deep debugging | `InspectorPanel.jsx` sliding drawer featuring live process control (Pause, Restart, Terminate PID) and parameter tables. |
| **BugBase** | Risk scoring & role-based clearance badges | `UserContext.jsx` with Level 1 (Read-Only) to Level 4 (Root/Kernel) security clearances and active audit trail tracking. |

---

## 3. High-Level Architecture

```
[ User Browser / Viewport ]
       │
       ▼
┌────────────────────────────────────────────────────────────────────────┐
│                          Next.js App Router                            │
│  ├── / (Landing Showcase)        ├── /details/[id] (Process Deep-Dive) │
│  ├── /login (Analyst Auth)       ├── /profile (Clearance & Roles)      │
│  ├── /register (Provisioning)    └── /settings (Telemetry Filters)     │
│  └── /dashboard (Master Observatory HUD)                               │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│                         React Context Layer                            │
│  ├── UserContext.jsx          -> Analyst session, clearance, audit log │
│  └── ObservatoryContext.jsx   -> Telemetry ticks, PID actions, layers  │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
                                   ▼
┌────────────────────────────────────────────────────────────────────────┐
│                       Deterministic Mock Engine                        │
│  └── mockData.js              -> 4 Tiers, 8 Process Nodes, Metrics,   │
│                                  Diagnostic Logs, Hardware Telemetry   │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Design System & Visual Hierarchy

The application follows the **Nothing OS 2.0 / Neo-Brutalist** design language:
- **Primary Canvas Base:** `#f4f4f6` with a precision dot-grid pattern (`radial-gradient(#d1d1d6 1px, transparent 1px)` at `24px` pitch).
- **Ink & Structure:** `#111111` for high-contrast borders (`border-2 border-black`), sharp corners (`rounded-none` or `rounded-sm`), and offset drop shadows (`shadow-[3px_3px_0px_0px_#111111]`).
- **Energy Accent:** `#ff4d00` (Nothing Orange) for live status beacons, selected sector highlights, core radiant glow, and critical risk flags.
- **Typography:** `Plus Jakarta Sans` for clean, legible structural UI; `JetBrains Mono` for PIDs, hex addresses, system calls, and terminal logs.

---

## 5. Repository Structure

```
skill-lab-observatory/
├── my-app/                                  # Primary Next.js Application
│   ├── app/                                 # App Router Routes & Pages
│   │   ├── layout.js                        # Root Layout with Font & Context Providers
│   │   ├── globals.css                      # Design Tokens, Dot-Grid, Resets
│   │   ├── page.js                          # / (Landing Page)
│   │   ├── login/page.js                    # /login (Analyst Authentication)
│   │   ├── register/page.js                 # /register (Clearance Provisioning)
│   │   ├── dashboard/page.js                # /dashboard (Master Observatory HUD)
│   │   ├── details/[id]/page.js             # /details/[id] (Dynamic Deep-Dive)
│   │   ├── profile/page.js                  # /profile (Analyst Identity & Roles)
│   │   └── settings/page.js                 # /settings (Telemetry Configuration)
│   │
│   ├── components/
│   │   ├── ui/                              # 9 Reusable Primitive Components
│   │   │   ├── Button.jsx                   # Neo-brutalist buttons (primary, outline, danger)
│   │   │   ├── Card.jsx                     # Offset-shadow cards (default, accent, terminal)
│   │   │   ├── Badge.jsx                    # Status pills (nominal, warning, critical, mono)
│   │   │   ├── Input.jsx                    # Monospace text inputs & search boxes
│   │   │   ├── Dropdown.jsx                 # Filter select dropdowns
│   │   │   ├── Modal.jsx                    # Accessible modal dialogs with backdrop blur
│   │   │   ├── Table.jsx                    # Process & descriptor data tables
│   │   │   ├── LoadingState.jsx             # Radial scanline loading indicator
│   │   │   └── EmptyState.jsx               # Zero-data fallback component
│   │   │
│   │   ├── layout/                          # App Shell Components
│   │   │   ├── Navbar.jsx                   # Sticky brand nav with live telemetry clock
│   │   │   ├── Sidebar.jsx                  # Left dock containing pulse meters & process list
│   │   │   └── AppShell.jsx                 # Responsive grid wrapper
│   │   │
│   │   └── observatory/                     # Feature Domain Components
│   │       ├── SolarCanvas.jsx              # Concentric radial sunburst visualizer (SVG)
│   │       ├── SystemPulse.jsx              # CPU / RAM / Queue load meters
│   │       ├── ProcessList.jsx              # Searchable process hierarchy with tier filters
│   │       ├── InspectorPanel.jsx           # Sliding right-side drawer with PID controls
│   │       ├── TelemetryChart.jsx           # Pure SVG time-series sparkline
│   │       ├── LogStream.jsx                # Monospace autoscrolling terminal logs
│   │       └── NodeFloatCard.jsx            # Floating HUD overlay on node hover/selection
│   │
│   ├── context/
│   │   ├── ObservatoryContext.jsx           # Telemetry state, PID dispatchers, simulation tick
│   │   └── UserContext.jsx                  # Analyst authentication, clearance levels, audit log
│   │
│   ├── data/
│   │   └── mockData.js                      # 4-tier process data, logs, hardware specs
│   │
│   ├── lib/
│   │   └── utils.js                         # Polar coordinates, arc generators, byte formatters
│   │
│   └── package.json                         # Dependencies & npm scripts
│
├── DESIGN-SYSTEM.md                         # Phase 3: Comprehensive Design Tokens & Components
├── PRODUCT-ASSUMPTIONS.md                   # Phase 1: Answers to All 8 Milestone Questions
├── WIREFRAME.md                             # Phase 2: Screen Wireframes & User Journey Flows
└── README.md                                # Master Project Documentation & Rubric Alignment
```

---

## 6. Getting Started & Local Setup

### Prerequisites
- Node.js `18.18+` or `20+`
- npm `9+` (or pnpm / yarn)

### Installation & Execution
```bash
# 1. Clone the repository
git clone https://github.com/dhanushach07/trial-reference.git
cd skill-lab-observatory/my-app

# 2. Install dependencies (purely lucide-react + next/react/tailwind)
npm install

# 3. Start the local development server
npm run dev

# 4. Open in browser
# Navigate to http://localhost:3000
```

### Production Build & Linting Verification
```bash
# Verify type safety, React 19 compiler purity, and build output
npm run build

# Run code linter
npm run lint
```

---

## 7. Mandatory Routes & Page Capabilities

| Route | Page Title | Key Capabilities & Features |
|---|---|---|
| `/` | **Landing Page** | System overview, 4-tier memory cards, feature showcase, and links to authenticate or launch. |
| `/login` | **Analyst Login** | Badge ID & access token authentication, quick-fill demo buttons for Lead Analyst / Security Auditor. |
| `/register` | **Clearance Provisioning** | Multi-step form to provision new analyst callsigns, assign security tiers, and enroll system nodes. |
| `/dashboard` | **Observatory HUD** | Interactive concentric sunburst, System Pulse meters, searchable process tree, and sliding Inspector Panel with PID action triggers. |
| `/details/[id]` | **Process Deep-Dive** | Dynamic route reading PID; displays virtual memory, file descriptors, pure SVG sparklines, and diagnostic logs. |
| `/profile` | **Analyst Profile** | View active badge callsign, switch role clearance (Level 1 to Level 4), and inspect the 5 most recent security audit trail logs. |
| `/settings` | **Telemetry Settings** | Adjust telemetry poll frequency (500ms to 5,000ms), toggle tier ring visibility (Kernel, Daemons, Middleware, User), and adjust HUD behavior. |

---

## 8. GitHub Issue Tracker Plan

The project was executed through an ordered, 11-phase milestone plan tracked via issues:

| Issue # | Milestone / Task Title | Phase | Assignee | Priority | Status |
|---|---|---|---|---|---|
| **#1** | Product Assumptions & Domain Scope | Phase 1 | Student 1 | High | Closed |
| **#2** | Wireframes & User Flow Architecture | Phase 2 | Student 2 | High | Closed |
| **#3** | Nothing OS Design System & UI Tokens | Phase 3 | Student 2 | Critical | Closed |
| **#4** | Team Collaboration Matrix & Tracker Setup | Phase 4 | Student 1 & 2 | Medium | Closed |
| **#5** | Next.js 16 Project Scaffold & Dependencies | Phase 5 | Student 1 | Critical | Closed |
| **#6** | Reusable UI Component Catalog (9 Primitives) | Phase 7 | Student 2 | High | Closed |
| **#7** | React Context Layer & Deterministic Mock Data | Phase 8 & 9 | Student 1 | Critical | Closed |
| **#8** | Core Observatory Visualizer (Solar Canvas) | Phase 7 | Student 1 | Critical | Closed |
| **#9** | Sliding Inspector Panel & SVG Sparklines | Phase 7 | Student 2 | High | Closed |
| **#10** | Route Implementation (All 7 Mandatory Pages) | Phase 6 | Student 1 & 2 | Critical | Closed |
| **#11** | End-to-End Build Verification & Git Cleanup | Phase 10 | Student 1 | High | Closed |

---

## 9. Team Collaboration & Task Division Matrix

In accordance with the 2-student project allocation guidelines:

| Domain / Responsibility | Student 1 (Lead Systems Architect) | Student 2 (UI/UX Designer & State Engine) |
|---|---|---|
| **Architectural Planning** | System architecture, Next.js App Router routing, `PRODUCT-ASSUMPTIONS.md`. | Wireframe creation, user flow diagrams, `WIREFRAME.md`. |
| **Design System & Primitives** | Theme configuration, CSS variables, `globals.css` dot-grid integration. | Component implementation (`Button`, `Card`, `Badge`, `Input`, `Dropdown`, `Modal`, `Table`, `LoadingState`, `EmptyState`), `DESIGN-SYSTEM.md`. |
| **Observatory Visualizer** | Mathematical arc geometry (`lib/utils.js`), concentric SVG sector rendering, `SolarCanvas.jsx`. | Mini HUD overlay (`NodeFloatCard.jsx`), UI layout styling, and CSS hover transitions. |
| **Data & State Management** | `data/mockData.js` telemetry generation, `ObservatoryContext.jsx` simulation ticker & PID controls. | `UserContext.jsx` role switching, authentication simulation, and session persistence. |
| **Pages & Assembly** | `/dashboard` assembly, `/details/[id]` dynamic deep-dive, `/settings` config. | `/` landing page, `/login`, `/register`, `/profile` security clearance screen. |
| **Verification & Quality** | Webpack build stability, React 19 compiler purity, production build testing (`npm run build`). | Cross-browser responsive checks, UX accessibility audits, and documentation formatting. |

---

## 10. Verification & Quality Checklist

- [x] **Zero External Backend:** Zero network requests required; works offline.
- [x] **React 19 Purity Compliant:** No un-memoized `Math.random()` during render; deterministic sine wave sparklines.
- [x] **Next.js App Router:** All 7 mandatory routes render cleanly with zero 404 or SSR hydration errors.
- [x] **Visual Parity:** Matches Nothing OS 2.0 Neo-Brutalist HUD aesthetics and dhanush-1 concentric sunburst geometry.
- [x] **All Phase Deliverables Present:**
  - `PRODUCT-ASSUMPTIONS.md` (Phase 1)
  - `WIREFRAME.md` (Phase 2)
  - `DESIGN-SYSTEM.md` (Phase 3)
  - `README.md` (Phases 4, 5, 6, 7, 8, 9, 10)

