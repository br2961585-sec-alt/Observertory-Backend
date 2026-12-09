"""
file_reach.py - Independent zero-dependency Personal Folder File Reach engine.

Inspired by gorakhargosh/watchdog (src/watchdog/observers/winapi.py) using pure
Python ctypes ReadDirectoryChangesW + OVERLAPPED I/O, Windows Restart Manager
(rstrtmgr.dll), and HKCU User Shell Folders discovery.
"""
from __future__ import annotations

import ctypes
import json
import os
import sys
import threading
import time
from collections import deque
from ctypes import wintypes
from typing import Any, Dict, List, Optional, Tuple

IS_WINDOWS = sys.platform == "win32"

if IS_WINDOWS:
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    version_dll = ctypes.WinDLL("version", use_last_error=True)

    kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel32.OpenProcess.restype = wintypes.HANDLE
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel32.CloseHandle.restype = wintypes.BOOL
    kernel32.QueryFullProcessImageNameW.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)
    ]
    kernel32.QueryFullProcessImageNameW.restype = wintypes.BOOL
    kernel32.CreateFileW.argtypes = [
        wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p,
        wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE,
    ]
    kernel32.CreateFileW.restype = wintypes.HANDLE
    kernel32.CreateEventW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.BOOL, wintypes.LPCWSTR]
    kernel32.CreateEventW.restype = wintypes.HANDLE
    kernel32.ResetEvent.argtypes = [wintypes.HANDLE]
    kernel32.ResetEvent.restype = wintypes.BOOL
    kernel32.SetEvent.argtypes = [wintypes.HANDLE]
    kernel32.SetEvent.restype = wintypes.BOOL
    kernel32.CancelIo.argtypes = [wintypes.HANDLE]
    kernel32.CancelIo.restype = wintypes.BOOL
    kernel32.ReadDirectoryChangesW.argtypes = [
        wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD, wintypes.BOOL,
        wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), ctypes.c_void_p, ctypes.c_void_p,
    ]
    kernel32.ReadDirectoryChangesW.restype = wintypes.BOOL
    kernel32.WaitForMultipleObjects.argtypes = [
        wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE), wintypes.BOOL, wintypes.DWORD
    ]
    kernel32.WaitForMultipleObjects.restype = wintypes.DWORD
    kernel32.GetOverlappedResult.argtypes = [
        wintypes.HANDLE, ctypes.c_void_p, ctypes.POINTER(wintypes.DWORD), wintypes.BOOL
    ]
    kernel32.GetOverlappedResult.restype = wintypes.BOOL

    user32.GetForegroundWindow.argtypes = []
    user32.GetForegroundWindow.restype = wintypes.HWND
    user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    user32.GetWindowThreadProcessId.restype = wintypes.DWORD

    version_dll.GetFileVersionInfoSizeW.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(wintypes.DWORD)]
    version_dll.GetFileVersionInfoSizeW.restype = wintypes.DWORD
    version_dll.GetFileVersionInfoW.argtypes = [
        wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p
    ]
    version_dll.GetFileVersionInfoW.restype = wintypes.BOOL
    version_dll.VerQueryValueW.argtypes = [
        ctypes.c_void_p, wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_void_p), ctypes.POINTER(wintypes.UINT)
    ]
    version_dll.VerQueryValueW.restype = wintypes.BOOL
else:  # pragma: no cover
    kernel32 = user32 = version_dll = None

_FILE_LIST_DIRECTORY = 0x0001
_FILE_SHARE_ALL = 0x00000001 | 0x00000002 | 0x00000004
_OPEN_EXISTING = 3
_FILE_FLAG_BACKUP_SEMANTICS = 0x02000000
_FILE_FLAG_OVERLAPPED = 0x40000000
_INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value
_NOTIFY_FILTER = 0x00000001 | 0x00000010 | 0x00000040  # FILE_NAME | LAST_WRITE | CREATION

_ACTION_MAP = {
    1: "Created",
    2: "Deleted",
    3: "Modified",
    4: "Renamed",
    5: "Moved",
}


