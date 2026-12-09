"""
observatory_backend - Package wrapper re-exporting all self-contained engines from acquired.py.
"""
from __future__ import annotations

from acquired import __version__

__all__ = [
    "__version__",
    "win32_process",
    "wasapi",
    "consent_store",
    "location_engine",
    "icon_engine",
    "file_reach",
    "spatial",
    "collector",
    "daemon",
]
