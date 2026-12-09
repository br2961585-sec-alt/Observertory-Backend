# Observatory — UI/UX Wireframe & User Flow Architecture

> **Document Type:** Low-Fidelity UI Wireframes & User Journey Specification  
> **Course / Project:** Tech Week Sprint 25-Marks Graded Milestone  
> **Design Philosophy:** Nothing OS 2.0 / Neo-Brutalist HUD (Monochrome dot-grid `#f4f4f6`, `#111111`, `#ff4d00` accent)  
> **Viewport Standards:** Primary Desktop HUD (`1440x900`), Laptop/Tablet (`1024x768`), Mobile (`375x812`)

---

## 1. System Navigation & Information Architecture

```mermaid
graph TD
    A["Public Landing Page (/)"] -->|"Explore / Launch"| B["Login Page (/login)"]
    A -->|"Enroll Node"| C["Register Page (/register)"]
    B -->|"Analyst Auth Successful"| D["Observatory Dashboard (/dashboard)"]
    C -->|"Clearance Provisioned"| D
    
    D -->|"Select Sector / Process Node"| E["Sliding Inspector Panel"]
    E -->|"Deep-Dive Inspection"| F["Process Details Page (/details/[id])"]
    E -->|"Action: Pause / Restart / Kill"| D
    
    D -->|"Top Nav: Profile"| G["Analyst Profile (/profile)"]
    D -->|"Top Nav: Settings"| H["Telemetry Settings (/settings)"]
    
    G -->|"Switch Role Clearance"| D
    H -->|"Toggle Layer / Frequency"| D
```

---

## 2. Low-Fidelity Screen Wireframes

### 2.1 Landing Page (`/`)
```
+-------------------------------------------------------------------------------+
| [O] OBSERVATORY // HUD v2.4    [Overview] [Architecture] [Nodes]   [LOG IN] [>] |
+-------------------------------------------------------------------------------+
|                                                                               |
|   [RADIAL TELEMETRY SYSTEM]                                                   |
|   Real-Time Operating System Observatory                                      |
|                                                                               |
|   Zero-backend, low-overhead visualizer for kernel processes,                |
|   memory sectors, and IPC sockets inspired by Nothing OS & OpenObserve.      |
|                                                                               |
|   [ LAUNCH OBSERVATORY ]    [ VIEW REPO / DOCS ]                              |
|                                                                               |
|   +-----------------------+ +-----------------------+ +---------------------+ |
|   | 01. KERNEL LAYER      | | 02. SYSTEM SERVICES   | | 03. USER SPACE      | |
|   | Ring 0 Core processes | | Daemons, IPC, Drivers | | Apps, Electron, V8  | |
|   | 1,024 MB RAM / 4 PIDs | | 2,450 MB RAM / 8 PIDs | | 5,120 MB RAM / 12 P | |
|   +-----------------------+ +-----------------------+ +---------------------+ |
|                                                                               |
|   +-------------------------------------------------------------------------+ |
|   | SYSTEM CAPABILITIES & INSPIRATIONS                                      | |
|   | - Concentric Solar Radial Sunburst (dhanush-1 geometry)                 | |
|   | - High-contrast Neo-Brutalist UI & Monospace HUD (jeevan-project)       | |
|   | - Zero Backend / Deterministic React Context Telemetry                  | |
|   +-------------------------------------------------------------------------+ |
+-------------------------------------------------------------------------------+
```

---

### 2.2 Analyst Authentication (`/login`) & Clearance Provisioning (`/register`)
```
+-------------------------------------------------------------------------------+
| [O] OBSERVATORY // HUD v2.4                                       [<- Back]   |
+-------------------------------------------------------------------------------+
|                                                                               |
|                        +-----------------------------+                        |
|                        | [!] SECURITY CLEARANCE AUTH |                        |
|                        | Enter analyst credentials   |                        |
|                        |                             |                        |
|                        | CALLSIGN / BADGE ID         |                        |
|                        | [ OP-4091                 ] |                        |
|                        |                             |                        |
|                        | ACCESS TOKEN                |                        |
|                        | [ ••••••••••••••••••••••• ] |                        |
|                        |                             |                        |
|                        | [ AUTHENTICATE & ENTER ]    |                        |
|                        |                             |                        |
|                        | QUICK FILL DEMO PROFILES:   |                        |
|                        | [Lead Analyst] [Sec Auditor]|                        |
|                        +-----------------------------+                        |
|                                                                               |
+-------------------------------------------------------------------------------+
```

---

