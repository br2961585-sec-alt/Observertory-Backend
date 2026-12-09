"""
spatial.py - Independent 4-Tier Spatial Sunburst Hierarchy & PWA Resolver engine.

Zero external dependencies (pure Python stdlib + optional kernel32.GetLogicalDrives).
Classifies launch paths into the 4 concentric Observatory rings and discovers the
host disk skeleton with a 30s TTL cache.
"""
from __future__ import annotations

import ctypes
import getpass
import json
import os
import re
import sys
import time
from typing import Any, Dict, List, Optional, Tuple

IS_WINDOWS = sys.platform == "win32"

PSEUDO_OS_IDENTITIES = frozenset({
    "system",
    "registry",
    "memcompression",
    "secure system",
    "system idle process",
    "idle",
    "gameinput",
})

_CHROMIUM_BROWSERS = frozenset({"chrome.exe", "msedge.exe", "brave.exe", "opera.exe"})


class PWAShortcutResolver:
    """
    Scans Chrome Apps and Edge Apps directories to map PWA '--app-id=<id>'
    arguments back to their Start Menu .lnk shortcut paths (30s TTL cache).
    """

    _cache: Dict[str, Dict[str, str]] = {}
    _last_scan_time: float = 0.0
    _CACHE_TTL: float = 30.0

    _PATTERN_ASCII = re.compile(rb"--app-id=([a-zA-Z0-9_-]+)")
    _PATTERN_UTF16 = re.compile(rb"-\x00-\x00a\x00p\x00p\x00-\x00i\x00d\x00=\x00([a-zA-Z0-9_\x00-]+)")

    @classmethod
    def get_pwa_map(cls) -> Dict[str, Dict[str, str]]:
        now = time.monotonic()
        if cls._cache and (now - cls._last_scan_time < cls._CACHE_TTL):
            return cls._cache

        app_id_map: Dict[str, Dict[str, str]] = {}
        user_home = os.environ.get("USERPROFILE", "")
        candidates = (
            os.path.join(user_home, r"AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Chrome Apps"),
            os.path.join(user_home, r"AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Edge Apps"),
        )

        for folder in candidates:
            if not folder or not os.path.exists(folder):
                continue
            try:
                for entry in os.listdir(folder):
                    if not entry.lower().endswith(".lnk"):
                        continue
                    full_path = os.path.join(folder, entry)
                    try:
                        with open(full_path, "rb") as fp:
                            buf = fp.read()
                        app_id = None
                        m_ascii = cls._PATTERN_ASCII.search(buf)
                        if m_ascii:
                            app_id = m_ascii.group(1).decode("ascii", errors="ignore")
                        else:
                            m_utf16 = cls._PATTERN_UTF16.search(buf)
                            if m_utf16:
                                app_id = m_utf16.group(1).decode("utf-16le", errors="ignore").replace("\x00", "")
                        if app_id:
                            app_id_map[app_id.lower()] = {
                                "lnk_path": full_path,
                                "app_name": os.path.splitext(entry)[0],
                            }
                    except Exception:
                        continue
            except Exception:
                continue

        cls._cache = app_id_map
        cls._last_scan_time = now
        return app_id_map


def get_app_launch_address(proc: Any) -> Tuple[str, bool, str]:
    """
    Resolve the true launch address of a process: (launch_address, is_pwa, pwa_name).
    Only inspects cmdline() for Chromium browsers to minimize per-tick overhead.
    """
    proc_name_lower = ""
    try:
        proc_name_lower = (proc.name if isinstance(proc.name, str) else proc.name()).lower()
    except Exception:
        pass

    if proc_name_lower in _CHROMIUM_BROWSERS:
        try:
            cmdline = proc.cmdline()
        except Exception:
            cmdline = []
        if cmdline:
            pwa_map = PWAShortcutResolver.get_pwa_map()
            for arg in cmdline:
                if arg.startswith("--app-id="):
                    app_id = arg.split("=", 1)[1].strip().lower()
                    if app_id in pwa_map:
                        info = pwa_map[app_id]
                        return info["lnk_path"], True, info["app_name"]

    try:
        exe_path = proc.exe if isinstance(proc.exe, str) else proc.exe()
        if exe_path:
            return exe_path, False, ""
    except Exception:
        pass

    try:
        name = proc.name if isinstance(proc.name, str) else proc.name()
        return name or "Unknown", False, ""
    except Exception:
        return "Unknown", False, ""


