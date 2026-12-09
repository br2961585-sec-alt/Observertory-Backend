"""
win32_process.py - Independent Win32 process, metadata, and integrity engine.

Zero external dependencies (pure Python stdlib + kernel32, user32, advapi32,
ntdll, shell32, version). Inspired by System Informer, Simplewall, and psutil.
"""
from __future__ import annotations

import ctypes
import json
import os
import sys
from ctypes import wintypes
from dataclasses import dataclass, field
from datetime import datetime
from typing import Dict, List, Optional, Tuple

IS_WINDOWS = sys.platform == "win32"

WINDOWS_EPOCH_DIFF = 116444736000000000

# Kernel pseudo-processes with no disk executable path.
PSEUDO_OS_IDENTITIES = frozenset({
    "system",
    "registry",
    "memcompression",
    "secure system",
    "system idle process",
    "idle",
    "gameinput",
})

# Core Windows OS service executables (Simplewall-inspired core service filter).
CORE_OS_SYSTEM32_EXES = frozenset({
    "svchost.exe",
    "lsass.exe",
    "csrss.exe",
    "services.exe",
    "wininit.exe",
    "smss.exe",
})

INTEGRITY_LABELS = {
    0x0000: "Untrusted",
    0x1000: "Low",
    0x2000: "Medium",
    0x3000: "High",
    0x4000: "System",
}

if IS_WINDOWS:
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)
    ntdll = ctypes.WinDLL("ntdll", use_last_error=True)
    shell32 = ctypes.WinDLL("shell32", use_last_error=True)
    version_dll = ctypes.WinDLL("version", use_last_error=True)

    kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel32.OpenProcess.restype = wintypes.HANDLE
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel32.CloseHandle.restype = wintypes.BOOL
    kernel32.QueryFullProcessImageNameW.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)
    ]
    kernel32.QueryFullProcessImageNameW.restype = wintypes.BOOL
    if hasattr(kernel32, "GetPackageFamilyName"):
        kernel32.GetPackageFamilyName.argtypes = [
            wintypes.HANDLE, ctypes.POINTER(ctypes.c_uint32), wintypes.LPWSTR
        ]
        kernel32.GetPackageFamilyName.restype = wintypes.LONG
    kernel32.ReadProcessMemory.argtypes = [
        wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)
    ]
    kernel32.ReadProcessMemory.restype = wintypes.BOOL
    kernel32.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
    kernel32.GetExitCodeProcess.restype = wintypes.BOOL
    kernel32.TerminateProcess.argtypes = [wintypes.HANDLE, wintypes.UINT]
    kernel32.TerminateProcess.restype = wintypes.BOOL
    kernel32.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
    kernel32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    kernel32.LocalFree.restype = ctypes.c_void_p

    ntdll.NtQueryInformationProcess.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, ctypes.c_void_p, wintypes.ULONG, ctypes.POINTER(wintypes.ULONG)
    ]
    ntdll.NtQueryInformationProcess.restype = ctypes.c_long

    advapi32.OpenProcessToken.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE)
    ]
    advapi32.OpenProcessToken.restype = wintypes.BOOL
    advapi32.GetTokenInformation.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)
    ]
    advapi32.GetTokenInformation.restype = wintypes.BOOL
    advapi32.GetSidSubAuthorityCount.argtypes = [ctypes.c_void_p]
    advapi32.GetSidSubAuthorityCount.restype = ctypes.POINTER(ctypes.c_ubyte)
    advapi32.GetSidSubAuthority.argtypes = [ctypes.c_void_p, wintypes.DWORD]
    advapi32.GetSidSubAuthority.restype = ctypes.POINTER(wintypes.DWORD)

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
else:  # pragma: no cover - non-Windows import guard
    kernel32 = user32 = advapi32 = ntdll = shell32 = version_dll = None


class PROCESSENTRY32W(ctypes.Structure):
    _fields_ = [
        ("dwSize", wintypes.DWORD),
        ("cntUsage", wintypes.DWORD),
        ("th32ProcessID", wintypes.DWORD),
        ("th32DefaultHeapID", ctypes.c_size_t),
        ("th32ModuleID", wintypes.DWORD),
        ("cntThreads", wintypes.DWORD),
        ("th32ParentProcessID", wintypes.DWORD),
        ("pcPriClassBase", wintypes.LONG),
        ("dwFlags", wintypes.DWORD),
        ("szExeFile", wintypes.WCHAR * 260),
    ]


