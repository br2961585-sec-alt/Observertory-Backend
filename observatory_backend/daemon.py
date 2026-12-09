"""
daemon.py - Lifecycle management, CLI, and atomic collector.json writer.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import traceback
from typing import Any, Dict, List, Optional, Tuple

from observatory_backend.collector import HardwareAccessChecker
from observatory_backend.file_reach import FileReachTracker
from observatory_backend.win32_process import (
    ProcessSnapshotCache,
    pid_is_running,
    terminate_by_pid,
)


def resolve_runtime_dir(explicit_dir: Optional[str] = None) -> str:
    """Resolve directory where collector.json and acquired.pid live."""
    if explicit_dir:
        return os.path.abspath(explicit_dir)
    if getattr(sys, "frozen", False):
        return os.path.dirname(os.path.abspath(sys.executable))
    entry = sys.argv[0] if sys.argv else ""
    if entry and entry.lower().endswith((".pyz", ".exe")):
        return os.path.dirname(os.path.abspath(entry))
    return os.getcwd()


def get_running_daemon_pid(pid_file: str) -> Optional[int]:
    current_pid = os.getpid()
    if os.path.exists(pid_file):
        try:
            with open(pid_file, "r", encoding="utf-8") as f:
                content = f.read().strip()
            if content.isdigit():
                pid = int(content)
                if pid != current_pid and pid_is_running(pid):
                    return pid
        except Exception:
            pass

    for proc in ProcessSnapshotCache().snapshot():
        try:
            if proc.pid == current_pid:
                continue
            if "python" in proc.name.lower():
                cmd = proc.cmdline()
                if any(
                    token in str(arg).lower()
                    for arg in cmd
                    for token in ("acquired.py", "observatory_backend", "observatory-daemon")
                ):
                    return proc.pid
        except Exception:
            continue
    return None


def ensure_daemon_running(interval_sec: float = 1.5, base_dir: Optional[str] = None) -> Tuple[bool, int]:
    runtime_dir = resolve_runtime_dir(base_dir)
    pid_file = os.path.join(runtime_dir, "acquired.pid")
    running_pid = get_running_daemon_pid(pid_file)
    if running_pid:
        return True, running_pid

    creation_flags = 0
    if sys.platform == "win32":
        creation_flags = subprocess.CREATE_NO_WINDOW | subprocess.DETACHED_PROCESS

    proc = subprocess.Popen(
        [sys.executable, "-m", "observatory_backend", str(interval_sec), "--background"],
        cwd=runtime_dir,
        creationflags=creation_flags,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        close_fds=True,
    )
    try:
        with open(pid_file, "w", encoding="utf-8") as f:
            f.write(str(proc.pid))
    except Exception:
        pass
    return False, proc.pid


def atomic_write_json(target_path: str, payload: Dict[str, Any], retries: int = 5) -> None:
    """Atomically write JSON with short Windows PermissionError retry backoff."""
    parent = os.path.dirname(os.path.abspath(target_path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    temp_file = f"{target_path}.tmp"
    with open(temp_file, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    last_err: Optional[Exception] = None
    for attempt in range(retries):
        try:
            os.replace(temp_file, target_path)
            return
        except PermissionError as err:
            last_err = err
            time.sleep(0.05 * (attempt + 1))
    if last_err is not None:
        raise last_err


def run_daemon(
    interval_sec: float = 1.5,
    is_background: bool = False,
    output_path: Optional[str] = None,
    base_dir: Optional[str] = None,
    once: bool = False,
) -> int:
    runtime_dir = resolve_runtime_dir(base_dir)
    state_file = os.path.abspath(output_path) if output_path else os.path.join(runtime_dir, "collector.json")
    pid_file = os.path.join(runtime_dir, "acquired.pid")

    if not once:
        existing_pid = get_running_daemon_pid(pid_file)
        if existing_pid:
            if is_background:
                return 0
            print(f"[*] Found existing daemon (PID: {existing_pid}). Taking over as interactive session...")
            try:
                terminate_by_pid(existing_pid)
                time.sleep(0.3)
            except Exception:
                pass
        try:
            with open(pid_file, "w", encoding="utf-8") as f:
                f.write(str(os.getpid()))
        except Exception:
            pass

    file_tracker = FileReachTracker()
    if not once:
        file_tracker.start()

    checker = HardwareAccessChecker()

    if not once:
        print(f"\n[*] Observatory: observatory_backend daemon running (PID: {os.getpid()})")
        print("[*] Engines: Native Win32/PEB + Pure-ctypes WASAPI + ConsentStore + ReadDirectoryChangesW")
        print(f"[*] State file target: {state_file}")
        print("[*] Press Ctrl+C to stop.\n" + "-" * 85)

    iteration = 0
    try:
        while True:
            iteration += 1
            data = checker.get_all_hardware_and_file_usage(
                file_tracker=file_tracker,
                refresh_interval_sec=interval_sec,
            )
            atomic_write_json(state_file, data)

            active_hw = [
                f"{a['app_name']}"
                for a in data["apps"]
                if (a.get("microphone") or {}).get("active") or (a.get("webcam") or {}).get("active")
            ]
            file_apps = [
                f"{a['app_name']} -> {','.join((a.get('file_reach') or {}).get('folders_touched', []))}"
                for a in data["apps"]
                if (a.get("file_reach") or {}).get("has_access")
            ]

            status_parts: List[str] = []
            if active_hw:
                status_parts.append(f"HW ACTIVE: {', '.join(active_hw)}")
            if file_apps:
                status_parts.append(f"FILES: {', '.join(file_apps[:2])}")
            if not status_parts:
                status_parts.append("Quiet")

            print(
                f"[{data['scan_time']}] Tick #{iteration:<3} | Tracked: {data['total_apps_tracked']:<2} | "
                f"Running: {data['running_apps_count']:<2} | [{' | '.join(status_parts)}]"
            )

            if once:
                break
            time.sleep(interval_sec)

    except KeyboardInterrupt:
        print("\n[*] Observatory daemon stopped gracefully.")
    except Exception as exc:
        print(f"\n[!] Unexpected error in daemon: {exc}")
        traceback.print_exc()
        if not is_background and not once:
            input("\nPress Enter to exit...")
        return 1
    finally:
        file_tracker.stop()
        if not once and os.path.exists(pid_file):
            try:
                with open(pid_file, "r", encoding="utf-8") as f:
                    if f.read().strip() == str(os.getpid()):
                        os.remove(pid_file)
            except Exception:
                pass
    return 0


def parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="observatory-daemon",
        description="Observatory zero-dependency Windows telemetry daemon",
    )
    parser.add_argument(
        "positional_interval",
        nargs="?",
        type=float,
        default=None,
        help="Optional polling interval in seconds (legacy positional form, e.g. 1.5)",
    )
    parser.add_argument("-i", "--interval", type=float, default=None, help="Polling interval in seconds")
    parser.add_argument("-o", "--output", type=str, default=None, help="Path to output collector.json")
    parser.add_argument("--background", action="store_true", help="Run non-interactively in background")
    parser.add_argument("--once", action="store_true", help="Run a single telemetry snapshot and exit")
    return parser.parse_args(argv)


def main(argv: Optional[List[str]] = None, base_dir: Optional[str] = None) -> int:
    args = parse_args(argv)
    interval = args.interval if args.interval is not None else (
        args.positional_interval if args.positional_interval is not None else 1.5
    )
    if interval <= 0.1:
        interval = 0.2
    return run_daemon(
        interval_sec=interval,
        is_background=args.background,
        output_path=args.output,
        base_dir=base_dir,
        once=args.once,
    )


if __name__ == "__main__":
    raise SystemExit(main())
