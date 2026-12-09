"""Re-export File Reach Engine from acquired.py."""
from __future__ import annotations

from acquired import (
    FileReachTracker,
    get_processes_locking_file,
    _run_standalone_engine,
)

__all__ = [
    "FileReachTracker",
    "get_processes_locking_file",
]

if __name__ == "__main__":
    raise SystemExit(_run_standalone_engine("file"))
