# PRODUCT ASSUMPTIONS // OBSERVATORY OS

> **Tech Week Sprint: Graded Milestone — 25 Marks**  
> **Deliverable 1:** "What Will You Develop?" Document  
> **Team Formation:** Pair Project (Student 1 & Student 2)  
> **Inspiration Sources:** Middleware (Product Hunt), OpenObserve (Product Hunt), Dash0 (Product Hunt), Proxyman (Product Hunt), BugBase (Antler India / Cyber)

---

### 1. What product are you planning to build?

We are building **Observatory** (Project Omniview), a browser-based, spatial telemetry twin and endpoint security visualizer. Instead of displaying running host processes in a traditional flat, tabular format (like standard Windows Task Manager or Linux `top`), Observatory models the computing environment as an interactive **radial concentric disk**. The interface maps system activity across 4 hierarchical filesystem and execution tiers:

1. **System Kernel Core** (`C:\Windows\System32`) — OS executive binaries, system drivers, and real-time Defender protection.
2. **System Drive / Program Files** (`C:\Program Files`) — System-wide installed application binaries and rendering engines (e.g. Google Chrome, Microsoft Teams).
3. **User Space AppData** (`C:\Users\User\AppData`) — User-level application runtimes, code editors, communication clients, and progressive web apps (`..../youtube`).
4. **Outer User Storage** (`C:\Users\User\Downloads`) — Transient downloads, untrusted installer packages, and outbound network socket sinks.

---

### 2. What problem does it solve?

Traditional task managers and endpoint detection consoles suffer from critical design and operational shortcomings:

* **Lack of Spatial Hierarchy:** Linear process tables present disconnected lists of PIDs, obscuring the relationship between an executable binary, where it lives on disk, and what privileges it inherited.
* **Invisible Outbound Attack Surfaces:** Tabular interfaces do not visually correlate running background daemons (such as an unverified PowerShell script in System32) with the external remote IP sockets they are secretly beaconing to.
* **Cognitive Overload During Incident Triage:** Security analysts and system administrators responding to high-pressure alerts cannot instantly see memory allocation proportionality or trace parent-child lineages at a glance.

Observatory solves this by using proportional radial geometry where wedge sizes scale with memory/disk footprints, colors immediately communicate threat severity, and interactive controls allow fast process inspection and simulated remediation.

---

### 3. Who are the target users?

1. **Security Operations Center (SOC) Analysts & Incident Responders:** Technical operators who need to rapidly triage suspicious processes, detect anomalous outbound sockets, and inspect executable signatures.
2. **System Administrators & DevOps Engineers:** Operators monitoring host resource consumption, background daemon health, and memory pressure.
3. **Cybersecurity Students & Enthusiasts:** Learners who want a spatial, visual comprehension of operating system layers, filesystem boundaries, and endpoint telemetry.

---

### 4. What is the main use case?

**Rapid Endpoint Incident Triage & Threat Surface Inspection:**
A security analyst receives an elevated CPU or network anomaly alert. The analyst opens Observatory:
1. Observes the **System Pulse** meters for live CPU and RAM load spikes.
2. Inspects the **Radial Disk Visualizer**, immediately spotting an anomalous high-risk sector (`SYS / PWSH DAEMON` or `USER / DOWNLOADS`) highlighted in vivid crimson/orange.
3. Taps the node to pin the floating HUD card and expands the **Sliding Inspector Panel**.
4. Reviews the real-time load sparkline, inspecting the terminal log buffer showing outbound TCP socket attempts to an unverified IP (`194.26.29.112:8443`).
5. Executes an immediate simulated remediation action by hitting **Terminate PID (`SIGTERM`)**, halting the rogue process and reviewing the audit trail.

---

### 5. What are the core features?