if IS_WINDOWS:
    kernel32.Process32FirstW.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
    kernel32.Process32FirstW.restype = wintypes.BOOL
    kernel32.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
    kernel32.Process32NextW.restype = wintypes.BOOL


class _UNICODE_STRING(ctypes.Structure):
    _fields_ = [
        ("Length", wintypes.USHORT),
        ("MaximumLength", wintypes.USHORT),
        ("Buffer", ctypes.c_void_p),
    ]


def filetime_to_datetime(filetime: int) -> Optional[str]:
    """Convert 64-bit Windows FILETIME to YYYY-MM-DD HH:MM:SS string."""
    if not filetime or filetime <= 0:
        return None
    try:
        unix_sec = (filetime - WINDOWS_EPOCH_DIFF) / 10000000.0
        if unix_sec > 0:
            return datetime.fromtimestamp(unix_sec).strftime("%Y-%m-%d %H:%M:%S")
    except Exception:
        pass
    return None


def get_process_exe(pid: int) -> str:
    """Retrieve full executable path for a PID using QueryFullProcessImageNameW."""
    if not IS_WINDOWS or pid <= 4:
        return ""
    h = kernel32.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return ""
    try:
        buf = ctypes.create_unicode_buffer(1024)
        size = wintypes.DWORD(1024)
        if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            return buf.value
    except Exception:
        pass
    finally:
        kernel32.CloseHandle(h)
    return ""


def get_package_family_name(pid: int) -> str:
    """Resolve MSIX/UWP PackageFamilyName for a PID using kernel32.GetPackageFamilyName."""
    if not IS_WINDOWS or pid <= 4 or not hasattr(kernel32, "GetPackageFamilyName"):
        return ""
    h = kernel32.OpenProcess(0x1000, False, pid)
    if not h:
        return ""
    try:
        length = ctypes.c_uint32(0)
        rc = kernel32.GetPackageFamilyName(h, ctypes.byref(length), None)
        # ERROR_INSUFFICIENT_BUFFER = 122
        if rc == 122 and length.value > 0:
            buf = ctypes.create_unicode_buffer(length.value)
            rc = kernel32.GetPackageFamilyName(h, ctypes.byref(length), buf)
            if rc == 0:
                return buf.value
    except Exception:
        pass
    finally:
        kernel32.CloseHandle(h)
    return ""


def get_token_integrity(pid: int) -> str:
    """
    Query Windows Mandatory Integrity Level RID via OpenProcessToken + GetTokenInformation
    (System Informer pattern). Returns Untrusted/Low/Medium/High/System or Unknown.
    """
    if not IS_WINDOWS or pid <= 4:
        return "System" if pid in (0, 4) else "Unknown"
    h_proc = kernel32.OpenProcess(0x1000, False, pid)
    if not h_proc:
        return "Unknown"
    h_tok = wintypes.HANDLE()
    try:
        if not advapi32.OpenProcessToken(h_proc, 0x0008, ctypes.byref(h_tok)):  # TOKEN_QUERY
            return "Unknown"
        try:
            req = wintypes.DWORD(0)
            advapi32.GetTokenInformation(h_tok, 25, None, 0, ctypes.byref(req))  # TokenIntegrityLevel = 25
            if req.value == 0:
                return "Unknown"
            buf = ctypes.create_string_buffer(req.value)
            if not advapi32.GetTokenInformation(h_tok, 25, buf, req.value, ctypes.byref(req)):
                return "Unknown"
            # TOKEN_MANDATORY_LABEL starts with SID_AND_ATTRIBUTES (PSID at offset 0)
            psid = ctypes.cast(buf, ctypes.POINTER(ctypes.c_void_p)).contents
            if not psid:
                return "Unknown"
            cnt_ptr = advapi32.GetSidSubAuthorityCount(psid)
            if not cnt_ptr:
                return "Unknown"
            cnt = ctypes.cast(cnt_ptr, ctypes.POINTER(ctypes.c_ubyte)).contents.value
            if cnt == 0:
                return "Unknown"
            rid_ptr = advapi32.GetSidSubAuthority(psid, cnt - 1)
            rid = ctypes.cast(rid_ptr, ctypes.POINTER(wintypes.DWORD)).contents.value
            # Map exact or nearest lower standard RID
            if rid >= 0x4000:
                return "System"
            if rid >= 0x3000:
                return "High"
            if rid >= 0x2000:
                return "Medium"
            if rid >= 0x1000:
                return "Low"
            return "Untrusted"
        finally:
            kernel32.CloseHandle(h_tok)
    except Exception:
        return "Unknown"
    finally:
        kernel32.CloseHandle(h_proc)


