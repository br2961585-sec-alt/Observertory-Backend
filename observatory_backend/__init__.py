"""
observatory_backend - Lightweight, zero-dependency Windows telemetry package.

Each engine module operates independently using only Python's standard library
and native Windows Win32/COM/Registry APIs:
- observatory_backend.win32_process : Process snapshot, PEB cmdline, PackageFamilyName, Integrity
- observatory_backend.wasapi        : Pure-ctypes COM WASAPI capture session scanner
- observatory_backend.consent_store : Windows ConsentStore (microphone & webcam) scanner
- observatory_backend.file_reach    : Native ReadDirectoryChangesW + Restart Manager watcher
- observatory_backend.spatial       : 4-tier radial sunburst hierarchy & PWA resolver
- observatory_backend.collector     : Telemetry correlation & JSON snapshot builder
- observatory_backend.daemon        : Single-instance daemon loop & atomic writer
"""
from __future__ import annotations

__version__ = "2.0.0"

__all__ = [
    "__version__",
    "win32_process",
    "wasapi",
    "consent_store",
    "file_reach",
    "spatial",
    "collector",
    "daemon",
]