### 2.3 Master Observatory Dashboard (`/dashboard`)
```
+-------------------------------------------------------------------------------+
| [O] OBSERVATORY  [LIVE: 1,000ms]    [Dashboard] [Profile] [Settings]  [OP-4091] |
+-------------------------------------------------------------------------------+
| [SIDEBAR: 320px]           | [CENTRAL SOLAR CANVAS: Flex 1]                   |
| SYSTEM PULSE               |                                                  |
| CPU [||||||||||.....] 42%  |             . - ~ ~ ~ - .                        |
| RAM [||||||||||||||.] 78%  |         . '     RING 3    ' .                    |
| Q-DEPTH: 14 pkts           |       /     . - ~ ~ ~ - .     \                  |
|                            |      /    /    RING 2     \    \                 |
| ACTIVE PROCESS TREE        |     |    |   . - ~ - .     |    |                |
| [Search PID / Name     ]   |     |    |  /  CORE   \    |    |                |
| [Filter: All Tiers    v]   |     |    |  | KERNEL  |    |    |                |
|                            |     |    |  \  (RING0)/    |    |                |
| > [PID 101] systemd (SYS)  |     |    |   ' - ~ - '     |    |                |
| > [PID 240] containerd (CR)|      \    \   RING 1      /    /                 |
| * [PID 412] chrome-v8 (USR)|       \     ' - ~ ~ ~ - '     /                  |
| > [PID 519] postgresql (DB)|         ' .             . '                      |
|                            |             ' - ~ ~ ~ - '                        |
| [ + SIMULATE TELEMETRY ]   | [Selected: PID 412 - chrome-v8] [Zoom: 1.0x]     |
| [ ! INJECT KERNEL BURST]   |                                                  |
+----------------------------+--------------------------------------------------+
                             | [INSPECTOR PANEL: Slides from Right (420px)]     |
                             | [X] PID 412 // chrome-v8.exe [STATUS: ACTIVE]    |
                             | TIER: USER SPACE | MEMORY: 1,840 MB | CPU: 24.2% |
                             | ------------------------------------------------ |
                             | TELEMETRY SPARKLINE (Pure SVG)                   |
                             |  /\    /\  /\                                    |
                             | /  \__/  \/  \___ (10s Activity History)         |
                             | ------------------------------------------------ |
                             | LIVE KERNEL LOG STREAM                           |
                             | [03:42:01] IPC socket alloc 0x7fff89             |
                             | [03:42:03] GC cycle invoked (42ms)               |
                             | ------------------------------------------------ |
                             | CONTROLS: [PAUSE] [RESTART] [TERMINATE PID]      |
                             | [ DEEP INSPECT -> /details/412 ]                 |
                             +--------------------------------------------------+
```

---

### 2.4 Process Deep-Dive (`/details/[id]`)
```
+-------------------------------------------------------------------------------+
| [O] OBSERVATORY  [<- Return to Dashboard]                   [EXPORT AUDIT DUMP]
+-------------------------------------------------------------------------------+
| PROCESS NODE: PID 412 // chrome-v8 [USER_SPACE]            [HEALTH: NOMINAL]  |
+-------------------------------------------------------------------------------+
| [HARDWARE TELEMETRY]         | [ACTIVE THREADS & FILE DESCRIPTORS]            |
| - Virtual Memory: 1,840 MB   | FD#  TYPE     TARGET              STATE        |
| - Resident Set Size: 820 MB  | 03   SOCKET   127.0.0.1:9222      ESTABLISHED  |
| - System Calls/sec: 1,420    | 04   PIPE     stdout_pipe_412     OPEN         |
| - Thread Pool: 18 active     | 08   INODE    /var/cache/v8.bin   LOCKED       |
+------------------------------+------------------------------------------------+
| [DETAILED TIME-SERIES LOAD SPARKLINE]                                         |
| 100% |                                                                        |
|  50% |       /\        /\__/\                                                 |
|   0% | _____/  \______/      \_________________________________               |
|      00:00        00:15        00:30        00:45        01:00                |
+-------------------------------------------------------------------------------+
| [DIAGNOSTIC RUNTIME LOGS]                                                     |
| [11:42:01.012] Thread #4 spawned for WebAssembly JIT compile                 |
| [11:42:01.409] TLS handshake complete with remote upstream                    |
+-------------------------------------------------------------------------------+
```

---

