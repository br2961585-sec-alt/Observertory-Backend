"""Re-export Win32 Process & Integrity Engine from acquired.py."""
from __future__ import annotations

from acquired import (
    CORE_OS_SYSTEM32_EXES,
    INTEGRITY_LABELS,
    PSEUDO_OS_IDENTITIES,
    ProcessRecord,
    ProcessSnapshotCache,
    filetime_to_datetime,
    get_app_display_name,
    get_foreground_process,
    get_package_family_name,
    get_process_cmdline,
    get_process_exe,
    get_token_integrity,
    is_core_os_service,
    iter_processes,
    pid_is_running,
    terminate_by_pid,
    _run_standalone_engine,
)

__all__ = [
    "CORE_OS_SYSTEM32_EXES",
    "INTEGRITY_LABELS",
    "PSEUDO_OS_IDENTITIES",
    "ProcessRecord",
    "ProcessSnapshotCache",
    "filetime_to_datetime",
    "get_app_display_name",
    "get_foreground_process",
    "get_package_family_name",
    "get_process_cmdline",
    "get_process_exe",
    "get_token_integrity",
    "is_core_os_service",
    "iter_processes",
    "pid_is_running",
    "terminate_by_pid",
]

if __name__ == "__main__":
    raise SystemExit(_run_standalone_engine("process"))
