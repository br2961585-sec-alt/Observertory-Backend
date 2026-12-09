"""
launcher.py - Master Orchestrator for Observatory
Launches Telemetry Daemon (acquired.py), Web Server, and Browser Radar Dashboard (botony.js + index.html).
Handles graceful shutdown of all processes on Ctrl+C or window close.
"""

import os
import sys
import time
import socket
import subprocess
import webbrowser
import signal

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(CURRENT_DIR, "collector.json")
PID_FILE = os.path.join(CURRENT_DIR, "acquired.pid")

def is_port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        return s.connect_ex(("127.0.0.1", port)) == 0

def find_available_port(start_port: int = 8000) -> int:
    port = start_port
    while port < start_port + 50:
        if not is_port_in_use(port):
            return port
        port += 1
    return start_port

def check_dependencies():
    print("[*] Checking required Python dependencies...")
    try:
        import psutil
        import pycaw
        import comtypes
        import watchdog
        print("[+] All dependencies present: psutil, pycaw, comtypes, watchdog.")
    except ImportError:
        print("[!] Installing missing dependencies from requirements.txt...")
        req_file = os.path.join(CURRENT_DIR, "requirements.txt")
        if os.path.exists(req_file):
            subprocess.run([sys.executable, "-m", "pip", "install", "-r", req_file], check=False)
        else:
            subprocess.run([sys.executable, "-m", "pip", "install", "psutil", "pycaw", "comtypes", "watchdog"], check=False)

def main():
    print("=" * 70)
    print("               OBSERVATORY: MASTER FULL-STACK LAUNCHER")
    print("=" * 70)
    
    check_dependencies()
    
    # 1. Start Telemetry Engine (acquired.py)
    print("\n[*] Step 1/3: Starting Telemetry Engine (acquired.py)...")
    acquired_script = os.path.join(CURRENT_DIR, "acquired.py")
    telemetry_proc = subprocess.Popen(
        [sys.executable, acquired_script, "1.5"],
        cwd=CURRENT_DIR,
    )
    print(f"[+] Telemetry Engine started (PID: {telemetry_proc.pid})")
    print(f"[+] Writing live hardware and filesystem telemetry to collector.json")

    # 2. Start HTTP Web Server
    port = find_available_port(8000)
    print(f"\n[*] Step 2/3: Starting Local Web Server on port {port}...")
    server_cmd = [sys.executable, "-m", "http.server", str(port)]
    server_proc = subprocess.Popen(
        server_cmd,
        cwd=CURRENT_DIR,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    print(f"[+] Web Server running at http://localhost:{port}/")

    # 3. Launch Browser
    radar_url = f"http://localhost:{port}/reference/index.html"
    print(f"\n[*] Step 3/3: Opening Radar Dashboard in Browser...")
    print(f"[*] Target URL: {radar_url}")
    time.sleep(1.2)
    webbrowser.open(radar_url)

    print("\n" + "=" * 70)
    print(" [OK] OBSERVATORY IS FULLY OPERATIONAL!")
    print("=" * 70)
    print(" • Backend Engine : acquired.py (Scanning WASAPI, camera, & sensitive folders)")
    print(" • State Contract : collector.json (Refreshed every 1.5s)")
    print(" • Geometry Engine: assembly.js (Translating telemetry to 4-tier coordinates)")
    print(" • Visual Radar   : botony.js + index.html (Live D3 visual radar)")
    print(" • URL            : " + radar_url)
    print("=" * 70)
    print("\n[!] Press Ctrl+C at any time in this window to stop all services.\n")

    try:
        while True:
            # Check if telemetry died
            if telemetry_proc.poll() is not None:
                print(f"[!] Telemetry process exited with code {telemetry_proc.returncode}")
                break
            # Check if server died
            if server_proc.poll() is not None:
                print(f"[!] Web server exited with code {server_proc.returncode}")
                break
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n[*] Shutting down Observatory services...")
    finally:
        # Cleanly terminate child processes
        for p, name in [(telemetry_proc, "Telemetry Daemon"), (server_proc, "Web Server")]:
            try:
                p.terminate()
                p.wait(timeout=2)
            except Exception:
                try:
                    p.kill()
                except Exception:
                    pass
        if os.path.exists(PID_FILE):
            try:
                os.remove(PID_FILE)
            except Exception:
                pass
        print("[*] All services stopped cleanly. Goodbye!")

if __name__ == "__main__":
    main()
