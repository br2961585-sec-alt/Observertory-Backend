# Observatory // UI Design System Specification

> **Document Purpose:** Fulfills Phase 3 (UI Design System) of the Tech Week Sprint Graded Milestone.  
> **Aesthetic Philosophy:** Nothing OS Industrial / Neo-Brutalist Telemetry Console. Characterized by high-contrast ink-black outlines, tactile physical buttons with offset drop shadows, precise monospace data telemetry readouts, and vivid industrial safety orange accents.

---

## 1. Color Palette

The color system is rooted in the Nothing OS industrial hardware visual identity, designed for clear readability of critical system states and low eye fatigue.

| Token Name | Hex Code | Swatch & Usage |
|---|---|---|
| **Background (Canvas)** | `#F4F4F6` | Clean neutral industrial matte off-white background |
| **Card / Surface** | `#FFFFFF` | High-contrast opaque white cards with 2px borders |
| **Primary (Structure / Ink)** | `#111111` | Deep pitch black for borders (`2px solid`), bold headings, and drop shadows (`3px 3px 0 #111`) |
| **Secondary (Muted / Track)** | `#525866` | Subtle gray for path subtexts, neutral badges, and track guidelines |
| **Accent (Industrial Orange)** | `#FF4D00` | Signature Nothing OS vivid safety orange for active telemetry, key CTAs, and active nodes |
| **Accent Secondary** | `#F46A1F` | Warm amber-orange used for radial sector highlights and focus hero states |
| **Success / Optimal** | `#10B981` | Emerald green for healthy daemon states, active sockets, and optimal security score |
| **Warning / Elevated** | `#F59E0B` | Amber-gold for medium risk alerts and unverified scripts |
| **Error / Critical** | `#EF4444` | High-contrast crimson for failed tasks, high-risk processes, and terminate actions |

---

## 2. Typography Hierarchy

The typographic system pairs an ultra-clean contemporary geometric sans-serif for interface prose with an engineered industrial monospace for numerical telemetry, PIDs, memory addresses, and terminal logs.

| Hierarchy Level | Font Family | Size / Weight | Line Height | Tracking | Usage |
|---|---|---|---|---|---|
| **Display H1** | `Plus Jakarta Sans` | 32px / 800 (Extra Bold) | 1.2 | -0.02em | Hero headline on landing page |
| **Section H2** | `Plus Jakarta Sans` | 24px / 700 (Bold) | 1.25 | -0.01em | Dashboard view titles, main section headers |
| **Card Title H3** | `Plus Jakarta Sans` | 14px / 800 (Extra Bold) | 1.3 | +0.04em | Uppercase card headers, panel captions |
| **Body (Default)** | `Plus Jakarta Sans` | 14px / 500 (Medium) | 1.5 | normal | Explanatory descriptions, documentation, inputs |
| **Monospace Head** | `JetBrains Mono` | 13px / 800 (Extra Bold) | 1.2 | +0.06em | Table headers, PID badges, system metrics |
| **Telemetry Data** | `JetBrains Mono` | 11px / 600 (Semi-Bold) | 1.4 | +0.02em | Memory allocations, socket IPs, terminal logs |
| **Button Text** | `Plus Jakarta Sans` | 12px / 700 (Bold) | 1.0 | +0.02em | Action triggers, rounded-full pill buttons |
| **Small / Micro Tag** | `JetBrains Mono` | 10px / 700 (Bold) | 1.2 | +0.08em | Status indicators, version chips (`v3.2`) |

---

## 3. Physical UI Design Tokens

* **Border Standard**: `2px solid #111111` across all containers, inputs, buttons, and cards.
* **Drop Shadow Token**: `shadow-[3px_3px_0px_#111111]` or `shadow-[4px_4px_0px_#111111]` (pure flat neo-brutalist offset shadow; no blur radius).
* **Tactile Button Press**: On `:active`, element translates `translate(2px, 2px)` and shadow disappears to `0px 0px 0px`, simulating a physical hardware switch click.
* **Canvas Texture**: Radial dot grid pattern (`radial-gradient(#d1d5db 1px, transparent 1px) 20px 20px`) applied on the background of the visualizer canvas.

---

## 4. Reusable UI Components Library

The following 11 components are built in modular isolation within `components/ui/` and `components/layout/` to satisfy Phase 7 of the project requirements:

### 1. `Button` (`components/ui/Button.jsx`)
* **Variants**: `primary` (`#ff4d00` orange), `secondary` (clean white), `dark` (`#111111` black), `outline`, `danger` (red), `ghost`.
* **Sizes**: `sm` (compact 28px pill), `md` (standard 36px pill), `lg` (prominent CTA), `icon` (circular 32px button).
* **Behavior**: Fully accessible, supports left icons, disabled states, and tactile active-press translations.

### 2. `Card` (`components/ui/Card.jsx`)
* **Variants**: `default` (white with 4px shadow), `elevated` (6px shadow), `dotgrid` (textured canvas card), `tinted` (orange accent outline).
* **Features**: Slot for title, subtitle, status badge, action triggers, and optional left hardware icon.

### 3. `Badge` (`components/ui/Badge.jsx`)
* **Variants**: `critical`, `high`, `medium`, `low`, `optimal`, `system`, `dark`, `neutral`.
* **Features**: Uppercase monospace styling with optional animated ping dot indicator for real-time telemetry streaming.

### 4. `Input` (`components/ui/Input.jsx`)
* **Features**: Monospace or sans text, 2px solid border, focus glow in accent orange (`#ff4d00`), left icon slot (e.g., search magnifier), error messages, and helper text.

### 5. `Dropdown` (`components/ui/Dropdown.jsx`)
* **Features**: Custom neo-brutalist select menu with styled chevron arrow, keyboard accessible, supporting both scalar arrays and structured `{ value, label }` arrays.

### 6. `Modal` (`components/ui/Modal.jsx`)
* **Features**: Accessible dialog overlay with darkened backdrop (`#111111/70`), Esc key handler, header with title and close button, scrollable body, and action footer.

### 7. `Table` (`components/ui/Table.jsx`)
* **Features**: High-contrast black header, monospace columns, zebra row striping, row hover states, and interactive `onRowClick` handler for process inspection.

### 8. `LoadingState` (`components/ui/LoadingState.jsx`)
* **Features**: Animated bouncing telemetry node, pulsing status radar, and industrial progress bar for telemetry sync transitions.

### 9. `EmptyState` (`components/ui/EmptyState.jsx`)
* **Features**: Textured dot-grid placeholder with icon, uppercase title, description, and optional action CTA for empty search or filter states.

### 10. `Navbar` (`components/layout/Navbar.jsx`)
* **Features**: Brand chip (`OBSERVATORY // OS`), live status indicator pulse, simulation toggle button, analyst clearance badge, and route navigation.

### 11. `Sidebar` (`components/layout/Sidebar.jsx`)
* **Features**: Live CPU/RAM meter gauges, queue throughput velocity, search input, and process tree hierarchy.

