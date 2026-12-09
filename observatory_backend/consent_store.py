"""Re-export ConsentStore Engine from acquired.py."""
from __future__ import annotations

from acquired import (
    CONSENT_STORE_BASE,
    ConsentStoreIndex,
    build_consent_indexes,
    decode_app_identity,
    get_nonpackaged_permissions,
    normalize_path_key,
    open_privacy_settings,
    scan_consent_store,
    set_app_capability_permission,
    _run_standalone_engine,
)

__all__ = [
    "CONSENT_STORE_BASE",
    "ConsentStoreIndex",
    "build_consent_indexes",
    "decode_app_identity",
    "get_nonpackaged_permissions",
    "normalize_path_key",
    "open_privacy_settings",
    "scan_consent_store",
    "set_app_capability_permission",
]

if __name__ == "__main__":
    raise SystemExit(_run_standalone_engine("consent"))