### 2.5 Security Clearance & Analyst Profile (`/profile`)
```
+-------------------------------------------------------------------------------+
| [O] OBSERVATORY                                        [Dashboard] [Settings] |
+-------------------------------------------------------------------------------+
| ANALYST IDENTIFICATION PROFILE                                                |
|                                                                               |
| CALLSIGN: Dhanush (Lead Systems Architect)   BADGE: OP-4091                   |
| CLEARANCE TIER: LEVEL 4 (ROOT / KERNEL PRIVILEGES)                            |
| ACTIVE SESSION: 02h 45m | AUDIT LOG SIGNATURE: SHA-256: 7f8a...9c2e           |
|                                                                               |
| [SWITCH ACTIVE ROLE]                                                          |
| ( ) Level 1: Read-Only Telemetry Viewer                                       |
| ( ) Level 2: User Space Operator (Kill user processes only)                   |
| (*) Level 4: Kernel Operations Administrator (Full Ring 0 Control)            |
|                                                                               |
| SECURITY AUDIT TRAIL (LAST 5 ACTIONS)                                         |
| - [03:41:20] PID 412 Terminate command issued -> SUCCESS                      |
| - [03:38:15] Telemetry poll cadence switched to 1,000ms                       |
| - [03:30:00] Authenticated via Badge OP-4091                                  |
+-------------------------------------------------------------------------------+
```

---

### 2.6 Telemetry Configuration & Settings (`/settings`)
```
+-------------------------------------------------------------------------------+
| [O] OBSERVATORY                                        [Dashboard] [Profile]  |
+-------------------------------------------------------------------------------+
| SYSTEM TELEMETRY CONFIGURATION                                                |
|                                                                               |
| [1] SAMPLING CADENCE                                                          |
| Frequency: [ 1,000ms (Real-Time)   v ]                                        |
|                                                                               |
| [2] OBSERVATORY RING VISIBILITY                                               |
| [x] Ring 0: Kernel Core (systemd, kthreadd, vfs)                              |
| [x] Ring 1: System Daemons (dbus, containerd, auditd)                         |
| [x] Ring 2: Middleware & Runtimes (postgresql, nodejs, redis)                 |
| [x] Ring 3: User Space Applications (chrome, vscode, slack)                   |
|                                                                               |
| [3] VISUAL ACCENTS & HUD BEHAVIOR                                             |
| [x] Concentric sector hover expansion                                         |
| [x] Monospace terminal log stream autoscroll                                  |
| [x] Soundless neo-brutalist alert flash                                       |
|                                                                               |
| [ SAVE CONFIGURATION ]    [ RESTORE FACTORY DEFAULTS ]                        |
+-------------------------------------------------------------------------------+
```

---

## 3. Component Hierarchy Breakdown

```
RootLayout (app/layout.js)
├── UserProvider (Analyst Session, Auth, Role Clearances)
└── ObservatoryProvider (Telemetry State, Simulation Loop, Action Dispatchers)
     │
     ├── AppShell (Sticky Navigation, Status Indicator, Responsive Wrapper)
     │    ├── Navbar (Brand, Telemetry Clock, Navlinks, Analyst Pill)
     │    └── Sidebar (System Pulse Meters, Live Process Tree, Filter Controls)
     │
     ├── SolarCanvas (Concentric Sunburst Radial Visualizer)
     │    ├── SvgRing (Concentric Orbit Tracks)
     │    ├── SvgSector (Dynamic Path Sectors with Hover Expansion)
     │    └── SvgCore (Kernel Core with Amber Radiant Glow)
     │
     ├── InspectorPanel (Sliding Right-Hand Modal Drawer)
     │    ├── TelemetryChart (Vector Line Graph)
     │    ├── LogStream (Virtual Scroll Monospace Terminal)
     │    └── ActionControls (Pause, Restart, Terminate PID)
     │
     └── UI Primitives (Card, Button, Badge, Input, Dropdown, Modal, Table)
```

---

## 4. Responsive Breakpoint Adaptation Matrix

| Component | Desktop (`>= 1280px`) | Tablet / Laptop (`768px - 1279px`) | Mobile (`< 768px`) |
|---|---|---|---|
| **AppShell** | 2-column split (Sidebar 320px + Canvas Flex-1) | Collapsible drawer sidebar with hamburger | Stacked vertical flow with sticky quick-nav |
| **SolarCanvas** | Fixed 560px viewBox with proportional radial arcs | Scaled 440px viewBox | Compact 320px radial view + list fallback |
| **InspectorPanel**| Fixed right drawer overlay (420px width) | Bottom sheet slide-up | Full-screen modal overlay |
| **Process Tree** | Persistent virtual table with inline metrics | Tabular summary | Monospace card cards list |