class _OVERLAPPED(ctypes.Structure):
    _fields_ = [
        ("Internal", ctypes.c_void_p),
        ("InternalHigh", ctypes.c_void_p),
        ("Offset", wintypes.DWORD),
        ("OffsetHigh", wintypes.DWORD),
        ("hEvent", wintypes.HANDLE),
    ]


class _RM_UNIQUE_PROCESS(ctypes.Structure):
    _fields_ = [
        ("dwProcessId", wintypes.DWORD),
        ("ProcessStartTime", wintypes.FILETIME),
    ]


class _RM_PROCESS_INFO(ctypes.Structure):
    _fields_ = [
        ("Process", _RM_UNIQUE_PROCESS),
        ("strAppName", wintypes.WCHAR * 256),
        ("strServiceShortName", wintypes.WCHAR * 64),
        ("ApplicationType", wintypes.DWORD),
        ("AppStatus", wintypes.ULONG),
        ("TSSessionId", wintypes.DWORD),
        ("bRestartable", wintypes.BOOL),
    ]


_LOCAL_DISPLAY_CACHE: Dict[str, str] = {}


def _resolve_pid_exe_and_display(pid: int, fallback_name: str) -> Tuple[str, str]:
    """Resolve official display name for a PID cleanly with zero cross-module coupling."""
    if not IS_WINDOWS or pid <= 4:
        return fallback_name, fallback_name
    exe = ""
    h = kernel32.OpenProcess(0x1000, False, pid)
    if h:
        try:
            buf = ctypes.create_unicode_buffer(1024)
            size = wintypes.DWORD(1024)
            if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
                exe = buf.value
        finally:
            kernel32.CloseHandle(h)

    proc_name = os.path.basename(exe) if exe else fallback_name
    if not exe:
        return proc_name, fallback_name

    cached = _LOCAL_DISPLAY_CACHE.get(exe)
    if cached is not None:
        return proc_name, cached

    try:
        size = version_dll.GetFileVersionInfoSizeW(exe, None)
        if size > 0:
            res = ctypes.create_string_buffer(size)
            if version_dll.GetFileVersionInfoW(exe, 0, size, res):
                for sub in (
                    r"\StringFileInfo\040904b0\FileDescription",
                    r"\StringFileInfo\040904b0\ProductName",
                    r"\StringFileInfo\040904e4\FileDescription",
                    r"\StringFileInfo\000004b0\FileDescription",
                ):
                    p_buff = ctypes.c_void_p()
                    len_val = wintypes.UINT()
                    if (
                        version_dll.VerQueryValueW(res, sub, ctypes.byref(p_buff), ctypes.byref(len_val))
                        and len_val.value > 0
                    ):
                        val = ctypes.wstring_at(p_buff.value, len_val.value).strip("\x00").strip()
                        if val:
                            _LOCAL_DISPLAY_CACHE[exe] = val
                            return proc_name, val
    except Exception:
        pass

    stem = os.path.splitext(proc_name)[0] or fallback_name
    _LOCAL_DISPLAY_CACHE[exe] = stem
    return proc_name, stem


def get_processes_locking_file(filepath: str) -> List[Tuple[int, str]]:
    """Query Windows Restart Manager (rstrtmgr.dll) to find PIDs holding open handles."""
    if not IS_WINDOWS or not filepath or not os.path.exists(filepath):
        return []
    try:
        rstrt = ctypes.windll.rstrtmgr
        handle = wintypes.DWORD()
        key = (wintypes.WCHAR * 65)()
        if rstrt.RmStartSession(ctypes.byref(handle), 0, key) != 0:
            return []
        try:
            c_path = (wintypes.LPCWSTR * 1)(os.path.abspath(filepath))
            if rstrt.RmRegisterResources(handle, 1, c_path, 0, None, 0, None) != 0:
                return []
            n_proc_needed = wintypes.UINT(0)
            n_proc = wintypes.UINT(10)
            procs = (_RM_PROCESS_INFO * 10)()
            reboot_reasons = wintypes.DWORD()
            if (
                rstrt.RmGetList(
                    handle,
                    ctypes.byref(n_proc_needed),
                    ctypes.byref(n_proc),
                    procs,
                    ctypes.byref(reboot_reasons),
                )
                == 0
            ):
                return [(int(procs[i].Process.dwProcessId), procs[i].strAppName) for i in range(n_proc.value)]
            return []
        finally:
            rstrt.RmEndSession(handle)
    except Exception:
        return []


