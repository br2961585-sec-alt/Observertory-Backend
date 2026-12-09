"""
acquired.py - Backward-compatible Observatory telemetry daemon shim.

Delegates all telemetry engines to the lightweight, zero-dependency
`observatory_backend` package so existing launchers (`python acquired.py 1.5`,
`run_acquired.bat`) and imports continue to work seamlessly without external
pip dependencies.
"""
from __future__ import annotations

import os
import sys

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(CURRENT_DIR, "collector.json")
PID_FILE = os.path.join(CURRENT_DIR, "acquired.pid")

from observatory_backend.collector import HardwareAccessChecker
from observatory_backend.daemon import (
    ensure_daemon_running as _pkg_ensure_daemon_running,
    get_running_daemon_pid as _pkg_get_running_daemon_pid,
    main,
    run_daemon as _pkg_run_daemon,
)
from observatory_backend.file_reach import FileReachTracker, get_processes_locking_file
from observatory_backend.spatial import (
    PSEUDO_OS_IDENTITIES,
    PWAShortcutResolver,
    assign_ring_hierarchy,
    get_app_launch_address,
    scan_user_sectors,
)
from observatory_backend.win32_process import (
    filetime_to_datetime,
    get_app_display_name,
    get_foreground_process,
)

__all__ = [
    "CURRENT_DIR",
    "STATE_FILE",
    "PID_FILE",
    "PSEUDO_OS_IDENTITIES",
    "HardwareAccessChecker",
    "FileReachTracker",
    "PWAShortcutResolver",
    "assign_ring_hierarchy",
    "scan_user_sectors",
    "get_app_launch_address",
    "get_processes_locking_file",
    "get_foreground_process",
    "get_app_display_name",
    "filetime_to_datetime",
    "get_running_daemon_pid",
    "ensure_daemon_running",
    "run_daemon",
    "main",
]


def get_running_daemon_pid() -> int | None:
    return _pkg_get_running_daemon_pid(PID_FILE)


def ensure_daemon_running(interval_sec: float = 1.5):
    return _pkg_ensure_daemon_running(interval_sec=interval_sec, base_dir=CURRENT_DIR)


def run_daemon(interval_sec: float = 1.5, is_background: bool = False) -> int:
    return _pkg_run_daemon(
        interval_sec=interval_sec,
        is_background=is_background,
        output_path=STATE_FILE,
        base_dir=CURRENT_DIR,
    )


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:], base_dir=CURRENT_DIR))