1. **Radial Sunburst Telemetry Visualizer:** Multi-ring concentric SVG canvas with proportional arc sectors sized by `sizeMB`, tactile hover swells, gap-ring directory labels, and a tappable Kernel Core with dynamic amber glow feedback.
2. **Live System Pulse Monitor:** Real-time animated gauges for CPU load percentage, RAM footprint (used vs total GB), and queue throughput velocity (ops/sec).
3. **Process Tree & Search Filter:** Live search bar filtering processes by name, PID, or filesystem path with instant count badge updates.
4. **Sliding Diagnostic Inspector:** Deep-dive panel featuring real-time SVG sparkline charts, terminal log streams, command argument JSON viewer, and diagnostics traces.
5. **Interactive Process Controls:** Live simulated state mutation buttons — **Pause**, **Restart** (respawns process with fresh PID), **Terminate** (simulates `SIGTERM`), and **Toggle Threat Risk**.
6. **Outbound Socket & Network Sink Inspection:** Dedicated table mapping Process IDs to remote IPs, port numbers, protocols (HTTPS, WSS, Raw TCP), and data transferred.
7. **Analyst Profile & Role Management:** Security clearance badge identification with interactive role switching between *Lead Security Analyst*, *Incident Responder*, and *Security Auditor*.
8. **Configurable Telemetry Tiers:** Settings toggles allowing operators to selectively isolate or hide specific computing rings (Layers 1 through 4) and adjust sampling cadence.

---

### 6. What assumptions are you making about the users?

* **Familiarity with OS Concepts:** Users understand foundational computing concepts such as Process IDs (PIDs), CPU percentages, RAM allocations, and filesystem directory paths (`C:\Program Files`, `AppData`).
* **Visual Diagnostic Preference:** Users benefit more from high-contrast spatial representation than scrolling through hundreds of lines in a plain text command-line table.
* **Modern Browser Access:** Users operate modern evergreen browsers (Chrome, Edge, Firefox, Brave) capable of rendering responsive SVG graphics and hardware-accelerated CSS animations.
* **Local-First Privacy Expectation:** In a real-world deployment, telemetry should remain strictly on-device (127.0.0.1) without leaking operational statistics to untrusted third-party clouds.

---

### 7. What will be included in your MVP?

* **Full Next.js App Router Architecture:** 7 responsive page routes:
  * `/` (Product Overview & Architecture Showcase)
  * `/dashboard` (Master Observatory with System Pulse, Radial Disk, and Sliding Inspector)
  * `/details/[id]` (Dynamic Process Inspection Deep-Dive)
  * `/login` (Analyst Authentication with Evaluator Demo Quick-Fills)
  * `/register` (Clearance Provisioning Terminal)
  * `/profile` (Analyst Identity, Clearance Roles & Session Audit Trail)
  * `/settings` (Concentric Tier Visibility & Telemetry Controls)
* **Design System (Nothing OS / Neo-Brutalist Aesthetic):** Palette (`#F4F4F6`, `#111111`, `#FF4D00`), custom typography (`Plus Jakarta Sans`, `JetBrains Mono`), tactile offset shadows (`3px 3px 0 #111`), dot grid canvas texture, and 11 reusable UI components.
* **Pure React Context State Architecture:** Zero external state management libraries; state managed through `ObservatoryContext` and `UserContext` with clean unidirectional data flow.
* **Realistic High-Fidelity Mock Telemetry:** 8 rich processes, 6 hardware/storage permissions, 5 network socket sinks, and 2 endpoint protections.
* **Functional Interactivity:** Node selection, search filtering, layer toggles, process termination/restart mutations, and simulation pause/resume.

---

### 8. What will NOT be included in the MVP?

* **Native Kernel Collectors & Daemons:** No C/Rust/Go background daemons requiring root/Administrator kernel drivers, eBPF probes, or Windows ETW tracing (per assignment rule: backend/API integration is not required).
* **Live WebSocket Server Integration:** No external backend server or database socket pipe; state is simulated deterministically in React Context.
* **Real OS Process Termination:** The application operates safely in a web sandbox; pressing "Terminate" updates mock telemetry state rather than actually killing operating system processes on the host machine.
* **Multi-User Cloud Backend:** No external cloud authentication services (e.g. Supabase, Firebase, Auth0); analyst authentication is simulated locally within `UserContext`.
* **Complex 3D WebGL Shaders:** No heavy Three.js canvas or custom WebGL post-processing shaders that introduce browser lag or device instability; pure declarative SVG is used for lightweight, deterministic rendering.

