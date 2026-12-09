"""Re-export Location Access Engine from acquired.py."""
from __future__ import annotations

from acquired import (
    LocationAccessIndex,
    get_global_location_consent,
    get_location_service_status,
    get_location_snapshot,
    scan_location_consent_store,
    _run_standalone_engine,
)

__all__ = [
    "LocationAccessIndex",
    "get_global_location_consent",
    "get_location_service_status",
    "get_location_snapshot",
    "scan_location_consent_store",
]

if __name__ == "__main__":
    raise SystemExit(_run_standalone_engine("location"))
