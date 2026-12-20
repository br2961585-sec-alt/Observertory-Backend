"""Re-export Spatial Hierarchy & PWA Resolver Engine from acquired.py."""
from __future__ import annotations

from acquired import (
    PSEUDO_OS_IDENTITIES,
    PWAShortcutResolver,
    assign_ring_hierarchy,
    get_app_launch_address,
    scan_user_sectors,
    _run_standalone_engine,
)

__all__ = [
    "PSEUDO_OS_IDENTITIES",
    "PWAShortcutResolver",
    "assign_ring_hierarchy",
    "get_app_launch_address",
    "scan_user_sectors",
]

if __name__ == "__main__":
    raise SystemExit(_run_standalone_engine("spatial"))