def assign_ring_hierarchy(
    launch_path: str, active_user: Optional[str] = None, app_name: str = ""
) -> Dict[str, Any]:
    """
    Classify an application into the 4-tier radial sunburst hierarchy:
    - Ring 1: Windows Core
    - Ring 2: Drive Space (Program Files, secondary drives)
    - Ring 3: User Profile
    - Ring 4: User Subdirectory (AppData, Downloads, etc.)
    """
    if not launch_path or launch_path == "Unknown":
        loc_name = app_name or "Unknown"
        return {
            "ring": 2,
            "zone": "Drive Space",
            "location_keys": ["Drive Root", loc_name],
            "sector_path": ["Unknown"],
            "full_address": launch_path or "Unknown",
            "parent_dir": "",
            "is_pwa": False,
        }

    p = os.path.normpath(os.path.abspath(launch_path) if os.path.isabs(launch_path) else launch_path)
    p_lower = p.lower()

    if not active_user:
        active_user = getpass.getuser()
    if not app_name:
        app_name = os.path.splitext(os.path.basename(p))[0]

    identity = str(app_name or "").strip().lower()
    basename = os.path.splitext(os.path.basename(p))[0].strip().lower()
    if identity in PSEUDO_OS_IDENTITIES or basename in PSEUDO_OS_IDENTITIES:
        return {
            "ring": 1,
            "zone": "Windows Core",
            "location_keys": ["Windows", app_name or "System"],
            "sector_path": ["Windows"],
            "full_address": p,
            "parent_dir": "",
            "is_pwa": False,
        }

    user_home = os.environ.get("USERPROFILE", f"C:\\Users\\{active_user}")
    users_root = os.path.dirname(user_home).lower()
    win_dir = os.environ.get("SystemRoot", "C:\\Windows").lower()
    is_pwa = p_lower.endswith(".lnk")

    if p_lower.startswith(win_dir + "\\") or p_lower == win_dir:
        rel = os.path.relpath(p, win_dir)
        parts = [x for x in rel.split(os.sep) if x]
        if parts and parts[0].lower() == "system32":
            loc_keys = ["Windows", "System32", app_name]
        else:
            loc_keys = ["Windows", app_name]
        return {
            "ring": 1,
            "zone": "Windows Core",
            "location_keys": loc_keys,
            "sector_path": ["Windows"],
            "full_address": p,
            "parent_dir": os.path.dirname(p),
            "is_pwa": is_pwa,
        }

    if p_lower.startswith(users_root + "\\"):
        try:
            rel = os.path.relpath(p, users_root)
            parts = [x for x in rel.split(os.sep) if x]
            profile_name = parts[0] if parts else active_user
            if profile_name.lower() == active_user.lower() and len(parts) > 1:
                subdir = parts[1]
                return {
                    "ring": 4,
                    "zone": "User Subdirectory",
                    "location_keys": ["Users", profile_name, subdir, app_name],
                    "sector_path": ["Users", profile_name, subdir],
                    "full_address": p,
                    "parent_dir": os.path.dirname(p),
                    "is_pwa": is_pwa,
                }
            return {
                "ring": 3,
                "zone": "User Profile",
                "location_keys": ["Users", profile_name, app_name],
                "sector_path": ["Users", profile_name],
                "full_address": p,
                "parent_dir": os.path.dirname(p),
                "is_pwa": is_pwa,
            }
        except Exception:
            return {
                "ring": 3,
                "zone": "User Profile",
                "location_keys": ["Users", active_user, app_name],
                "sector_path": ["Users", active_user],
                "full_address": p,
                "parent_dir": os.path.dirname(p),
                "is_pwa": is_pwa,
            }

    drive, rest = os.path.splitdrive(p)
    parts = [part for part in rest.split(os.sep) if part]
    top_folder = parts[0] if parts else "Drive Root"
    sector = [f"{drive}\\{top_folder}"] if drive else [top_folder]
    if len(parts) > 2 and "program files" in top_folder.lower():
        loc_keys = [top_folder, parts[1], app_name]
    else:
        loc_keys = [top_folder, app_name]

    return {
        "ring": 2,
        "zone": "Drive Space",
        "location_keys": loc_keys,
        "sector_path": sector,
        "full_address": p,
        "parent_dir": os.path.dirname(p),
        "is_pwa": is_pwa,
    }


