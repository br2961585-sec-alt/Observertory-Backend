# Observatory — UI Reference Implementation

This directory contains the standalone interactive reference prototype for the **Observatory 4-Tier Sunburst Privacy Radar**.

---

## 🎯 Purpose (For the Team)
This code is provided **strictly for reference** so the team can see the exact target visual styling, animation physics, and interaction design expected for the frontend dashboard.

### 🎥 Visual Demo & Motion Reference
Watch the short video demo showing the target radar look, ring highlights, and interaction dynamics:
👉 **[Watch the Sunburst Radar Reference on YouTube](https://www.youtube.com/shorts/cfytP6Eb5AM?feature=share)**

---

## 📂 File Overview

| File | Description |
| :--- | :--- |
| `start_observatory.bat` | One-click launcher starting `../acquired.py 1.5 --serve --port 8765 --open-ui` with interactive End Task & permission controls. |
| `botony.js` | D3.js (v7) rendering engine for the 4-tier radar canvas, Rings 2–4 app icons, hover permissions, and click-to-expand inspector controls. |
| `index.html` | Self-contained HTML entry point loading `../assembly.js`, `d3.v7.min.js`, and `botony.js`. |
| `style.css` | Dark-mode radar styling, SVG glow filters, slow-red location pulse, and expanded inspector card styles. |
| `d3.v7.min.js` | Bundled D3 v7 library for offline local viewing without internet/CDN dependencies. |
| `../assembly.js` | Root assembly engine mapping application paths to ring sectors and computing deterministic geometry coordinates. |

---

## 🚀 How to View Locally

Double-click **`start_observatory.bat`** (recommended) or run from the repository root:
```powershell
python acquired.py 1.5 --serve --port 8765 --open-ui
```
Then navigate to `http://127.0.0.1:8765/reference/` to inspect running apps, hover for Camera/Mic/Location permissions, and click an icon to toggle permissions or end processes.
