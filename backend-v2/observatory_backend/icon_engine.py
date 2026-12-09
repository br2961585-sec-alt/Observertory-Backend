"""Re-export Zero-Dependency App Icon Engine from acquired.py."""
from __future__ import annotations

from acquired import (
    IconResolver,
    encode_rgba_png,
    extract_icon_to_png,
    get_icons_snapshot,
    _run_standalone_engine,
)

__all__ = [
    "IconResolver",
    "encode_rgba_png",
    "extract_icon_to_png",
    "get_icons_snapshot",
]

if __name__ == "__main__":
    raise SystemExit(_run_standalone_engine("icons"))