_SECTOR_CACHE: Optional[Tuple[float, str, Dict[str, Any]]] = None
_SECTOR_CACHE_TTL = 30.0


def _list_active_drive_roots() -> List[str]:
    if IS_WINDOWS:
        try:
            k32 = ctypes.WinDLL("kernel32", use_last_error=True)
            k32.GetLogicalDrives.argtypes = []
            k32.GetLogicalDrives.restype = wintypes.DWORD if False else ctypes.c_uint32
            mask = k32.GetLogicalDrives()
            return [f"{chr(65 + i)}:\\" for i in range(26) if (mask & (1 << i))]
        except Exception:
            pass
    return []


def scan_user_sectors(active_user: Optional[str] = None, force_refresh: bool = False) -> Dict[str, Any]:
    """
    Dynamically inspect host filesystem to build the 4-tier sunburst skeleton.
    Cached for 30 seconds to avoid repeated disk/drive probes every tick.
    """
    global _SECTOR_CACHE
    if not active_user:
        active_user = getpass.getuser()

    now = time.monotonic()
    if (
        not force_refresh
        and _SECTOR_CACHE is not None
        and _SECTOR_CACHE[1] == active_user
        and (now - _SECTOR_CACHE[0] < _SECTOR_CACHE_TTL)
    ):
        return _SECTOR_CACHE[2]

    user_home = os.environ.get("USERPROFILE", "")
    if not user_home:
        sys_drive = os.environ.get("SystemDrive", "C:")
        user_home = os.path.join(sys_drive, "Users", active_user)

    users_root = (
        os.path.dirname(user_home) if user_home else os.path.join(os.environ.get("SystemDrive", "C:"), "Users")
    )

    profiles: List[str] = []
    if os.path.exists(users_root):
        try:
            for entry in os.listdir(users_root):
                if os.path.isdir(os.path.join(users_root, entry)):
                    profiles.append(entry)
        except Exception:
            profiles = [active_user, "Public"]
    if not profiles:
        profiles = [active_user]

    subdirs = [
        sd
        for sd in ("AppData", "Downloads", "Desktop", "Documents", "Pictures", "Music", "Videos")
        if os.path.exists(os.path.join(user_home, sd))
    ]
    if not subdirs:
        subdirs = ["AppData", "Downloads", "Desktop", "Documents", "Pictures"]

    drive_folders: List[str] = []
    for env_var, fallback in (
        ("ProgramFiles", "Program Files"),
        ("ProgramFiles(x86)", "Program Files (x86)"),
        ("ProgramData", "ProgramData"),
    ):
        val = os.environ.get(env_var)
        if val and os.path.exists(val):
            if val not in drive_folders:
                drive_folders.append(val)
        else:
            sys_drive = os.environ.get("SystemDrive", "C:")
            fallback_path = os.path.join(sys_drive, fallback)
            if os.path.exists(fallback_path) and fallback_path not in drive_folders:
                drive_folders.append(fallback_path)

    sys_drive = os.environ.get("SystemDrive", "C:").upper()
    for root in _list_active_drive_roots():
        if not root.upper().startswith(sys_drive) and os.path.exists(root) and root not in drive_folders:
            drive_folders.append(root)

    skeleton = {
        "ring1_windows": ["Windows"],
        "ring2_drive": drive_folders,
        "ring3_users": profiles,
        "ring4_active_user": {
            "username": active_user,
            "subdirectories": subdirs,
        },
    }
    _SECTOR_CACHE = (now, active_user, skeleton)
    return skeleton


if __name__ == "__main__":
    print(json.dumps(scan_user_sectors(force_refresh=True), indent=2))
