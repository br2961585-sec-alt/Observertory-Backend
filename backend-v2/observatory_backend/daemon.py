"""Re-export Daemon & CLI functions from acquired.py."""
from __future__ import annotations

from acquired import (
    atomic_write_json,
    create_control_http_server,
    ensure_daemon_running,
    get_running_daemon_pid,
    is_protected_process,
    main,
    parse_args,
    resolve_runtime_dir,
    run_daemon,
    terminate_app_processes,
)

__all__ = [
    "atomic_write_json",
    "create_control_http_server",
    "ensure_daemon_running",
    "get_running_daemon_pid",
    "is_protected_process",
    "main",
    "parse_args",
    "resolve_runtime_dir",
    "run_daemon",
    "terminate_app_processes",
]

if __name__ == "__main__":
    raise SystemExit(main())