def _split_windows_cmdline(raw: str) -> List[str]:
    if not raw:
        return []
    if IS_WINDOWS and shell32 is not None:
        try:
            shell32.CommandLineToArgvW.restype = ctypes.POINTER(wintypes.LPWSTR)
            shell32.CommandLineToArgvW.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_int)]
            argc = ctypes.c_int()
            argv_ptr = shell32.CommandLineToArgvW(raw, ctypes.byref(argc))
            if argv_ptr:
                try:
                    return [argv_ptr[i] for i in range(argc.value)]
                finally:
                    kernel32.LocalFree(argv_ptr)
        except Exception:
            pass
    return raw.split()


def get_process_cmdline(pid: int) -> List[str]:
    """Read another process's command line from its PEB using NtQueryInformationProcess."""
    if not IS_WINDOWS or pid <= 4:
        return []
    # Only query same-bitness PEB cleanly; 0x0410 = PROCESS_QUERY_INFORMATION | PROCESS_VM_READ
    h = kernel32.OpenProcess(0x0410, False, pid)
    if not h:
        return []
    try:
        ptr_size = ctypes.sizeof(ctypes.c_void_p)
        pbi = (ctypes.c_void_p * 6)()
        ret_len = wintypes.ULONG()
        status = ntdll.NtQueryInformationProcess(h, 0, pbi, ctypes.sizeof(pbi), ctypes.byref(ret_len))
        if status != 0 or not pbi[1]:
            return []
        peb_addr = pbi[1]
        proc_params_offset = 0x20 if ptr_size == 8 else 0x10
        cmdline_offset = 0x70 if ptr_size == 8 else 0x40

        params_ptr = ctypes.c_void_p()
        if not kernel32.ReadProcessMemory(
            h, ctypes.c_void_p(peb_addr + proc_params_offset), ctypes.byref(params_ptr), ptr_size, None
        ) or not params_ptr.value:
            return []

        us = _UNICODE_STRING()
        if not kernel32.ReadProcessMemory(
            h, ctypes.c_void_p(params_ptr.value + cmdline_offset), ctypes.byref(us), ctypes.sizeof(us), None
        ):
            return []

        if us.Length == 0 or us.Length > 32768 or not us.Buffer:
            return []
        buf = ctypes.create_unicode_buffer(us.Length // 2 + 1)
        if not kernel32.ReadProcessMemory(h, ctypes.c_void_p(us.Buffer), buf, us.Length, None):
            return []
        return _split_windows_cmdline(buf.value)
    except Exception:
        return []
    finally:
        kernel32.CloseHandle(h)


def pid_is_running(pid: int) -> bool:
    """Check if a process is alive using kernel32.OpenProcess."""
    if not IS_WINDOWS or pid <= 0:
        return False
    h = kernel32.OpenProcess(0x1000, False, pid)
    if not h:
        return False
    try:
        code = wintypes.DWORD()
        kernel32.GetExitCodeProcess(h, ctypes.byref(code))
        return code.value == 259  # STILL_ACTIVE
    finally:
        kernel32.CloseHandle(h)


def terminate_by_pid(pid: int) -> bool:
    """Terminate a process by PID using kernel32.TerminateProcess."""
    if not IS_WINDOWS or pid <= 4:
        return False
    h = kernel32.OpenProcess(0x0001, False, pid)  # PROCESS_TERMINATE
    if not h:
        return False
    try:
        return bool(kernel32.TerminateProcess(h, 1))
    finally:
        kernel32.CloseHandle(h)


_DISPLAY_NAME_CACHE: Dict[str, str] = {}


def get_app_display_name(exe_path: str, fallback: str) -> str:
    """Extract official display name from PE version metadata via version.dll (cached)."""
    if not exe_path:
        return fallback
    cached = _DISPLAY_NAME_CACHE.get(exe_path)
    if cached is not None:
        return cached
    if not IS_WINDOWS or not os.path.exists(exe_path):
        return fallback
    try:
        size = version_dll.GetFileVersionInfoSizeW(exe_path, None)
        if size > 0:
            res = ctypes.create_string_buffer(size)
            if version_dll.GetFileVersionInfoW(exe_path, 0, size, res):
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
                            _DISPLAY_NAME_CACHE[exe_path] = val
                            return val
    except Exception:
        pass
    base = os.path.splitext(os.path.basename(exe_path))[0]
    _DISPLAY_NAME_CACHE[exe_path] = base
    return base


def get_foreground_process() -> Tuple[Optional[int], str, str]:
    """Return (pid, process_name, display_name) for the current foreground window."""
    if not IS_WINDOWS:
        return None, "System", "System"
    try:
        hwnd = user32.GetForegroundWindow()
        if hwnd:
            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if pid.value > 0:
                exe = get_process_exe(pid.value)
                name = os.path.basename(exe) if exe else f"PID-{pid.value}"
                disp = get_app_display_name(exe, name)
                return pid.value, name, disp
    except Exception:
        pass
    return None, "System", "System"


def is_core_os_service(proc_name: str, exe_path: str) -> bool:
    """Identify low-level Windows core services in System32 (Simplewall-inspired taxonomy)."""
    if not proc_name:
        return False
    p_low = proc_name.lower()
    if p_low not in CORE_OS_SYSTEM32_EXES:
        return False
    win_sys32 = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32").lower()
    return win_sys32 in (exe_path or "").lower()


@dataclass
class ProcessRecord:
    """Lightweight process descriptor compatible with downstream engines."""

    pid: int
    name: str
    ppid: int = 0
    exe: str = ""
    package_family_name: str = ""
    integrity_level: str = "Unknown"
    display_name: str = ""
    _cmdline: Optional[List[str]] = field(default=None, repr=False)

    @property
    def info(self) -> dict:
        return {
            "pid": self.pid,
            "name": self.name,
            "exe": self.exe,
            "ppid": self.ppid,
        }

    def cmdline(self) -> List[str]:
        if self._cmdline is None:
            self._cmdline = get_process_cmdline(self.pid)
        return self._cmdline


class ProcessSnapshotCache:
    """
    Efficient Toolhelp32 snapshotter that caches static per-PID metadata
    (exe path, display name, PackageFamilyName, integrity level, Chromium cmdline)
    across polling ticks and evicts exited PIDs.
    """

    def __init__(self) -> None:
        self._cache: Dict[Tuple[int, str], ProcessRecord] = {}

    def snapshot(self) -> List[ProcessRecord]:
        if not IS_WINDOWS:
            return []
        snap = kernel32.CreateToolhelp32Snapshot(0x00000002, 0)  # TH32CS_SNAPPROCESS
        if snap == -1 or not snap:
            return []

        pe = PROCESSENTRY32W()
        pe.dwSize = ctypes.sizeof(PROCESSENTRY32W)
        active_keys = set()
        results: List[ProcessRecord] = []

        try:
            if kernel32.Process32FirstW(snap, ctypes.byref(pe)):
                while True:
                    pid = int(pe.th32ProcessID)
                    name = (pe.szExeFile or "").strip()
                    ppid = int(pe.th32ParentProcessID)
                    if pid > 0 and name:
                        key = (pid, name)
                        active_keys.add(key)
                        rec = self._cache.get(key)
                        if rec is None:
                            exe = get_process_exe(pid) if pid > 4 else ""
                            pfn = get_package_family_name(pid) if ("windowsapps" in exe.lower()) else ""
                            integrity = get_token_integrity(pid)
                            disp = get_app_display_name(exe, name)
                            rec = ProcessRecord(
                                pid=pid,
                                name=name,
                                ppid=ppid,
                                exe=exe,
                                package_family_name=pfn,
                                integrity_level=integrity,
                                display_name=disp,
                            )
                            self._cache[key] = rec
                        results.append(rec)
                    if not kernel32.Process32NextW(snap, ctypes.byref(pe)):
                        break
        finally:
            kernel32.CloseHandle(snap)

        # Prune exited PIDs
        stale = [k for k in self._cache if k not in active_keys]
        for k in stale:
            del self._cache[k]

        return results


def iter_processes() -> List[ProcessRecord]:
    """One-shot process enumeration for standalone callers."""
    return ProcessSnapshotCache().snapshot()


if __name__ == "__main__":
    procs = iter_processes()
    summary = {
        "count": len(procs),
        "sample": [
            {
                "pid": p.pid,
                "name": p.name,
                "display_name": p.display_name,
                "integrity": p.integrity_level,
                "package_family_name": p.package_family_name,
                "exe": p.exe,
            }
            for p in procs[:15]
        ],
    }
    print(json.dumps(summary, indent=2))
