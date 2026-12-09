# Observatory — UI Renovation Summary

**Branch:** `dhanush-v1.2`  
**Scope:** UI renovation, dark mode implementation, assignment cleanup, and layout simplification while retaining existing `ObservatoryContext` data connections.

---

## 1. Content & Route Cleanup
- **Landing page (`my-app/app/page.js`)**: Removed all TechSprint, Graded Milestone, and "Inspired by Real Observability Platforms" sections, along with `/login` CTA links. Replaced with concise product copy focused on 4-ring filesystem mapping and process diagnostics.
- **Removed obsolete routes & dead code**:
  - Deleted `my-app/app/login/`
  - Deleted `my-app/app/register/`
  - Deleted `my-app/app/profile/` (replaced by `/status`)
  - Deleted `my-app/context/UserContext.jsx`
  - Deleted `my-app/components/observatory/NodeFloatCard.jsx` (eliminated overlapping HUD duplication alongside `InspectorPanel`)
- **Converted `/profile` → `/status` (`my-app/app/status/page.js`)**: Replaced fake analyst credentials, TPM hardware token theater, and static audit logs with real host workstation, compute/workload summaries, protection state, and hardware interface tables from `ObservatoryContext`.

## 2. Dark Mode Architecture
- **Theme Token System (`my-app/app/globals.css`)**: Added semantic CSS custom properties for Light (preserved `#f4f4f6` / `#ffffff` / `#111111` / `#ff4d00` Nothing OS aesthetic) and Dark (`[data-theme="dark"]` Obsidian Radar palette: `#0a0e14` background, `#111822` surfaces, `#16202e` inputs, `#e2eaf4` text, `#2b3b4e` borders, `#ff5714` accent, and radar canvas variables).
- **Theme Persistence & System Preference (`my-app/context/ObservatoryContext.jsx` & `my-app/app/layout.js`)**:
  - Persists user choice in `localStorage` (`observatory-theme`).
  - Defaults to `prefers-color-scheme` on first visit and listens for OS theme changes when no user override is saved.
  - Inline `<head>` script sets `document.documentElement.dataset.theme` before first paint to prevent light-mode flash on reload.
- **Accessible Controls**: Theme toggle button added in `Navbar.jsx`, plus Light / Dark / Match System selector in `my-app/app/settings/page.js`.

## 3. Visual Identity, Simplification & Responsiveness
- **UI Primitives (`my-app/components/ui/*.jsx`)**: Updated `Badge`, `Button`, `Card`, `Dropdown`, `EmptyState`, `Input`, `LoadingState`, `Modal`, and `Table` to consume theme CSS variables consistently.
- **Navigation (`my-app/components/layout/Navbar.jsx`, `Sidebar.jsx`, `AppShell.jsx`)**:
  - Removed hardcoded `v3.2` chip and `Analyst Login` / `Analyst` links.
  - Simplified top routes to `Overview`, `Dashboard`, `Status`, `Settings` with compact mobile icon layout.
  - Made `AppShell` and `InspectorPanel` responsive on viewports `< md` (scrollable stacked layout on small screens, overlay inspector drawer on mobile).
- **Dashboard & Charts (`SolarCanvas.jsx`, `SystemPulse.jsx`, `ProcessList.jsx`, `InspectorPanel.jsx`, `TelemetryChart.jsx`, `LogStream.jsx`, `details/[id]/page.js`)**:
  - Wired `visibleLayers` filtering into both `SolarCanvas.jsx` and `ProcessList.jsx`.
  - Updated SVG sunburst (`SolarCanvas.jsx`) and sparkline (`TelemetryChart.jsx`) to render cleanly using theme tokens in both light and dark modes.
## 4. OS Core Hierarchical Radial Chart & Telemetry Bridge
- **Telemetry API Bridge ([`my-app/app/api/telemetry/route.js`](file:///c:/Users/dhanu/OneDrive/Desktop/skill-lab-observatory/my-app/app/api/telemetry/route.js))**: Reads `collector.json` from `OBSERVATORY_COLLECTOR_PATH`, `observatory-backend/collector.json`, or `observatory-backend-backup/collector.json`, returning real host data (`meta`, `skeleton`, `file_summary`, `apps`) and freshness status without fabricated values.
- **Hierarchical Radial Visualization ([`my-app/components/observatory/SolarCanvas.jsx`](file:///c:/Users/dhanu/OneDrive/Desktop/skill-lab-observatory/my-app/components/observatory/SolarCanvas.jsx))**:
  - Strictly monochromatic grey palette across both light and dark modes with neutral white/grey soft glow highlights.
  - Builds a multi-level parent-child tree directly from real `collector.json` data (`OS Core`, `Drive Space`, `User Space` → directories/vendors → individual applications).
  - Upright curved `<textPath>` arc labels + radial spoke labels in dense single-level expansions + curved inter-ring gap labels.
  - Smooth 60fps outward hover expansion (`requestAnimationFrame`), hierarchical drill-down with parent-level center core & breadcrumb back navigation, live partial-match search that auto-expands parent layers and highlights the match, compact hover tooltips, and detailed dismissible click popups showing real PID, path, microphone, webcam, and folder-reach telemetry.