def _get_foreground_context() -> Tuple[Optional[int], str, str]:
    if not IS_WINDOWS:
        return None, "System", "System"
    try:
        hwnd = user32.GetForegroundWindow()
        if hwnd:
            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if pid.value > 0:
                proc_name, disp = _resolve_pid_exe_and_display(pid.value, f"PID-{pid.value}")
                return int(pid.value), proc_name, disp
    except Exception:
        pass
    return None, "System", "System"


def _parse_notify_buffer(raw_bytes: bytes) -> List[Tuple[str, str]]:
    """Parse FILE_NOTIFY_INFORMATION structs returned by ReadDirectoryChangesW."""
    events: List[Tuple[str, str]] = []
    offset = 0
    total = len(raw_bytes)
    while offset + 12 <= total:
        next_offset = int.from_bytes(raw_bytes[offset : offset + 4], "little")
        action = int.from_bytes(raw_bytes[offset + 4 : offset + 8], "little")
        name_len = int.from_bytes(raw_bytes[offset + 8 : offset + 12], "little")
        name_end = offset + 12 + name_len
        if name_end > total:
            break
        rel_path = raw_bytes[offset + 12 : name_end].decode("utf-16le", errors="ignore")
        act_label = _ACTION_MAP.get(action)
        if act_label and rel_path:
            events.append((act_label, rel_path))
        if next_offset == 0:
            break
        offset += next_offset
    return events


class FileReachTracker:
    """
    Watches user sensitive personal folders (Pictures, Documents, Desktop, Downloads)
    using zero-polling native ReadDirectoryChangesW and attributes file reach via
    Restart Manager + foreground process context.
    """

    def __init__(
        self,
        max_history: int = 60,
        custom_paths: Optional[List[Tuple[str, str]]] = None,
    ) -> None:
        self.max_history = max_history
        self.lock = threading.Lock()
        self.recent_events: deque = deque(maxlen=max_history)
        self.app_file_activity: Dict[str, List[Dict[str, Any]]] = {}
        self.folder_event_counts: Dict[str, int] = {
            "Pictures": 0,
            "Documents": 0,
            "Desktop": 0,
            "Downloads": 0,
        }
        self.monitored_paths: List[Tuple[str, str]] = (
            list(custom_paths) if custom_paths is not None else self.get_personal_directories()
        )
        self._running = False
        self._threads: List[threading.Thread] = []
        self._stop_event_handle: Optional[int] = None
        self._dedup: Dict[Tuple[str, str], float] = {}

    def get_personal_directories(self) -> List[Tuple[str, str]]:
        """Discover localized/OneDrive personal folders via HKCU User Shell Folders."""
        user_home = os.environ.get("USERPROFILE", "")
        valid: List[Tuple[str, str]] = []
        seen_paths = set()

        if IS_WINDOWS:
            shell_key = r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders"
            shell_mappings = (
                ("Pictures", "My Pictures"),
                ("Documents", "Personal"),
                ("Desktop", "Desktop"),
                ("Downloads", "{374DE290-123F-4565-9164-39C4925E467B}"),
            )
            try:
                import winreg

                with winreg.OpenKey(winreg.HKEY_CURRENT_USER, shell_key) as key:
                    for cat, reg_val in shell_mappings:
                        try:
                            raw_val, _ = winreg.QueryValueEx(key, reg_val)
                            expanded = os.path.expandvars(raw_val)
                            if os.path.exists(expanded) and expanded.lower() not in seen_paths:
                                seen_paths.add(expanded.lower())
                                valid.append((cat, expanded))
                        except OSError:
                            pass
            except Exception:
                pass

        if user_home:
            candidates = (
                ("Pictures", os.path.join(user_home, "Pictures")),
                ("Pictures", os.path.join(user_home, "OneDrive", "Pictures")),
                ("Documents", os.path.join(user_home, "Documents")),
                ("Documents", os.path.join(user_home, "OneDrive", "Documents")),
                ("Desktop", os.path.join(user_home, "Desktop")),
                ("Desktop", os.path.join(user_home, "OneDrive", "Desktop")),
                ("Downloads", os.path.join(user_home, "Downloads")),
            )
            for cat, path in candidates:
                if os.path.exists(path) and path.lower() not in seen_paths:
                    seen_paths.add(path.lower())
                    valid.append((cat, path))
        return valid

    @staticmethod
    def _is_temp_noise(filename: str) -> bool:
        base = os.path.basename(filename)
        return (
            not base
            or base.startswith("~$")
            or base.endswith(".tmp")
            or base.startswith(".")
            or base.lower() == "desktop.ini"
        )

    def _watch_folder_native(self, category: str, folder_path: str) -> None:
        h_dir = kernel32.CreateFileW(
            folder_path,
            _FILE_LIST_DIRECTORY,
            _FILE_SHARE_ALL,
            None,
            _OPEN_EXISTING,
            _FILE_FLAG_BACKUP_SEMANTICS | _FILE_FLAG_OVERLAPPED,
            None,
        )
        if not h_dir or h_dir == _INVALID_HANDLE_VALUE:
            self._watch_folder_scandir_fallback(category, folder_path)
            return

        io_event = kernel32.CreateEventW(None, True, False, None)
        buf = ctypes.create_string_buffer(32768)
        bytes_returned = wintypes.DWORD()

        try:
            while self._running:
                kernel32.ResetEvent(io_event)
                ov = _OVERLAPPED()
                ov.hEvent = io_event

                ok = kernel32.ReadDirectoryChangesW(
                    h_dir,
                    buf,
                    len(buf),
                    True,  # recursive subtree monitoring
                    _NOTIFY_FILTER,
                    ctypes.byref(bytes_returned),
                    ctypes.byref(ov),
                    None,
                )
                if not ok:
                    break

                handles = (wintypes.HANDLE * 2)(self._stop_event_handle, io_event)
                wait_res = kernel32.WaitForMultipleObjects(2, handles, False, 0xFFFFFFFF)
                if wait_res == 0 or not self._running:  # stop_event signaled
                    kernel32.CancelIo(h_dir)
                    break
                if wait_res != 1:
                    break

                transferred = wintypes.DWORD(0)
                if not kernel32.GetOverlappedResult(h_dir, ctypes.byref(ov), ctypes.byref(transferred), False):
                    continue
                if transferred.value > 0:
                    raw = buf.raw[: transferred.value]
                    for action, rel_path in _parse_notify_buffer(raw):
                        if self._is_temp_noise(rel_path):
                            continue
                        full_path = os.path.join(folder_path, rel_path)
                        if os.path.isdir(full_path):
                            continue
                        self.record_file_event(category, action, full_path)
        except Exception:
            pass
        finally:
            if io_event:
                kernel32.CloseHandle(io_event)
            kernel32.CloseHandle(h_dir)

    def _watch_folder_scandir_fallback(self, category: str, folder_path: str) -> None:
        known: Dict[str, float] = {}
        try:
            if os.path.isdir(folder_path):
                for entry in os.scandir(folder_path):
                    if entry.is_file(follow_symlinks=False):
                        known[entry.path] = entry.stat().st_mtime
        except Exception:
            pass

        while self._running:
            time.sleep(1.0)
            if not self._running:
                break
            try:
                if not os.path.isdir(folder_path):
                    continue
                for entry in os.scandir(folder_path):
                    if not entry.is_file(follow_symlinks=False) or self._is_temp_noise(entry.name):
                        continue
                    mtime = entry.stat().st_mtime
                    p = entry.path
                    if p not in known:
                        known[p] = mtime
                        self.record_file_event(category, "Created", p)
                    elif mtime > known[p] + 0.1:
                        known[p] = mtime
                        self.record_file_event(category, "Modified", p)
            except Exception:
                pass

    def start(self) -> None:
        if self._running:
            return
        if not self.monitored_paths:
            self.monitored_paths = self.get_personal_directories()
        self._running = True

        if IS_WINDOWS:
            # Manual-reset event signaled in stop() to wake ReadDirectoryChangesW immediately
            self._stop_event_handle = kernel32.CreateEventW(None, True, False, None)
            for cat, folder in self.monitored_paths:
                if not os.path.isdir(folder):
                    continue
                t = threading.Thread(
                    target=self._watch_folder_native,
                    args=(cat, folder),
                    name=f"FileReach-{cat}",
                    daemon=True,
                )
                t.start()
                self._threads.append(t)
        else:  # pragma: no cover
            for cat, folder in self.monitored_paths:
                t = threading.Thread(
                    target=self._watch_folder_scandir_fallback,
                    args=(cat, folder),
                    daemon=True,
                )
                t.start()
                self._threads.append(t)

    def record_file_event(self, folder_category: str, action: str, file_path: str) -> None:
        now_mono = time.monotonic()
        dedup_key = (file_path.lower(), action)
        with self.lock:
            last_seen = self._dedup.get(dedup_key, 0.0)
            if now_mono - last_seen < 0.5:
                return
            self._dedup[dedup_key] = now_mono
            if len(self._dedup) > 512:
                cutoff = now_mono - 10.0
                self._dedup = {k: v for k, v in self._dedup.items() if v >= cutoff}

        locking = get_processes_locking_file(file_path) if action != "Deleted" else []
        if locking:
            pid, raw_app = locking[0]
            process_name, display_name = _resolve_pid_exe_and_display(pid, raw_app)
        else:
            pid, process_name, display_name = _get_foreground_context()

        filename = os.path.basename(file_path)
        record = {
            "timestamp": time.strftime("%H:%M:%S"),
            "folder": folder_category,
            "action": action,
            "filename": filename,
            "filepath": file_path,
            "app_name": display_name,
            "process_name": process_name,
            "pid": pid,
        }

        with self.lock:
            self.recent_events.appendleft(record)
            self.folder_event_counts[folder_category] = self.folder_event_counts.get(folder_category, 0) + 1
            bucket = self.app_file_activity.setdefault(display_name, [])
            bucket.append(
                {
                    "folder": folder_category,
                    "action": action,
                    "filename": filename,
                    "time": record["timestamp"],
                }
            )
            if len(bucket) > 10:
                bucket.pop(0)

    def get_summary(self) -> Dict[str, Any]:
        with self.lock:
            return {
                "monitored_folders": [f"{cat} ({p})" for cat, p in self.monitored_paths],
                "folder_counts": dict(self.folder_event_counts),
                "recent_events": list(self.recent_events)[:30],
                "app_activity": {k: list(v) for k, v in self.app_file_activity.items()},
            }

    def stop(self) -> None:
        self._running = False
        if IS_WINDOWS and self._stop_event_handle:
            try:
                kernel32.SetEvent(self._stop_event_handle)
            except Exception:
                pass
        for t in self._threads:
            t.join(timeout=1.0)
        self._threads.clear()
        if IS_WINDOWS and self._stop_event_handle:
            try:
                kernel32.CloseHandle(self._stop_event_handle)
            except Exception:
                pass
            self._stop_event_handle = None


if __name__ == "__main__":
    tracker = FileReachTracker()
    tracker.start()
    try:
        time.sleep(2.0)
    except KeyboardInterrupt:
        pass
    finally:
        summary = tracker.get_summary()
        tracker.stop()
    print(json.dumps(summary, indent=2))
