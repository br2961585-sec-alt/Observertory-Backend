"""
acquired.py - Self-Contained Observatory Telemetry Daemon (Zero External Dependencies)

All 7 telemetry engines plus the loopback control plane operate independently inside this single
portable file using only Python's standard library (Python 3.9+) and native Windows APIs
(kernel32, user32, advapi32, ntdll, shell32, version, ole32, rstrtmgr, winreg):

1. Win32 Process, Integrity & Termination Engine
   - Toolhelp32 snapshot with live PID metadata caching, PEB cmdline reader,
     MSIX/UWP GetPackageFamilyName, System Informer TokenIntegrityLevel,
     Simplewall-inspired core OS service filtering, and protected-process
     tree termination.
2. WASAPI Core Audio Capture Engine (pycaw-inspired)
   - Pure-ctypes COM vtable bindings querying active eCapture (microphone)
     endpoints for per-PID session state and device FriendlyName.
3. Windows ConsentStore Engine (PrivacyDot-inspired)
   - HKCU + HKLM CapabilityAccessManager\\ConsentStore scanner and safe
     Allow/Deny toggle for Packaged (per-app) and NonPackaged capabilities.
4. Windows Location Access Engine (PrivacyDot + lfsvc-inspired)
   - Independent HKCU + HKLM ConsentStore\\location usage/permission scanner
     paired with pure-ctypes advapi32 lfsvc (Geolocation Service) state query.
5. Personal Folder File Reach Engine (watchdog-inspired)
   - Kernel-pushed overlapped ReadDirectoryChangesW watcher (with os.scandir
     fallback) + Windows Restart Manager (rstrtmgr.dll) attribution.
6. Spatial Sunburst Hierarchy & PWA Resolver Engine
   - 4-tier radial sunburst classification, Chrome/Edge PWA .lnk resolver,
     and 30s TTL-cached host filesystem skeleton.
7. Zero-Dependency App Icon Extractor (Rings 2-4)
   - Pure Python PNG encoder paired with Shell32 SHGetFileInfoW/GetDIBits
     and Store AppxManifest.xml logo lookup cached to icons/.

Optional Control HTTP Server (`--serve`):
   - Token- and Origin-protected localhost server for dashboard telemetry,
     Task Manager-style End Task termination, and capability toggles.
"""
from __future__ import annotations

import argparse
import ctypes
import getpass
import hashlib
import http.server
import json
import os
import queue
import re
import secrets
import shutil
import struct
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import uuid
import webbrowser
import xml.etree.ElementTree as ET
import zlib
from collections import deque
from ctypes import wintypes
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

__version__ = "2.0.0"

IS_WINDOWS = sys.platform == "win32"
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(CURRENT_DIR, "collector.json")
PID_FILE = os.path.join(CURRENT_DIR, "acquired.pid")

CONSENT_STORE_BASE = r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore"
WINDOWS_EPOCH_DIFF = 116444736000000000

PSEUDO_OS_IDENTITIES = frozenset({
    "system",
    "registry",
    "memcompression",
    "secure system",
    "system idle process",
    "idle",
    "gameinput",
})

CORE_OS_SYSTEM32_EXES = frozenset({
    "svchost.exe",
    "lsass.exe",
    "csrss.exe",
    "services.exe",
    "wininit.exe",
    "smss.exe",
})

# Core Windows executables whose path may be hidden from non-admin OpenProcess(0x1000)
CORE_OS_PROTECTED_EXES = CORE_OS_SYSTEM32_EXES | frozenset({
    "dwm.exe",
    "fontdrvhost.exe",
    "winlogon.exe",
    "audiodg.exe",
    "conhost.exe",
    "sihost.exe",
    "ctfmon.exe",
    "taskhostw.exe",
    "spoolsv.exe",
    "dashost.exe",
    "searchindexer.exe",
    "aggregatorhost.exe",
})

INTEGRITY_LABELS = {
    0x0000: "Untrusted",
    0x1000: "Low",
    0x2000: "Medium",
    0x3000: "High",
    0x4000: "System",
}

AUDIO_SESSION_STATE_INACTIVE = 0
AUDIO_SESSION_STATE_ACTIVE = 1
AUDIO_SESSION_STATE_EXPIRED = 2

_AUDIO_STATE_NAMES = {
    AUDIO_SESSION_STATE_INACTIVE: "Inactive",
    AUDIO_SESSION_STATE_ACTIVE: "Active",
    AUDIO_SESSION_STATE_EXPIRED: "Expired",
}

_SERVICE_STATES = {
    1: "Stopped",
    2: "StartPending",
    3: "StopPending",
    4: "Running",
    5: "ContinuePending",
    6: "PausePending",
    7: "Paused",
}


# ===========================================================================
# Win32 / COM / Registry Native Bindings (64-bit pointer-safe ctypes)
# ===========================================================================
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


class _UNICODE_STRING(ctypes.Structure):
    _fields_ = [
        ("Length", wintypes.USHORT),
        ("MaximumLength", wintypes.USHORT),
        ("Buffer", ctypes.c_void_p),
    ]


class _SERVICE_STATUS(ctypes.Structure):
    _fields_ = [
        ("dwServiceType", wintypes.DWORD),
        ("dwCurrentState", wintypes.DWORD),
        ("dwControlsAccepted", wintypes.DWORD),
        ("dwWin32ExitCode", wintypes.DWORD),
        ("dwServiceSpecificExitCode", wintypes.DWORD),
        ("dwCheckPoint", wintypes.DWORD),
        ("dwWaitHint", wintypes.DWORD),
    ]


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


class _SHFILEINFOW(ctypes.Structure):
    _fields_ = [
        ("hIcon", wintypes.HICON),
        ("iIcon", ctypes.c_int),
        ("dwAttributes", wintypes.DWORD),
        ("szDisplayName", wintypes.WCHAR * 260),
        ("szTypeName", wintypes.WCHAR * 80),
    ]


class _ICONINFO(ctypes.Structure):
    _fields_ = [
        ("fIcon", wintypes.BOOL),
        ("xHotspot", wintypes.DWORD),
        ("yHotspot", wintypes.DWORD),
        ("hbmMask", wintypes.HBITMAP),
        ("hbmColor", wintypes.HBITMAP),
    ]


class _BITMAP(ctypes.Structure):
    _fields_ = [
        ("bmType", wintypes.LONG),
        ("bmWidth", wintypes.LONG),
        ("bmHeight", wintypes.LONG),
        ("bmWidthBytes", wintypes.LONG),
        ("bmPlanes", wintypes.WORD),
        ("bmBitsPixel", wintypes.WORD),
        ("bmBits", ctypes.c_void_p),
    ]


class _BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [
        ("biSize", wintypes.DWORD),
        ("biWidth", wintypes.LONG),
        ("biHeight", wintypes.LONG),
        ("biPlanes", wintypes.WORD),
        ("biBitCount", wintypes.WORD),
        ("biCompression", wintypes.DWORD),
        ("biSizeImage", wintypes.DWORD),
        ("biXPelsPerMeter", wintypes.LONG),
        ("biYPelsPerMeter", wintypes.LONG),
        ("biClrUsed", wintypes.DWORD),
        ("biClrImportant", wintypes.DWORD),
    ]


if IS_WINDOWS:
    _kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    _user32 = ctypes.WinDLL("user32", use_last_error=True)
    _gdi32 = ctypes.WinDLL("gdi32", use_last_error=True)
    _advapi32 = ctypes.WinDLL("advapi32", use_last_error=True)
    _ntdll = ctypes.WinDLL("ntdll", use_last_error=True)
    _shell32 = ctypes.WinDLL("shell32", use_last_error=True)
    _version = ctypes.WinDLL("version", use_last_error=True)
    _ole32 = ctypes.WinDLL("ole32", use_last_error=True)

    _kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    _kernel32.OpenProcess.restype = wintypes.HANDLE
    _kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    _kernel32.CloseHandle.restype = wintypes.BOOL
    _kernel32.QueryFullProcessImageNameW.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)
    ]
    _kernel32.QueryFullProcessImageNameW.restype = wintypes.BOOL
    if hasattr(_kernel32, "GetPackageFamilyName"):
        _kernel32.GetPackageFamilyName.argtypes = [
            wintypes.HANDLE, ctypes.POINTER(ctypes.c_uint32), wintypes.LPWSTR
        ]
        _kernel32.GetPackageFamilyName.restype = wintypes.LONG
    _kernel32.ReadProcessMemory.argtypes = [
        wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)
    ]
    _kernel32.ReadProcessMemory.restype = wintypes.BOOL
    _kernel32.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
    _kernel32.GetExitCodeProcess.restype = wintypes.BOOL
    _kernel32.TerminateProcess.argtypes = [wintypes.HANDLE, wintypes.UINT]
    _kernel32.TerminateProcess.restype = wintypes.BOOL
    _kernel32.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
    _kernel32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    _kernel32.Process32FirstW.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
    _kernel32.Process32FirstW.restype = wintypes.BOOL
    _kernel32.Process32NextW.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESSENTRY32W)]
    _kernel32.Process32NextW.restype = wintypes.BOOL
    _kernel32.LocalFree.argtypes = [ctypes.c_void_p]
    _kernel32.LocalFree.restype = ctypes.c_void_p
    _kernel32.GetLogicalDrives.argtypes = []
    _kernel32.GetLogicalDrives.restype = ctypes.c_uint32
    _kernel32.CreateFileW.argtypes = [
        wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p,
        wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE,
    ]
    _kernel32.CreateFileW.restype = wintypes.HANDLE
    _kernel32.CreateEventW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.BOOL, wintypes.LPCWSTR]
    _kernel32.CreateEventW.restype = wintypes.HANDLE
    _kernel32.ResetEvent.argtypes = [wintypes.HANDLE]
    _kernel32.ResetEvent.restype = wintypes.BOOL
    _kernel32.SetEvent.argtypes = [wintypes.HANDLE]
    _kernel32.SetEvent.restype = wintypes.BOOL
    _kernel32.CancelIo.argtypes = [wintypes.HANDLE]
    _kernel32.CancelIo.restype = wintypes.BOOL
    _kernel32.ReadDirectoryChangesW.argtypes = [
        wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD, wintypes.BOOL,
        wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), ctypes.c_void_p, ctypes.c_void_p,
    ]
    _kernel32.ReadDirectoryChangesW.restype = wintypes.BOOL
    _kernel32.WaitForMultipleObjects.argtypes = [
        wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE), wintypes.BOOL, wintypes.DWORD
    ]
    _kernel32.WaitForMultipleObjects.restype = wintypes.DWORD
    _kernel32.GetOverlappedResult.argtypes = [
        wintypes.HANDLE, ctypes.c_void_p, ctypes.POINTER(wintypes.DWORD), wintypes.BOOL
    ]
    _kernel32.GetOverlappedResult.restype = wintypes.BOOL

    _ntdll.NtQueryInformationProcess.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, ctypes.c_void_p, wintypes.ULONG, ctypes.POINTER(wintypes.ULONG)
    ]
    _ntdll.NtQueryInformationProcess.restype = ctypes.c_long

    _advapi32.OpenProcessToken.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE)
    ]
    _advapi32.OpenProcessToken.restype = wintypes.BOOL
    _advapi32.GetTokenInformation.argtypes = [
        wintypes.HANDLE, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)
    ]
    _advapi32.GetTokenInformation.restype = wintypes.BOOL
    _advapi32.GetSidSubAuthorityCount.argtypes = [ctypes.c_void_p]
    _advapi32.GetSidSubAuthorityCount.restype = ctypes.POINTER(ctypes.c_ubyte)
    _advapi32.GetSidSubAuthority.argtypes = [ctypes.c_void_p, wintypes.DWORD]
    _advapi32.GetSidSubAuthority.restype = ctypes.POINTER(wintypes.DWORD)
    _advapi32.OpenSCManagerW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD]
    _advapi32.OpenSCManagerW.restype = wintypes.HANDLE
    _advapi32.OpenServiceW.argtypes = [wintypes.HANDLE, wintypes.LPCWSTR, wintypes.DWORD]
    _advapi32.OpenServiceW.restype = wintypes.HANDLE
    _advapi32.QueryServiceStatus.argtypes = [wintypes.HANDLE, ctypes.POINTER(_SERVICE_STATUS)]
    _advapi32.QueryServiceStatus.restype = wintypes.BOOL
    _advapi32.CloseServiceHandle.argtypes = [wintypes.HANDLE]
    _advapi32.CloseServiceHandle.restype = wintypes.BOOL

    _user32.GetForegroundWindow.argtypes = []
    _user32.GetForegroundWindow.restype = wintypes.HWND
    _user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    _user32.GetWindowThreadProcessId.restype = wintypes.DWORD
    _user32.GetIconInfo.argtypes = [wintypes.HICON, ctypes.POINTER(_ICONINFO)]
    _user32.GetIconInfo.restype = wintypes.BOOL
    _user32.DestroyIcon.argtypes = [wintypes.HICON]
    _user32.DestroyIcon.restype = wintypes.BOOL

    _gdi32.GetObjectW.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p]
    _gdi32.GetObjectW.restype = ctypes.c_int
    _gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
    _gdi32.CreateCompatibleDC.restype = wintypes.HDC
    _gdi32.DeleteDC.argtypes = [wintypes.HDC]
    _gdi32.DeleteDC.restype = wintypes.BOOL
    _gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
    _gdi32.DeleteObject.restype = wintypes.BOOL
    _gdi32.GetDIBits.argtypes = [
        wintypes.HDC, wintypes.HBITMAP, wintypes.UINT, wintypes.UINT,
        ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT,
    ]
    _gdi32.GetDIBits.restype = ctypes.c_int

    _shell32.CommandLineToArgvW.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_int)]
    _shell32.CommandLineToArgvW.restype = ctypes.POINTER(wintypes.LPWSTR)
    _shell32.SHGetFileInfoW.argtypes = [
        wintypes.LPCWSTR, wintypes.DWORD, ctypes.POINTER(_SHFILEINFOW), wintypes.UINT, wintypes.UINT
    ]
    _shell32.SHGetFileInfoW.restype = ctypes.c_size_t
    if hasattr(_shell32, "ExtractIconExW"):
        _shell32.ExtractIconExW.argtypes = [
            wintypes.LPCWSTR,
            ctypes.c_int,
            ctypes.POINTER(wintypes.HICON),
            ctypes.POINTER(wintypes.HICON),
            wintypes.UINT,
        ]
        _shell32.ExtractIconExW.restype = wintypes.UINT

    _version.GetFileVersionInfoSizeW.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(wintypes.DWORD)]
    _version.GetFileVersionInfoSizeW.restype = wintypes.DWORD
    _version.GetFileVersionInfoW.argtypes = [
        wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p
    ]
    _version.GetFileVersionInfoW.restype = wintypes.BOOL
    _version.VerQueryValueW.argtypes = [
        ctypes.c_void_p, wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_void_p), ctypes.POINTER(wintypes.UINT)
    ]
    _version.VerQueryValueW.restype = wintypes.BOOL

    class GUID(ctypes.Structure):
        _fields_ = [
            ("Data1", wintypes.DWORD),
            ("Data2", wintypes.WORD),
            ("Data3", wintypes.WORD),
            ("Data4", ctypes.c_ubyte * 8),
        ]

        @classmethod
        def from_str(cls, raw: str) -> "GUID":
            u = uuid.UUID(raw)
            g = cls()
            g.Data1 = u.time_low
            g.Data2 = u.time_mid
            g.Data3 = u.time_hi_version
            for idx, byte in enumerate(u.bytes[8:]):
                g.Data4[idx] = byte
            return g

    class PROPERTYKEY(ctypes.Structure):
        _fields_ = [("fmtid", GUID), ("pid", wintypes.DWORD)]

    class PROPVARIANT(ctypes.Structure):
        _fields_ = [
            ("vt", wintypes.WORD),
            ("wReserved1", wintypes.WORD),
            ("wReserved2", wintypes.WORD),
            ("wReserved3", wintypes.WORD),
            ("val", ctypes.c_void_p),
            ("val2", ctypes.c_void_p),
        ]

    _ole32.CoInitializeEx.argtypes = [ctypes.c_void_p, wintypes.DWORD]
    _ole32.CoInitializeEx.restype = ctypes.c_long
    _ole32.CoUninitialize.argtypes = []
    _ole32.CoUninitialize.restype = None
    _ole32.CoCreateInstance.argtypes = [
        ctypes.POINTER(GUID),
        ctypes.c_void_p,
        wintypes.DWORD,
        ctypes.POINTER(GUID),
        ctypes.POINTER(ctypes.c_void_p),
    ]
    _ole32.CoCreateInstance.restype = ctypes.c_long
    _ole32.PropVariantClear.argtypes = [ctypes.POINTER(PROPVARIANT)]
    _ole32.PropVariantClear.restype = ctypes.c_long

    _CLSID_MMDeviceEnumerator = GUID.from_str("{BCDE0395-E52F-467C-8E3D-C4579291692E}")
    _IID_IMMDeviceEnumerator = GUID.from_str("{A95664D2-9614-4F35-A746-DE8DB63617E6}")
    _IID_IAudioSessionManager2 = GUID.from_str("{77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F}")
    _IID_IAudioSessionControl2 = GUID.from_str("{BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D}")
    _PKEY_Device_FriendlyName = PROPERTYKEY(GUID.from_str("{A45C254E-DF1C-4EFD-8020-67D146A850E0}"), 14)
else:  # pragma: no cover
    _kernel32 = _user32 = _gdi32 = _advapi32 = _ntdll = _shell32 = _version = _ole32 = None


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


# ===========================================================================
# ENGINE 1: Win32 Process, PEB Command-Line, PackageFamilyName & Integrity
# ===========================================================================
_DISPLAY_NAME_CACHE: Dict[str, str] = {}


def get_process_exe(pid: int) -> str:
    """Retrieve full executable path for a PID using QueryFullProcessImageNameW."""
    if not IS_WINDOWS or pid <= 4:
        return ""
    h = _kernel32.OpenProcess(0x1000, False, pid)
    if not h:
        return ""
    try:
        buf = ctypes.create_unicode_buffer(1024)
        size = wintypes.DWORD(1024)
        if _kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            return buf.value
    except Exception:
        pass
    finally:
        _kernel32.CloseHandle(h)
    return ""


def get_package_family_name(pid: int) -> str:
    """Resolve MSIX/UWP PackageFamilyName for a PID using kernel32.GetPackageFamilyName."""
    if not IS_WINDOWS or pid <= 4 or not hasattr(_kernel32, "GetPackageFamilyName"):
        return ""
    h = _kernel32.OpenProcess(0x1000, False, pid)
    if not h:
        return ""
    try:
        length = ctypes.c_uint32(0)
        rc = _kernel32.GetPackageFamilyName(h, ctypes.byref(length), None)
        if rc == 122 and length.value > 0:
            buf = ctypes.create_unicode_buffer(length.value)
            rc = _kernel32.GetPackageFamilyName(h, ctypes.byref(length), buf)
            if rc == 0:
                return buf.value
    except Exception:
        pass
    finally:
        _kernel32.CloseHandle(h)
    return ""


def get_token_integrity(pid: int) -> str:
    """Query Mandatory Integrity Level RID via OpenProcessToken + GetTokenInformation."""
    if not IS_WINDOWS or pid <= 4:
        return "System" if pid in (0, 4) else "Unknown"
    h_proc = _kernel32.OpenProcess(0x1000, False, pid)
    if not h_proc:
        return "Unknown"
    h_tok = wintypes.HANDLE()
    try:
        if not _advapi32.OpenProcessToken(h_proc, 0x0008, ctypes.byref(h_tok)):
            return "Unknown"
        try:
            req = wintypes.DWORD(0)
            _advapi32.GetTokenInformation(h_tok, 25, None, 0, ctypes.byref(req))
            if req.value == 0:
                return "Unknown"
            buf = ctypes.create_string_buffer(req.value)
            if not _advapi32.GetTokenInformation(h_tok, 25, buf, req.value, ctypes.byref(req)):
                return "Unknown"
            psid = ctypes.cast(buf, ctypes.POINTER(ctypes.c_void_p)).contents
            if not psid:
                return "Unknown"
            cnt_ptr = _advapi32.GetSidSubAuthorityCount(psid)
            if not cnt_ptr:
                return "Unknown"
            cnt = ctypes.cast(cnt_ptr, ctypes.POINTER(ctypes.c_ubyte)).contents.value
            if cnt == 0:
                return "Unknown"
            rid_ptr = _advapi32.GetSidSubAuthority(psid, cnt - 1)
            rid = ctypes.cast(rid_ptr, ctypes.POINTER(wintypes.DWORD)).contents.value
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
            _kernel32.CloseHandle(h_tok)
    except Exception:
        return "Unknown"
    finally:
        _kernel32.CloseHandle(h_proc)


def _split_windows_cmdline(raw: str) -> List[str]:
    if not raw:
        return []
    if IS_WINDOWS and _shell32 is not None:
        try:
            argc = ctypes.c_int()
            argv_ptr = _shell32.CommandLineToArgvW(raw, ctypes.byref(argc))
            if argv_ptr:
                try:
                    return [argv_ptr[i] for i in range(argc.value)]
                finally:
                    _kernel32.LocalFree(argv_ptr)
        except Exception:
            pass
    return raw.split()


def get_process_cmdline(pid: int) -> List[str]:
    """Read another process's command line from its PEB via NtQueryInformationProcess."""
    if not IS_WINDOWS or pid <= 4:
        return []
    h = _kernel32.OpenProcess(0x0410, False, pid)
    if not h:
        return []
    try:
        ptr_size = ctypes.sizeof(ctypes.c_void_p)
        pbi = (ctypes.c_void_p * 6)()
        ret_len = wintypes.ULONG()
        status = _ntdll.NtQueryInformationProcess(h, 0, pbi, ctypes.sizeof(pbi), ctypes.byref(ret_len))
        if status != 0 or not pbi[1]:
            return []
        peb_addr = pbi[1]
        proc_params_offset = 0x20 if ptr_size == 8 else 0x10
        cmdline_offset = 0x70 if ptr_size == 8 else 0x40

        params_ptr = ctypes.c_void_p()
        if not _kernel32.ReadProcessMemory(
            h, ctypes.c_void_p(peb_addr + proc_params_offset), ctypes.byref(params_ptr), ptr_size, None
        ) or not params_ptr.value:
            return []

        us = _UNICODE_STRING()
        if not _kernel32.ReadProcessMemory(
            h, ctypes.c_void_p(params_ptr.value + cmdline_offset), ctypes.byref(us), ctypes.sizeof(us), None
        ):
            return []
        if us.Length == 0 or us.Length > 32768 or not us.Buffer:
            return []
        buf = ctypes.create_unicode_buffer(us.Length // 2 + 1)
        if not _kernel32.ReadProcessMemory(h, ctypes.c_void_p(us.Buffer), buf, us.Length, None):
            return []
        return _split_windows_cmdline(buf.value)
    except Exception:
        return []
    finally:
        _kernel32.CloseHandle(h)


def pid_is_running(pid: int) -> bool:
    if not IS_WINDOWS or pid <= 0:
        return False
    h = _kernel32.OpenProcess(0x1000, False, pid)
    if not h:
        return False
    try:
        code = wintypes.DWORD()
        _kernel32.GetExitCodeProcess(h, ctypes.byref(code))
        return code.value == 259
    finally:
        _kernel32.CloseHandle(h)


def terminate_by_pid(pid: int) -> bool:
    if not IS_WINDOWS or pid <= 4:
        return False
    h = _kernel32.OpenProcess(0x0001, False, pid)
    if not h:
        return False
    try:
        return bool(_kernel32.TerminateProcess(h, 1))
    finally:
        _kernel32.CloseHandle(h)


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
        size = _version.GetFileVersionInfoSizeW(exe_path, None)
        if size > 0:
            res = ctypes.create_string_buffer(size)
            if _version.GetFileVersionInfoW(exe_path, 0, size, res):
                for sub in (
                    r"\StringFileInfo\040904b0\FileDescription",
                    r"\StringFileInfo\040904b0\ProductName",
                    r"\StringFileInfo\040904e4\FileDescription",
                    r"\StringFileInfo\000004b0\FileDescription",
                ):
                    p_buff = ctypes.c_void_p()
                    len_val = wintypes.UINT()
                    if (
                        _version.VerQueryValueW(res, sub, ctypes.byref(p_buff), ctypes.byref(len_val))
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
        hwnd = _user32.GetForegroundWindow()
        if hwnd:
            pid = wintypes.DWORD()
            _user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if pid.value > 0:
                exe = get_process_exe(pid.value)
                name = os.path.basename(exe) if exe else f"PID-{pid.value}"
                disp = get_app_display_name(exe, name)
                return int(pid.value), name, disp
    except Exception:
        pass
    return None, "System", "System"


def is_core_os_service(proc_name: str, exe_path: str) -> bool:
    if not proc_name:
        return False
    p_low = proc_name.lower()
    if p_low not in CORE_OS_SYSTEM32_EXES:
        return False
    if not exe_path:
        return True
    win_sys32 = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32").lower()
    return win_sys32 in exe_path.lower()


@dataclass
class ProcessRecord:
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
        return {"pid": self.pid, "name": self.name, "exe": self.exe, "ppid": self.ppid}

    def cmdline(self) -> List[str]:
        if self._cmdline is None:
            self._cmdline = get_process_cmdline(self.pid)
        return self._cmdline


class ProcessSnapshotCache:
    """Live Toolhelp32 snapshotter caching per-PID static metadata across ticks."""

    def __init__(self) -> None:
        self._cache: Dict[Tuple[int, str], ProcessRecord] = {}

    def snapshot(self) -> List[ProcessRecord]:
        if not IS_WINDOWS:
            return []
        snap = _kernel32.CreateToolhelp32Snapshot(0x00000002, 0)
        if snap == -1 or not snap:
            return []

        pe = PROCESSENTRY32W()
        pe.dwSize = ctypes.sizeof(PROCESSENTRY32W)
        active_keys = set()
        results: List[ProcessRecord] = []

        try:
            if _kernel32.Process32FirstW(snap, ctypes.byref(pe)):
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
                    if not _kernel32.Process32NextW(snap, ctypes.byref(pe)):
                        break
        finally:
            _kernel32.CloseHandle(snap)

        for stale in [k for k in self._cache if k not in active_keys]:
            del self._cache[stale]
        return results


def iter_processes() -> List[ProcessRecord]:
    return ProcessSnapshotCache().snapshot()


# ===========================================================================
# ENGINE 2: Pure-ctypes WASAPI Core Audio Capture Engine (pycaw-inspired)
# ===========================================================================
def _com_method(ptr: ctypes.c_void_p, vtable_idx: int, restype: Any, *argtypes: Any):
    vtbl = ctypes.cast(ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
    return ctypes.WINFUNCTYPE(restype, ctypes.c_void_p, *argtypes)(vtbl[vtable_idx])


def _com_release(ptr: ctypes.c_void_p) -> None:
    if ptr and ptr.value:
        try:
            _com_method(ptr, 2, wintypes.ULONG)(ptr)
        except Exception:
            pass


def _read_device_friendly_name(dev_ptr: ctypes.c_void_p) -> str:
    ps_ptr = ctypes.c_void_p()
    hr = _com_method(dev_ptr, 4, ctypes.c_long, wintypes.DWORD, ctypes.POINTER(ctypes.c_void_p))(
        dev_ptr, 0, ctypes.byref(ps_ptr)
    )
    if hr != 0 or not ps_ptr.value:
        return "Microphone"
    pv = PROPVARIANT()
    try:
        hr2 = _com_method(
            ps_ptr, 5, ctypes.c_long, ctypes.POINTER(PROPERTYKEY), ctypes.POINTER(PROPVARIANT)
        )(ps_ptr, ctypes.byref(_PKEY_Device_FriendlyName), ctypes.byref(pv))
        if hr2 == 0 and pv.vt == 31 and pv.val:
            return ctypes.wstring_at(pv.val)
    except Exception:
        pass
    finally:
        try:
            _ole32.PropVariantClear(ctypes.byref(pv))
        except Exception:
            pass
        _com_release(ps_ptr)
    return "Microphone"


def get_wasapi_audio_sessions() -> Dict[int, Dict[str, Any]]:
    """Enumerate active WASAPI capture (microphone) sessions keyed by PID."""
    sessions_by_pid: Dict[int, Dict[str, Any]] = {}
    if not IS_WINDOWS:
        return sessions_by_pid

    did_init = _ole32.CoInitializeEx(None, 0x0) in (0, 1)
    enum_ptr = ctypes.c_void_p()
    coll_ptr = ctypes.c_void_p()

    try:
        hr = _ole32.CoCreateInstance(
            ctypes.byref(_CLSID_MMDeviceEnumerator),
            None,
            0x17,
            ctypes.byref(_IID_IMMDeviceEnumerator),
            ctypes.byref(enum_ptr),
        )
        if hr != 0 or not enum_ptr.value:
            return sessions_by_pid

        hr = _com_method(
            enum_ptr, 3, ctypes.c_long, wintypes.UINT, wintypes.DWORD, ctypes.POINTER(ctypes.c_void_p)
        )(enum_ptr, 1, 1, ctypes.byref(coll_ptr))  # eCapture=1, DEVICE_STATE_ACTIVE=1
        if hr != 0 or not coll_ptr.value:
            return sessions_by_pid

        dev_count = wintypes.UINT(0)
        if _com_method(coll_ptr, 3, ctypes.c_long, ctypes.POINTER(wintypes.UINT))(
            coll_ptr, ctypes.byref(dev_count)
        ) != 0:
            return sessions_by_pid

        for i in range(dev_count.value):
            dev_ptr = ctypes.c_void_p()
            mgr_ptr = ctypes.c_void_p()
            sess_enum_ptr = ctypes.c_void_p()
            try:
                if _com_method(coll_ptr, 4, ctypes.c_long, wintypes.UINT, ctypes.POINTER(ctypes.c_void_p))(
                    coll_ptr, i, ctypes.byref(dev_ptr)
                ) != 0 or not dev_ptr.value:
                    continue

                friendly_name = _read_device_friendly_name(dev_ptr)
                if _com_method(
                    dev_ptr, 3, ctypes.c_long, ctypes.POINTER(GUID),
                    wintypes.DWORD, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p),
                )(dev_ptr, ctypes.byref(_IID_IAudioSessionManager2), 0x17, None, ctypes.byref(mgr_ptr)) != 0 or not mgr_ptr.value:
                    continue

                if _com_method(mgr_ptr, 5, ctypes.c_long, ctypes.POINTER(ctypes.c_void_p))(
                    mgr_ptr, ctypes.byref(sess_enum_ptr)
                ) != 0 or not sess_enum_ptr.value:
                    continue

                sess_count = ctypes.c_int(0)
                if _com_method(sess_enum_ptr, 3, ctypes.c_long, ctypes.POINTER(ctypes.c_int))(
                    sess_enum_ptr, ctypes.byref(sess_count)
                ) != 0:
                    continue

                for j in range(sess_count.value):
                    sctl_ptr = ctypes.c_void_p()
                    sctl2_ptr = ctypes.c_void_p()
                    try:
                        if _com_method(
                            sess_enum_ptr, 4, ctypes.c_long, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)
                        )(sess_enum_ptr, j, ctypes.byref(sctl_ptr)) != 0 or not sctl_ptr.value:
                            continue

                        state = ctypes.c_int(-1)
                        _com_method(sctl_ptr, 3, ctypes.c_long, ctypes.POINTER(ctypes.c_int))(
                            sctl_ptr, ctypes.byref(state)
                        )
                        if _com_method(
                            sctl_ptr, 0, ctypes.c_long, ctypes.POINTER(GUID), ctypes.POINTER(ctypes.c_void_p)
                        )(sctl_ptr, ctypes.byref(_IID_IAudioSessionControl2), ctypes.byref(sctl2_ptr)) != 0 or not sctl2_ptr.value:
                            continue

                        pid = wintypes.DWORD(0)
                        if _com_method(sctl2_ptr, 14, ctypes.c_long, ctypes.POINTER(wintypes.DWORD))(
                            sctl2_ptr, ctypes.byref(pid)
                        ) != 0 or pid.value == 0:
                            continue

                        is_active = state.value == AUDIO_SESSION_STATE_ACTIVE
                        existing = sessions_by_pid.get(pid.value)
                        if existing is None or (is_active and not existing.get("active")):
                            sessions_by_pid[pid.value] = {
                                "active": is_active,
                                "state": int(state.value),
                                "state_label": _AUDIO_STATE_NAMES.get(int(state.value), "Unknown"),
                                "device": friendly_name,
                                "is_capture": True,
                            }
                    finally:
                        _com_release(sctl2_ptr)
                        _com_release(sctl_ptr)
            finally:
                _com_release(sess_enum_ptr)
                _com_release(mgr_ptr)
                _com_release(dev_ptr)
    except Exception:
        pass
    finally:
        _com_release(coll_ptr)
        _com_release(enum_ptr)
        if did_init:
            try:
                _ole32.CoUninitialize()
            except Exception:
                pass

    return sessions_by_pid


# ===========================================================================
# ENGINE 3 & 4: ConsentStore Scanners (Mic/Webcam & Independent Location)
# ===========================================================================
def decode_app_identity(raw_key_name: str) -> str:
    """Restore '#' separators to backslashes for NonPackaged Win32 registry keys."""
    if not raw_key_name:
        return raw_key_name
    if raw_key_name.startswith("##"):
        return "\\\\" + raw_key_name[2:].replace("#", "\\")
    if len(raw_key_name) > 2 and raw_key_name[1] == ":" and "#" in raw_key_name:
        return raw_key_name.replace("#", "\\")
    if "#" in raw_key_name and raw_key_name[0].isalpha() and ":" in raw_key_name:
        return raw_key_name.replace("#", "\\")
    return raw_key_name


def normalize_path_key(path: str) -> str:
    if not path:
        return ""
    try:
        return os.path.normcase(os.path.normpath(path.strip()))
    except Exception:
        return path.strip().lower()


def _parse_consent_entry(
    capability: str,
    app_identity: str,
    reg_key: Any,
    is_packaged: bool,
    hive_label: str = "HKCU",
    default_permission: str = "Unknown",
    allow_permission_only: bool = False,
) -> Optional[Dict[str, Any]]:
    import winreg

    start = 0
    stop = 0
    has_timestamps = False
    try:
        start_val, _ = winreg.QueryValueEx(reg_key, "LastUsedTimeStart")
        stop_val, _ = winreg.QueryValueEx(reg_key, "LastUsedTimeStop")
        start = int(start_val)
        stop = int(stop_val)
        has_timestamps = True
    except (OSError, ValueError, TypeError):
        pass

    permission = default_permission
    has_perm = False
    try:
        perm_val, _ = winreg.QueryValueEx(reg_key, "Value")
        if perm_val is not None:
            permission = str(perm_val)
            has_perm = True
    except OSError:
        pass

    if not has_timestamps and not (allow_permission_only and has_perm):
        return None

    is_active = (start > 0) and (stop == 0 or stop < start)
    app_name = os.path.basename(app_identity) if not is_packaged else app_identity.split("_")[0]
    return {
        "capability": capability,
        "app_name": app_name,
        "identity": app_identity,
        "is_packaged": is_packaged,
        "is_active": is_active,
        "permission": permission,
        "source": hive_label,
        "start_raw": start,
        "stop_raw": stop,
        "last_start_time": filetime_to_datetime(start),
        "last_stop_time": (
            filetime_to_datetime(stop)
            if stop > 0
            else ("CURRENTLY STREAMING" if is_active else None)
        ),
    }


def _scan_consent_capability(
    capability: str, allow_permission_only: bool = False
) -> List[Dict[str, Any]]:
    """Shared HKCU + HKLM ConsentStore scanner supporting Packaged, NonPackaged, and ConsentV2Unverified."""
    if not IS_WINDOWS:
        return []
    import winreg

    by_identity: Dict[str, Dict[str, Any]] = {}
    base_path = f"{CONSENT_STORE_BASE}\\{capability}"
    hives = (
        ("HKCU", winreg.HKEY_CURRENT_USER),
        ("HKLM", winreg.HKEY_LOCAL_MACHINE),
    )

    def _record(entry: Dict[str, Any]) -> None:
        key = normalize_path_key(entry["identity"]) if not entry["is_packaged"] else entry["identity"].lower()
        prev = by_identity.get(key)
        if prev is None:
            by_identity[key] = entry
            return
        if entry["is_active"] and not prev["is_active"]:
            by_identity[key] = entry
        elif entry["is_active"] == prev["is_active"] and entry["start_raw"] > prev["start_raw"]:
            by_identity[key] = entry

    for hive_label, hive in hives:
        try:
            with winreg.OpenKey(hive, base_path) as cap_key:
                default_perm = "Unknown"
                try:
                    val, _ = winreg.QueryValueEx(cap_key, "Value")
                    if val is not None:
                        default_perm = str(val)
                except OSError:
                    pass

                num_subkeys, _, _ = winreg.QueryInfoKey(cap_key)
                for i in range(num_subkeys):
                    app_key_name = winreg.EnumKey(cap_key, i)
                    if app_key_name in ("NonPackaged", "ConsentV2Unverified"):
                        try:
                            with winreg.OpenKey(cap_key, app_key_name) as sub_key:
                                np_count, _, _ = winreg.QueryInfoKey(sub_key)
                                for j in range(np_count):
                                    sub_name = winreg.EnumKey(sub_key, j)
                                    decoded_path = decode_app_identity(sub_name)
                                    try:
                                        with winreg.OpenKey(sub_key, sub_name) as entry_key:
                                            entry = _parse_consent_entry(
                                                capability,
                                                decoded_path,
                                                entry_key,
                                                is_packaged=False,
                                                hive_label=hive_label,
                                                default_permission=default_perm,
                                                allow_permission_only=allow_permission_only,
                                            )
                                            if entry:
                                                _record(entry)
                                    except OSError:
                                        pass
                        except OSError:
                            pass
                        continue
                    try:
                        with winreg.OpenKey(cap_key, app_key_name) as entry_key:
                            entry = _parse_consent_entry(
                                capability,
                                app_key_name,
                                entry_key,
                                is_packaged=True,
                                hive_label=hive_label,
                                default_permission=default_perm,
                                allow_permission_only=allow_permission_only,
                            )
                            if entry:
                                _record(entry)
                    except OSError:
                        pass
        except OSError:
            pass

    return list(by_identity.values())


class ConsentStoreIndex:
    """Indexed matcher over ConsentStore records (exe path, PackageFamilyName, basename)."""

    def __init__(self, entries: List[Dict[str, Any]]) -> None:
        self.entries = entries
        self.by_path: Dict[str, Dict[str, Any]] = {}
        self.by_family: Dict[str, Dict[str, Any]] = {}
        self.by_basename: Dict[str, Dict[str, Any]] = {}

        for entry in entries:
            ident = entry["identity"]
            if entry["is_packaged"]:
                self._store_best(self.by_family, ident.lower(), entry)
                short_name = ident.split("_")[0].lower()
                if short_name:
                    self._store_best(self.by_family, short_name, entry)
            else:
                norm = normalize_path_key(ident)
                if norm:
                    self._store_best(self.by_path, norm, entry)
                base = os.path.basename(ident).lower()
                if base:
                    self._store_best(self.by_basename, base, entry)

    @staticmethod
    def _store_best(bucket: Dict[str, Dict[str, Any]], key: str, entry: Dict[str, Any]) -> None:
        prev = bucket.get(key)
        if prev is None:
            bucket[key] = entry
            return
        if entry.get("is_active") and not prev.get("is_active"):
            bucket[key] = entry
        elif entry.get("is_active") == prev.get("is_active") and entry.get("start_raw", 0) > prev.get("start_raw", 0):
            bucket[key] = entry

    def match(
        self, exe_path: str = "", proc_name: str = "", package_family_name: str = ""
    ) -> Optional[Dict[str, Any]]:
        if exe_path:
            hit = self.by_path.get(normalize_path_key(exe_path))
            if hit:
                return hit
        if package_family_name:
            hit = self.by_family.get(package_family_name.lower())
            if hit:
                return hit
        if proc_name:
            p_low = proc_name.lower()
            hit = self.by_family.get(p_low) or self.by_basename.get(p_low)
            if hit:
                return hit
        return None


def scan_consent_store(capability: str) -> List[Dict[str, Any]]:
    """Scan HKCU and HKLM ConsentStore for microphone/webcam/location (or any capability)."""
    return _scan_consent_capability(capability, allow_permission_only=True)


def get_nonpackaged_permissions() -> Dict[str, str]:
    """Read Windows desktop-wide (NonPackaged) consent permissions for mic, webcam, and location."""
    perms = {"microphone": "Unknown", "webcam": "Unknown", "location": "Unknown"}
    if not IS_WINDOWS:
        return perms
    import winreg

    for cap in ("microphone", "webcam", "location"):
        for sub in (f"{CONSENT_STORE_BASE}\\{cap}\\NonPackaged", f"{CONSENT_STORE_BASE}\\{cap}"):
            try:
                with winreg.OpenKey(winreg.HKEY_CURRENT_USER, sub) as key:
                    val, _ = winreg.QueryValueEx(key, "Value")
                    if val is not None:
                        perms[cap] = str(val)
                        break
            except OSError:
                continue
    return perms


def is_protected_process(pid: int, proc_name: str = "", integrity_level: str = "") -> bool:
    """Protect critical OS processes and self from Task-Manager termination."""
    if pid <= 4 or pid == os.getpid() or pid == os.getppid():
        return True
    if proc_name and proc_name.strip().lower() in CORE_OS_PROTECTED_EXES:
        return True
    if integrity_level == "System":
        return True
    return False


def terminate_by_pid_detailed(pid: int) -> str:
    """Terminate a PID via Win32 TerminateProcess, distinguishing access_denied vs not_running."""
    if not IS_WINDOWS or pid <= 4:
        return "protected"
    h = _kernel32.OpenProcess(0x0001 | 0x1000, False, pid)
    if not h:
        err = ctypes.get_last_error()
        if err == 5:  # ERROR_ACCESS_DENIED
            return "access_denied"
        if err == 87:  # ERROR_INVALID_PARAMETER (exited)
            return "not_running"
        h = _kernel32.OpenProcess(0x0001, False, pid)
        if not h:
            err2 = ctypes.get_last_error()
            return "access_denied" if err2 == 5 else "not_running"
    try:
        if _kernel32.TerminateProcess(h, 1):
            return "terminated"
        return "failed"
    finally:
        _kernel32.CloseHandle(h)


def terminate_app_processes(
    pids: List[int],
    include_children: bool = True,
    process_snapshot: Optional[List[Any]] = None,
) -> Dict[str, Any]:
    """
    Task-Manager-style app termination: expands child PIDs via ppid tree (optional)
    and refuses protected Windows core processes or self.
    """
    clean_seeds = sorted({int(p) for p in pids if isinstance(p, int) or str(p).isdigit()})
    if not clean_seeds:
        return {
            "ok": False,
            "terminated_pids": [],
            "access_denied_pids": [],
            "protected_pids": [],
            "not_running_pids": [],
            "message": "No valid PIDs provided.",
        }

    snaps = process_snapshot if process_snapshot is not None else ProcessSnapshotCache().snapshot()
    by_pid = {int(getattr(rec, "pid", 0)): rec for rec in snaps if getattr(rec, "pid", 0)}
    children_map: Dict[int, List[int]] = {}
    for rec in snaps:
        rec_ppid = int(getattr(rec, "ppid", 0) or 0)
        rec_pid = int(getattr(rec, "pid", 0) or 0)
        if rec_ppid > 0 and rec_pid > 0:
            children_map.setdefault(rec_ppid, []).append(rec_pid)

    target_pids: List[int] = []
    seen = set()
    queue = deque(clean_seeds)
    while queue:
        cur = queue.popleft()
        if cur in seen:
            continue
        seen.add(cur)
        target_pids.append(cur)
        if include_children:
            for child_pid in children_map.get(cur, ()):
                if child_pid not in seen:
                    queue.append(child_pid)

    terminated: List[int] = []
    denied: List[int] = []
    protected: List[int] = []
    not_running: List[int] = []

    # Terminate children before parents
    for pid in reversed(target_pids):
        rec = by_pid.get(pid)
        pname = getattr(rec, "name", "") if rec else ""
        integ = getattr(rec, "integrity_level", "") if rec else ""
        if is_protected_process(pid, pname, integ):
            protected.append(pid)
            continue
        outcome = terminate_by_pid_detailed(pid)
        if outcome == "terminated":
            terminated.append(pid)
        elif outcome == "access_denied":
            denied.append(pid)
        elif outcome == "not_running":
            not_running.append(pid)
        else:
            denied.append(pid)

    if protected and not terminated and not denied:
        return {
            "ok": False,
            "status_code": 403,
            "terminated_pids": terminated,
            "access_denied_pids": denied,
            "protected_pids": protected,
            "not_running_pids": not_running,
            "message": "Protected Windows core process cannot be terminated.",
        }

    if terminated:
        msg = f"Ended {len(terminated)} process{'es' if len(terminated) != 1 else ''}."
        if denied:
            msg += f" ({len(denied)} elevated process skipped — requires Admin)"
    elif denied:
        msg = "Access denied by Windows (run acquired.py as Administrator to end elevated apps)."
    else:
        msg = "Process has already exited."

    return {
        "ok": len(terminated) > 0,
        "status_code": 200 if (terminated or not denied) else 403,
        "terminated_pids": terminated,
        "access_denied_pids": denied,
        "protected_pids": protected,
        "not_running_pids": not_running,
        "message": msg,
    }


def _current_windows_filetime() -> int:
    return int(time.time() * 10000000) + WINDOWS_EPOCH_DIFF


def set_app_capability_permission(
    capability: str,
    state: str,
    package_family_name: str = "",
    confirm_nonpackaged: bool = False,
) -> Dict[str, Any]:
    """
    Toggle Windows ConsentStore permission ('Allow' or 'Deny') for 'microphone',
    'webcam', or 'location'. Packaged Store/MSIX apps are toggled per-app; Win32
    desktop apps share Windows's NonPackaged consent key unless explicitly confirmed.
    """
    cap = str(capability or "").strip().lower()
    if cap not in ("microphone", "webcam", "location"):
        return {"ok": False, "status_code": 400, "message": f"Unsupported capability: {capability}"}

    norm_state = str(state or "").strip().capitalize()
    if norm_state not in ("Allow", "Deny"):
        return {"ok": False, "status_code": 400, "message": f"State must be Allow or Deny, got {state}"}

    pfn = str(package_family_name or "").strip()
    if not pfn and not confirm_nonpackaged:
        return {
            "ok": False,
            "status_code": 409,
            "requires_scope_confirm": True,
            "scope": "nonpackaged_global",
            "capability": cap,
            "state": norm_state,
            "message": (
                f"Windows enforces {cap} permissions across all classic desktop (NonPackaged) apps together. "
                "Confirm to apply desktop-wide, or use End Task / Windows Privacy Settings."
            ),
        }

    if not IS_WINDOWS:
        return {"ok": False, "status_code": 501, "message": "Windows-only operation."}

    import winreg

    subkey_path = (
        f"{CONSENT_STORE_BASE}\\{cap}\\{pfn}"
        if pfn
        else f"{CONSENT_STORE_BASE}\\{cap}\\NonPackaged"
    )
    try:
        with winreg.CreateKeyEx(
            winreg.HKEY_CURRENT_USER, subkey_path, 0, winreg.KEY_SET_VALUE
        ) as key:
            winreg.SetValueEx(key, "Value", 0, winreg.REG_SZ, norm_state)
            winreg.SetValueEx(key, "LastSetTime", 0, winreg.REG_QWORD, _current_windows_filetime())
        scope_label = "packaged_app" if pfn else "nonpackaged_global"
        return {
            "ok": True,
            "status_code": 200,
            "scope": scope_label,
            "capability": cap,
            "state": norm_state,
            "target": pfn or "NonPackaged",
            "message": (
                f"{cap.capitalize()} set to {norm_state} for {pfn}."
                if pfn
                else f"Desktop-wide (NonPackaged) {cap} set to {norm_state}."
            ),
        }
    except OSError as exc:
        return {
            "ok": False,
            "status_code": 403,
            "message": f"Failed to update Windows ConsentStore ({exc}).",
        }


def open_privacy_settings(capability: str) -> Dict[str, Any]:
    uri_map = {
        "microphone": "ms-settings:privacy-microphone",
        "webcam": "ms-settings:privacy-webcam",
        "location": "ms-settings:privacy-location",
    }
    uri = uri_map.get(str(capability or "").strip().lower())
    if not uri:
        return {"ok": False, "status_code": 400, "message": f"Unknown capability: {capability}"}
    if not IS_WINDOWS:
        return {"ok": False, "status_code": 501, "message": "Windows-only operation."}
    try:
        os.startfile(uri)
        return {"ok": True, "status_code": 200, "uri": uri, "message": f"Opened Windows {capability} settings."}
    except Exception as exc:
        return {"ok": False, "status_code": 500, "message": str(exc)}


def build_consent_indexes() -> Tuple[ConsentStoreIndex, ConsentStoreIndex]:
    return (
        ConsentStoreIndex(scan_consent_store("microphone")),
        ConsentStoreIndex(scan_consent_store("webcam")),
    )


# --- ENGINE 4: Windows Location Access Engine (PrivacyDot + lfsvc-inspired) ---
def get_location_service_status() -> str:
    """Query Windows Geolocation Service (lfsvc) state cleanly via advapi32 SCM."""
    if not IS_WINDOWS:
        return "Unknown"
    scm = _advapi32.OpenSCManagerW(None, None, 0x0001)  # SC_MANAGER_CONNECT
    if not scm:
        return "Unknown"
    svc = None
    try:
        svc = _advapi32.OpenServiceW(scm, "lfsvc", 0x0004)  # SERVICE_QUERY_STATUS
        if not svc:
            return "Unknown"
        status = _SERVICE_STATUS()
        if _advapi32.QueryServiceStatus(svc, ctypes.byref(status)):
            return _SERVICE_STATES.get(int(status.dwCurrentState), "Unknown")
        return "Unknown"
    except Exception:
        return "Unknown"
    finally:
        if svc:
            _advapi32.CloseServiceHandle(svc)
        _advapi32.CloseServiceHandle(scm)


def get_global_location_consent() -> Dict[str, str]:
    """Read master location consent flags (Allow / Deny) from HKCU and HKLM."""
    result = {"hkcu_consent": "Unknown", "hklm_consent": "Unknown"}
    if not IS_WINDOWS:
        return result
    import winreg

    path = f"{CONSENT_STORE_BASE}\\location"
    for field_name, hive in (("hkcu_consent", winreg.HKEY_CURRENT_USER), ("hklm_consent", winreg.HKEY_LOCAL_MACHINE)):
        try:
            with winreg.OpenKey(hive, path) as key:
                val, _ = winreg.QueryValueEx(key, "Value")
                if val is not None:
                    result[field_name] = str(val)
        except OSError:
            pass
    return result


def scan_location_consent_store() -> List[Dict[str, Any]]:
    """Scan HKCU and HKLM ConsentStore\\location (timestamps + Allow/Deny/Prompt permissions)."""
    return _scan_consent_capability("location", allow_permission_only=True)


class LocationAccessIndex(ConsentStoreIndex):
    """Independent indexed matcher for Windows location capability records."""


# ===========================================================================
# ENGINE 7: Zero-Dependency App Icon Extractor (Rings 2-4, Pure PNG + Shell32)
# ===========================================================================
_ICON_MISSING = object()


def encode_rgba_png(width: int, height: int, rgba: bytes) -> bytes:
    """Encode raw top-down RGBA bytes into a valid PNG using only stdlib zlib/struct."""
    if width <= 0 or height <= 0:
        raise ValueError("Invalid icon dimensions")
    stride = width * 4
    expected = stride * height
    if len(rgba) != expected:
        raise ValueError(f"Expected {expected} RGBA bytes, got {len(rgba)}")

    scanlines = b"".join(b"\x00" + rgba[row * stride : (row + 1) * stride] for row in range(height))
    compressed = zlib.compress(scanlines, level=1)

    def _chunk(ctype: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
        return struct.pack("!I", len(data)) + ctype + data + struct.pack("!I", crc)

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", ihdr)
        + _chunk(b"IDAT", compressed)
        + _chunk(b"IEND", b"")
    )


def _read_bitmap_bgra(hdc: Any, hbm: Any, width: int, height: int) -> Optional[bytes]:
    bmi = _BITMAPINFOHEADER()
    bmi.biSize = ctypes.sizeof(_BITMAPINFOHEADER)
    bmi.biWidth = width
    bmi.biHeight = -height  # top-down DIB
    bmi.biPlanes = 1
    bmi.biBitCount = 32
    buf = ctypes.create_string_buffer(width * height * 4)
    lines = _gdi32.GetDIBits(hdc, hbm, 0, height, buf, ctypes.byref(bmi), 0)
    if lines <= 0:
        return None
    return buf.raw


def _hicon_to_png_bytes(hicon: int) -> Optional[bytes]:
    if not IS_WINDOWS or not hicon:
        return None
    ii = _ICONINFO()
    if not _user32.GetIconInfo(hicon, ctypes.byref(ii)):
        return None
    hdc = None
    try:
        target_bm = ii.hbmColor or ii.hbmMask
        if not target_bm:
            return None
        bm = _BITMAP()
        if not _gdi32.GetObjectW(target_bm, ctypes.sizeof(bm), ctypes.byref(bm)):
            return None
        w = int(bm.bmWidth)
        h = int(bm.bmHeight) if ii.hbmColor else max(1, int(bm.bmHeight) // 2)
        if w <= 0 or h <= 0 or w > 512 or h > 512:
            return None

        hdc = _gdi32.CreateCompatibleDC(None)
        if not hdc:
            return None

        if ii.hbmColor:
            raw_bgra = _read_bitmap_bgra(hdc, ii.hbmColor, w, h)
            if not raw_bgra:
                return None
            rgba = bytearray(raw_bgra)
            # Vectorized BGRA -> RGBA swap
            rgba[0::4], rgba[2::4] = rgba[2::4], rgba[0::4]
            if not any(rgba[3::4]) and ii.hbmMask:
                mask_bgra = _read_bitmap_bgra(hdc, ii.hbmMask, w, h)
                if mask_bgra:
                    for idx in range(0, len(rgba), 4):
                        rgba[idx + 3] = 0 if mask_bgra[idx] > 128 else 255
            elif not any(rgba[3::4]):
                rgba[3::4] = b"\xff" * (w * h)
        else:
            mask_bgra = _read_bitmap_bgra(hdc, ii.hbmMask, w, h)
            if not mask_bgra:
                return None
            rgba = bytearray(mask_bgra)
            for idx in range(0, len(rgba), 4):
                is_bg = mask_bgra[idx] > 128
                rgba[idx + 3] = 0 if is_bg else 255

        return encode_rgba_png(w, h, bytes(rgba))
    except Exception:
        return None
    finally:
        if hdc:
            _gdi32.DeleteDC(hdc)
        if ii.hbmColor:
            _gdi32.DeleteObject(ii.hbmColor)
        if ii.hbmMask:
            _gdi32.DeleteObject(ii.hbmMask)


def _find_appx_logo_png(exe_path: str) -> Optional[str]:
    """Locate crisp Store PNG logo from AppxManifest.xml in parent package dirs."""
    if not exe_path:
        return None
    cur = os.path.dirname(os.path.abspath(exe_path))
    manifest = None
    pkg_root = None
    for _ in range(3):
        candidate = os.path.join(cur, "AppxManifest.xml")
        if os.path.isfile(candidate):
            manifest = candidate
            pkg_root = cur
            break
        parent = os.path.dirname(cur)
        if parent == cur:
            break
        cur = parent
    if not manifest or not pkg_root:
        return None

    rel_candidates: List[str] = []
    try:
        tree = ET.parse(manifest)
        for elem in tree.iter():
            for attr_key, attr_val in elem.attrib.items():
                if attr_key.endswith("Square44x44Logo") or attr_key.endswith("Square150x150Logo"):
                    if attr_val:
                        rel_candidates.append(attr_val)
            if elem.tag.endswith("Logo") and elem.text:
                rel_candidates.append(elem.text.strip())
    except Exception:
        return None

    for rel in rel_candidates:
        rel_norm = rel.replace("/", os.sep)
        direct = os.path.join(pkg_root, rel_norm)
        stem, ext = os.path.splitext(direct)
        probes = [
            direct,
            f"{stem}.targetsize-48{ext}",
            f"{stem}.targetsize-32{ext}",
            f"{stem}.scale-100{ext}",
            f"{stem}.scale-125{ext}",
        ]
        asset_dir = os.path.dirname(direct)
        base_stem = os.path.basename(stem).lower()
        if os.path.isdir(asset_dir):
            try:
                for fn in os.listdir(asset_dir):
                    fn_low = fn.lower()
                    if fn_low.startswith(base_stem) and fn_low.endswith(".png") and "contrast" not in fn_low:
                        probes.append(os.path.join(asset_dir, fn))
            except OSError:
                pass
        for p in probes:
            if os.path.isfile(p):
                try:
                    with open(p, "rb") as fp:
                        if fp.read(8) == b"\x89PNG\r\n\x1a\n":
                            return p
                except OSError:
                    continue
    return None


_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_ICON_RETRY_TTL_SEC = 30.0


def _is_valid_png_file(path: str) -> bool:
    try:
        if not os.path.isfile(path) or os.path.getsize(path) <= 24:
            return False
        with open(path, "rb") as fp:
            return fp.read(8) == _PNG_SIGNATURE
    except OSError:
        return False


def _extract_hicon_png_for_path(candidate_path: str) -> Optional[bytes]:
    """Try SHGetFileInfoW (large/small) and ExtractIconExW for a binary or .lnk path."""
    if not IS_WINDOWS or not candidate_path:
        return None
    shfi = _SHFILEINFOW()
    for flags in (0x100, 0x101):  # SHGFI_ICON (large), SHGFI_ICON | SHGFI_SMALLICON
        try:
            ok = _shell32.SHGetFileInfoW(
                candidate_path, 0, ctypes.byref(shfi), ctypes.sizeof(shfi), flags
            )
            if ok and shfi.hIcon:
                try:
                    png_bytes = _hicon_to_png_bytes(shfi.hIcon)
                    if png_bytes:
                        return png_bytes
                finally:
                    _user32.DestroyIcon(shfi.hIcon)
        except Exception:
            continue

    if hasattr(_shell32, "ExtractIconExW"):
        h_large = wintypes.HICON()
        h_small = wintypes.HICON()
        try:
            count = _shell32.ExtractIconExW(
                candidate_path, 0, ctypes.byref(h_large), ctypes.byref(h_small), 1
            )
            if count > 0:
                for handle in (h_large.value, h_small.value):
                    if handle:
                        png_bytes = _hicon_to_png_bytes(handle)
                        if png_bytes:
                            return png_bytes
        except Exception:
            pass
        finally:
            if h_large.value:
                _user32.DestroyIcon(h_large.value)
            if h_small.value:
                _user32.DestroyIcon(h_small.value)
    return None


def extract_icon_to_png(
    launch_path: str, dest_png: str, fallback_path: Optional[str] = None
) -> bool:
    """Extract icon for an .exe, .lnk PWA, or Store package into a PNG file with fallbacks."""
    candidates: List[str] = []
    for raw_path in (launch_path, fallback_path):
        if raw_path and raw_path != "Unknown" and os.path.exists(raw_path):
            norm = os.path.abspath(raw_path)
            if norm not in candidates:
                candidates.append(norm)
    if not candidates:
        return False

    parent_dir = os.path.dirname(os.path.abspath(dest_png))
    if parent_dir:
        os.makedirs(parent_dir, exist_ok=True)
    tmp_png = f"{dest_png}.{threading.get_ident()}.tmp"

    for candidate in candidates:
        appx_png = _find_appx_logo_png(candidate)
        if appx_png:
            try:
                shutil.copy2(appx_png, tmp_png)
                os.replace(tmp_png, dest_png)
                return True
            except Exception:
                if os.path.exists(tmp_png):
                    try:
                        os.remove(tmp_png)
                    except OSError:
                        pass

    if not IS_WINDOWS:
        return False

    did_init = _ole32.CoInitializeEx(None, 0x0) in (0, 1)
    try:
        for candidate in candidates:
            png_bytes = _extract_hicon_png_for_path(candidate)
            if not png_bytes:
                continue
            with open(tmp_png, "wb") as fp:
                fp.write(png_bytes)
            os.replace(tmp_png, dest_png)
            return True
        return False
    except Exception:
        if os.path.exists(tmp_png):
            try:
                os.remove(tmp_png)
            except OSError:
                pass
        return False
    finally:
        if did_init:
            try:
                _ole32.CoUninitialize()
            except Exception:
                pass


class IconResolver:
    """
    Lightweight cached app-icon extractor for Rings 2, 3, and 4 ONLY.
    Uses bounded per-tick sync extraction + background worker + on-demand HTTP extraction.
    Never extracts icons for Ring 1 (Windows Core) or non-running entries.
    """

    def __init__(
        self,
        icons_dir: Optional[str] = None,
        url_prefix: Optional[str] = None,
        max_sync_per_tick: int = 8,
    ) -> None:
        env_icons_dir = os.environ.get("OBSERVATORY_ICONS_DIR", "").strip()
        self.icons_dir = os.path.abspath(
            icons_dir or env_icons_dir or os.path.join(CURRENT_DIR, "icons")
        )
        raw_prefix = "icons" if url_prefix is None else url_prefix
        self.url_prefix = raw_prefix.strip("/")
        self.max_sync_per_tick = max(1, int(max_sync_per_tick))
        self._sync_extracted_this_tick = 0
        self._mem_cache: Dict[str, Tuple[float, Optional[str]]] = {}
        self._known_sources: Dict[str, Tuple[str, str]] = {}
        self._pending_ids: set = set()
        self._lock = threading.Lock()
        self._queue: "queue.Queue[Optional[Tuple[str, str, str, str]]]" = queue.Queue(maxsize=256)
        self._worker_started = False

    def begin_tick(self) -> None:
        self._sync_extracted_this_tick = 0

    def _ensure_worker(self) -> None:
        with self._lock:
            if self._worker_started:
                return
            self._worker_started = True
            t = threading.Thread(
                target=self._worker_loop,
                name="ObservatoryIconWorker",
                daemon=True,
            )
            t.start()

    def _worker_loop(self) -> None:
        while True:
            item = self._queue.get()
            if item is None:
                self._queue.task_done()
                break
            norm_key, icon_id, launch_path, fallback_path = item
            try:
                dest_png = os.path.join(self.icons_dir, f"{icon_id}.png")
                rel_url = f"{self.url_prefix}/{icon_id}.png" if self.url_prefix else f"{icon_id}.png"
                if _is_valid_png_file(dest_png) or extract_icon_to_png(
                    launch_path, dest_png, fallback_path=fallback_path
                ):
                    with self._lock:
                        self._mem_cache[norm_key] = (time.monotonic(), rel_url)
                else:
                    with self._lock:
                        self._mem_cache[norm_key] = (time.monotonic(), None)
            except Exception:
                pass
            finally:
                with self._lock:
                    self._pending_ids.discard(icon_id)
                self._queue.task_done()

    def ensure_icon_by_id(self, icon_id: str) -> Optional[str]:
        clean_id = os.path.splitext(os.path.basename(str(icon_id or "").strip()))[0]
        if not clean_id or not re.match(r"^[a-zA-Z0-9._-]+$", clean_id):
            return None
        dest_png = os.path.join(self.icons_dir, f"{clean_id}.png")
        if _is_valid_png_file(dest_png):
            return dest_png
        with self._lock:
            source = self._known_sources.get(clean_id)
        if not source:
            return None
        launch_path, fallback_path = source
        if extract_icon_to_png(launch_path, dest_png, fallback_path=fallback_path) and _is_valid_png_file(dest_png):
            norm_key = normalize_path_key(launch_path)
            rel_url = f"{self.url_prefix}/{clean_id}.png" if self.url_prefix else f"{clean_id}.png"
            with self._lock:
                self._mem_cache[norm_key] = (time.monotonic(), rel_url)
            return dest_png
        return None

    def resolve_for_app(
        self,
        launch_path: str,
        ring: int,
        is_running: bool = True,
        fallback_path: str = "",
    ) -> Optional[str]:
        if not is_running or ring not in (2, 3, 4):
            return None
        if not launch_path or launch_path == "Unknown":
            if not fallback_path or fallback_path == "Unknown":
                return None
            launch_path = fallback_path

        norm_key = normalize_path_key(launch_path)
        now = time.monotonic()
        with self._lock:
            cached = self._mem_cache.get(norm_key, _ICON_MISSING)
            if cached is not _ICON_MISSING:
                cached_ts, cached_val = cached
                if cached_val is not None or (now - cached_ts) < _ICON_RETRY_TTL_SEC:
                    return cached_val

        icon_id = hashlib.sha1(norm_key.encode("utf-8", errors="ignore")).hexdigest()[:12]
        filename = f"{icon_id}.png"
        dest_png = os.path.join(self.icons_dir, filename)
        rel_url = f"{self.url_prefix}/{filename}" if self.url_prefix else filename

        with self._lock:
            self._known_sources[icon_id] = (launch_path, fallback_path or "")

        if _is_valid_png_file(dest_png):
            with self._lock:
                self._mem_cache[norm_key] = (now, rel_url)
            return rel_url

        has_source = os.path.exists(launch_path) or bool(
            fallback_path and os.path.exists(fallback_path)
        )
        if not has_source:
            with self._lock:
                self._mem_cache[norm_key] = (now, None)
            return None

        if self._sync_extracted_this_tick < self.max_sync_per_tick:
            self._sync_extracted_this_tick += 1
            if extract_icon_to_png(launch_path, dest_png, fallback_path=fallback_path):
                with self._lock:
                    self._mem_cache[norm_key] = (now, rel_url)
                return rel_url
            with self._lock:
                self._mem_cache[norm_key] = (now, None)
            return None

        # Beyond per-tick sync budget: queue asynchronously and return deterministic URL
        # (HTTP server will extract on demand if requested before worker completes).
        self._ensure_worker()
        with self._lock:
            if icon_id not in self._pending_ids:
                try:
                    self._queue.put_nowait((norm_key, icon_id, launch_path, fallback_path or ""))
                    self._pending_ids.add(icon_id)
                except queue.Full:
                    pass
        return rel_url


def get_icons_snapshot(icons_dir: Optional[str] = None) -> Dict[str, Any]:
    """Standalone snapshot listing extracted icons for active Ring 2-4 processes."""
    resolver = IconResolver(icons_dir=icons_dir)
    active_user = getpass.getuser()
    extracted: List[Dict[str, Any]] = []
    seen = set()
    for p in ProcessSnapshotCache().snapshot():
        if is_core_os_service(p.name, p.exe):
            continue
        launch_addr, is_pwa, pwa_name = get_app_launch_address(p)
        disp = pwa_name if (is_pwa and pwa_name) else (p.display_name or get_app_display_name(p.exe, p.name))
        sp = assign_ring_hierarchy(launch_addr, active_user=active_user, app_name=disp)
        if sp["ring"] == 1 or disp in seen:
            continue
        seen.add(disp)
        icon_url = resolver.resolve_for_app(launch_addr, sp["ring"], is_running=True)
        extracted.append({
            "app_name": disp,
            "ring": sp["ring"],
            "is_pwa": is_pwa,
            "path": launch_addr,
            "icon": icon_url,
        })
    return {
        "icons_dir": resolver.icons_dir,
        "total_ring2_4_apps": len(extracted),
        "icons_resolved": sum(1 for item in extracted if item["icon"]),
        "apps": extracted,
    }


def get_location_snapshot() -> Dict[str, Any]:
    """Standalone snapshot for independent Location Engine queries."""
    consent = get_global_location_consent()
    entries = scan_location_consent_store()
    active_entries = [e for e in entries if e.get("is_active")]
    return {
        "service_state": get_location_service_status(),
        "hkcu_consent": consent["hkcu_consent"],
        "hklm_consent": consent["hklm_consent"],
        "active_count": len(active_entries),
        "total_entries": len(entries),
        "active_apps": active_entries,
        "entries": entries,
    }


# ===========================================================================
# ENGINE 5: Personal Folder File Reach Engine (ReadDirectoryChangesW + Restart Mgr)
# ===========================================================================
_FILE_LIST_DIRECTORY = 0x0001
_FILE_SHARE_ALL = 0x00000001 | 0x00000002 | 0x00000004
_OPEN_EXISTING = 3
_FILE_FLAG_BACKUP_SEMANTICS = 0x02000000
_FILE_FLAG_OVERLAPPED = 0x40000000
_INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value
_NOTIFY_FILTER = 0x00000001 | 0x00000010 | 0x00000040

_ACTION_MAP = {
    1: "Created",
    2: "Deleted",
    3: "Modified",
    4: "Renamed",
    5: "Moved",
}


def get_processes_locking_file(filepath: str) -> List[Tuple[int, str]]:
    """Query Windows Restart Manager (rstrtmgr.dll) to find PIDs holding open file handles."""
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


def _parse_notify_buffer(raw_bytes: bytes) -> List[Tuple[str, str]]:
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
    """Watches sensitive user folders via overlapped ReadDirectoryChangesW + Restart Manager."""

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
        h_dir = _kernel32.CreateFileW(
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

        io_event = _kernel32.CreateEventW(None, True, False, None)
        buf = ctypes.create_string_buffer(32768)
        bytes_returned = wintypes.DWORD()

        try:
            while self._running:
                _kernel32.ResetEvent(io_event)
                ov = _OVERLAPPED()
                ov.hEvent = io_event
                if not _kernel32.ReadDirectoryChangesW(
                    h_dir, buf, len(buf), True, _NOTIFY_FILTER, ctypes.byref(bytes_returned), ctypes.byref(ov), None
                ):
                    break

                handles = (wintypes.HANDLE * 2)(self._stop_event_handle, io_event)
                wait_res = _kernel32.WaitForMultipleObjects(2, handles, False, 0xFFFFFFFF)
                if wait_res == 0 or not self._running:
                    _kernel32.CancelIo(h_dir)
                    break
                if wait_res != 1:
                    break

                transferred = wintypes.DWORD(0)
                if not _kernel32.GetOverlappedResult(h_dir, ctypes.byref(ov), ctypes.byref(transferred), False):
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
                _kernel32.CloseHandle(io_event)
            _kernel32.CloseHandle(h_dir)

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
            self._stop_event_handle = _kernel32.CreateEventW(None, True, False, None)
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
                t = threading.Thread(target=self._watch_folder_scandir_fallback, args=(cat, folder), daemon=True)
                t.start()
                self._threads.append(t)

    def record_file_event(self, folder_category: str, action: str, file_path: str) -> None:
        now_mono = time.monotonic()
        dedup_key = (file_path.lower(), action)
        with self.lock:
            if now_mono - self._dedup.get(dedup_key, 0.0) < 0.5:
                return
            self._dedup[dedup_key] = now_mono
            if len(self._dedup) > 512:
                cutoff = now_mono - 10.0
                self._dedup = {k: v for k, v in self._dedup.items() if v >= cutoff}

        locking = get_processes_locking_file(file_path) if action != "Deleted" else []
        if locking:
            pid, raw_app = locking[0]
            exe = get_process_exe(pid)
            process_name = os.path.basename(exe) if exe else raw_app
            display_name = get_app_display_name(exe, raw_app)
        else:
            pid, process_name, display_name = get_foreground_process()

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
                _kernel32.SetEvent(self._stop_event_handle)
            except Exception:
                pass
        for t in self._threads:
            t.join(timeout=1.0)
        self._threads.clear()
        if IS_WINDOWS and self._stop_event_handle:
            try:
                _kernel32.CloseHandle(self._stop_event_handle)
            except Exception:
                pass
            self._stop_event_handle = None


# ===========================================================================
# ENGINE 6: Spatial Sunburst Hierarchy & PWA Resolver Engine
# ===========================================================================
_CHROMIUM_BROWSERS = frozenset({"chrome.exe", "msedge.exe", "brave.exe", "opera.exe"})
_SECTOR_CACHE: Optional[Tuple[float, str, Dict[str, Any]]] = None
_SECTOR_CACHE_TTL = 30.0


class PWAShortcutResolver:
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
        app_data = os.environ.get("APPDATA") or (
            os.path.join(user_home, "AppData", "Roaming") if user_home else ""
        )
        candidates = (
            os.path.join(app_data, r"Microsoft\Windows\Start Menu\Programs\Chrome Apps") if app_data else "",
            os.path.join(app_data, r"Microsoft\Windows\Start Menu\Programs\Edge Apps") if app_data else "",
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
    basename_with_ext = os.path.basename(p).strip().lower()
    basename = os.path.splitext(basename_with_ext)[0]
    if (
        identity in PSEUDO_OS_IDENTITIES
        or basename in PSEUDO_OS_IDENTITIES
        or (not os.path.isabs(p) and basename_with_ext in CORE_OS_PROTECTED_EXES)
    ):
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
        loc_keys = ["Windows", "System32", app_name] if (parts and parts[0].lower() == "system32") else ["Windows", app_name]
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
    if not drive and os.sep not in p:
        return {
            "ring": 2,
            "zone": "Drive Space",
            "location_keys": ["System Services", app_name],
            "sector_path": ["System Services"],
            "full_address": p,
            "parent_dir": "",
            "is_pwa": False,
        }

    parts = [part for part in rest.split(os.sep) if part]
    top_folder = parts[0] if parts else "Drive Root"
    sector = [f"{drive}\\{top_folder}"] if drive else [top_folder]
    loc_keys = (
        [top_folder, parts[1], app_name]
        if (len(parts) > 2 and "program files" in top_folder.lower())
        else [top_folder, app_name]
    )

    return {
        "ring": 2,
        "zone": "Drive Space",
        "location_keys": loc_keys,
        "sector_path": sector,
        "full_address": p,
        "parent_dir": os.path.dirname(p),
        "is_pwa": is_pwa,
    }


def _list_active_drive_roots() -> List[str]:
    if IS_WINDOWS:
        try:
            mask = _kernel32.GetLogicalDrives()
            return [f"{chr(65 + i)}:\\" for i in range(26) if (mask & (1 << i))]
        except Exception:
            pass
    return []


def scan_user_sectors(active_user: Optional[str] = None, force_refresh: bool = False) -> Dict[str, Any]:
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
            profiles = [e for e in os.listdir(users_root) if os.path.isdir(os.path.join(users_root, e))]
        except Exception:
            profiles = [active_user, "Public"]
    if not profiles:
        profiles = [active_user]

    subdirs = [
        sd
        for sd in ("AppData", "Downloads", "Desktop", "Documents", "Pictures", "Music", "Videos")
        if os.path.exists(os.path.join(user_home, sd))
    ] or ["AppData", "Downloads", "Desktop", "Documents", "Pictures"]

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
            fallback_path = os.path.join(os.environ.get("SystemDrive", "C:"), fallback)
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


# ===========================================================================
# Correlation Engine (HardwareAccessChecker)
# ===========================================================================
def _merge_recent_files(existing_files: List[Dict[str, Any]], new_files: List[Dict[str, Any]]) -> None:
    seen = {(f.get("folder"), f.get("action"), f.get("filename"), f.get("time")) for f in existing_files}
    for item in new_files:
        sig = (item.get("folder"), item.get("action"), item.get("filename"), item.get("time"))
        if sig not in seen:
            existing_files.append(item)
            seen.add(sig)
    if len(existing_files) > 10:
        del existing_files[:-10]


def _pick_higher_integrity(current: str, candidate: str) -> str:
    rank = {"Unknown": 0, "Untrusted": 1, "Low": 2, "Medium": 3, "High": 4, "System": 5}
    return candidate if rank.get(candidate, 0) > rank.get(current, 0) else current


def _merge_location_block(target: Dict[str, Any], reg_loc: Optional[Dict[str, Any]]) -> None:
    if not reg_loc:
        return
    if reg_loc.get("is_active"):
        target["active"] = True
    if reg_loc.get("permission") and (target.get("permission") in (None, "Unknown") or reg_loc.get("is_active")):
        target["permission"] = reg_loc["permission"]
    if reg_loc.get("last_start_time") and (not target.get("last_start") or reg_loc.get("is_active")):
        target["last_start"] = reg_loc["last_start_time"]
        target["last_stop"] = reg_loc.get("last_stop_time")
    if reg_loc.get("source") and not target.get("source"):
        target["source"] = reg_loc["source"]


class HardwareAccessChecker:
    """Correlates processes, WASAPI, ConsentStore (mic/webcam), Location, and File Reach."""

    def __init__(
        self,
        process_cache: Optional[ProcessSnapshotCache] = None,
        use_wasapi: bool = True,
        use_consent_store: bool = True,
        use_location: bool = True,
        icon_resolver: Optional[IconResolver] = None,
    ) -> None:
        self.capabilities = ["microphone", "webcam", "location"]
        self.process_cache = process_cache or ProcessSnapshotCache()
        self.use_wasapi = use_wasapi
        self.use_consent_store = use_consent_store
        self.use_location = use_location
        self.icon_resolver = icon_resolver

    def get_wasapi_audio_sessions(self) -> Dict[int, Dict[str, Any]]:
        return get_wasapi_audio_sessions() if self.use_wasapi else {}

    def scan_consent_store(self, capability: str) -> List[Dict[str, Any]]:
        if capability == "location":
            return scan_location_consent_store() if self.use_location else []
        return scan_consent_store(capability) if self.use_consent_store else []

    def get_all_hardware_and_file_usage(
        self,
        file_tracker: Optional[FileReachTracker] = None,
        refresh_interval_sec: float = 1.5,
        icon_resolver: Optional[IconResolver] = None,
    ) -> Dict[str, Any]:
        wasapi_sessions = self.get_wasapi_audio_sessions()
        reg_mic_entries = self.scan_consent_store("microphone")
        reg_cam_entries = self.scan_consent_store("webcam")
        reg_loc_entries = self.scan_consent_store("location")

        if self.use_location:
            consent = get_global_location_consent()
            loc_status = {
                "service_state": get_location_service_status(),
                "hkcu_consent": consent["hkcu_consent"],
                "hklm_consent": consent["hklm_consent"],
            }
        else:
            loc_status = {"service_state": "Disabled", "hkcu_consent": "Unknown", "hklm_consent": "Unknown"}

        return self.correlate_snapshot(
            processes=self.process_cache.snapshot(),
            wasapi_sessions=wasapi_sessions,
            reg_mic_entries=reg_mic_entries,
            reg_cam_entries=reg_cam_entries,
            reg_loc_entries=reg_loc_entries,
            location_status=loc_status,
            file_summary=(
                file_tracker.get_summary()
                if file_tracker is not None
                else {"monitored_folders": [], "folder_counts": {}, "recent_events": [], "app_activity": {}}
            ),
            refresh_interval_sec=refresh_interval_sec,
            icon_resolver=icon_resolver if icon_resolver is not None else self.icon_resolver,
            nonpackaged_permissions=get_nonpackaged_permissions(),
        )

    def correlate_snapshot(
        self,
        processes: List[Any],
        wasapi_sessions: Dict[int, Dict[str, Any]],
        reg_mic_entries: List[Dict[str, Any]],
        reg_cam_entries: List[Dict[str, Any]],
        file_summary: Dict[str, Any],
        reg_loc_entries: Optional[List[Dict[str, Any]]] = None,
        location_status: Optional[Dict[str, str]] = None,
        refresh_interval_sec: float = 1.5,
        skeleton: Optional[Dict[str, Any]] = None,
        icon_resolver: Optional[IconResolver] = None,
        nonpackaged_permissions: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        reg_loc_list = reg_loc_entries or []
        np_perms = nonpackaged_permissions or {"microphone": "Unknown", "webcam": "Unknown", "location": "Unknown"}
        mic_index = ConsentStoreIndex(reg_mic_entries)
        cam_index = ConsentStoreIndex(reg_cam_entries)
        loc_index = LocationAccessIndex(reg_loc_list)
        app_file_map = file_summary.get("app_activity", {})
        active_user = getpass.getuser()
        active_resolver = icon_resolver if icon_resolver is not None else self.icon_resolver
        if active_resolver and hasattr(active_resolver, "begin_tick"):
            active_resolver.begin_tick()

        apps_by_name: Dict[str, Dict[str, Any]] = {}
        matched_reg_identities = set()

        for p in processes:
            try:
                proc_name = (getattr(p, "name", "") or "").strip()
                exe_path = (getattr(p, "exe", "") or "").strip()
                pid = int(getattr(p, "pid", 0) or 0)
                if not proc_name or pid <= 0 or is_core_os_service(proc_name, exe_path):
                    continue

                pkg_family = (getattr(p, "package_family_name", "") or "").strip()
                integrity = getattr(p, "integrity_level", "Unknown") or "Unknown"

                launch_addr, is_pwa, pwa_name = get_app_launch_address(p)
                cached_disp = getattr(p, "display_name", "") or ""
                display_name = (
                    pwa_name
                    if (is_pwa and pwa_name)
                    else (cached_disp or get_app_display_name(exe_path, proc_name))
                )
                spatial = assign_ring_hierarchy(launch_addr, active_user=active_user, app_name=display_name)

                wasapi_info = wasapi_sessions.get(pid) or {}
                wasapi_mic_active = bool(wasapi_info.get("active", False) and wasapi_info.get("is_capture", False))
                wasapi_has_session = wasapi_info.get("state") is not None
                wasapi_device = wasapi_info.get("device")

                reg_mic = mic_index.match(exe_path=exe_path, proc_name=proc_name, package_family_name=pkg_family)
                reg_cam = cam_index.match(exe_path=exe_path, proc_name=proc_name, package_family_name=pkg_family)
                reg_loc = loc_index.match(exe_path=exe_path, proc_name=proc_name, package_family_name=pkg_family)

                if reg_mic:
                    matched_reg_identities.add(("microphone", reg_mic["identity"].lower()))
                if reg_cam:
                    matched_reg_identities.add(("webcam", reg_cam["identity"].lower()))
                if reg_loc:
                    matched_reg_identities.add(("location", reg_loc["identity"].lower()))

                mic_active = wasapi_mic_active or (bool(reg_mic.get("is_active")) if reg_mic else False)
                cam_active = bool(reg_cam.get("is_active")) if reg_cam else False
                loc_active = bool(reg_loc.get("is_active")) if reg_loc else False

                mic_last_start = (
                    reg_mic["last_start_time"]
                    if reg_mic and reg_mic.get("last_start_time")
                    else ("WASAPI Session" if wasapi_has_session else None)
                )
                cam_last_start = reg_cam["last_start_time"] if reg_cam else None

                mic_perm = (
                    reg_mic.get("permission", "Unknown")
                    if reg_mic
                    else (np_perms.get("microphone", "Unknown") if not pkg_family else "Unknown")
                )
                cam_perm = (
                    reg_cam.get("permission", "Unknown")
                    if reg_cam
                    else (np_perms.get("webcam", "Unknown") if not pkg_family else "Unknown")
                )
                loc_perm = (
                    reg_loc.get("permission", "Unknown")
                    if reg_loc
                    else (np_perms.get("location", "Unknown") if not pkg_family else "Unknown")
                )

                file_events = app_file_map.get(display_name) or app_file_map.get(proc_name) or []
                folders_touched = sorted({e["folder"] for e in file_events if "folder" in e})

                group_key = display_name if display_name else proc_name
                if group_key not in apps_by_name:
                    icon_rel = (
                        active_resolver.resolve_for_app(
                            launch_addr, spatial["ring"], is_running=True, fallback_path=exe_path
                        )
                        if active_resolver
                        else None
                    )
                    loc_block = {
                        "active": loc_active,
                        "permission": loc_perm,
                        "last_start": reg_loc.get("last_start_time") if reg_loc else None,
                        "last_stop": reg_loc.get("last_stop_time") if reg_loc else None,
                        "source": reg_loc.get("source") if reg_loc else None,
                    }
                    apps_by_name[group_key] = {
                        "app_name": group_key,
                        "process_name": proc_name,
                        "path": launch_addr,
                        "exe_path": exe_path,
                        "package_family_name": pkg_family,
                        "per_app_permissions_supported": bool(pkg_family),
                        "icon": icon_rel,
                        "integrity_level": integrity,
                        "spatial": spatial,
                        "pids": [pid],
                        "primary_pid": pid,
                        "is_running": True,
                        "microphone": {
                            "active": mic_active,
                            "permission": mic_perm,
                            "last_start": mic_last_start,
                            "wasapi_session": wasapi_has_session,
                            "device": wasapi_device,
                        },
                        "webcam": {
                            "active": cam_active,
                            "permission": cam_perm,
                            "last_start": cam_last_start,
                        },
                        "location": loc_block,
                        "file_reach": {
                            "folders_touched": folders_touched,
                            "recent_files": list(file_events),
                            "has_access": len(folders_touched) > 0,
                        },
                    }
                else:
                    existing = apps_by_name[group_key]
                    if pid not in existing["pids"]:
                        existing["pids"].append(pid)
                    if pkg_family and not existing.get("package_family_name"):
                        existing["package_family_name"] = pkg_family
                        existing["per_app_permissions_supported"] = True
                    if not existing.get("icon") and active_resolver and existing["spatial"]["ring"] > 1:
                        existing["icon"] = active_resolver.resolve_for_app(
                            launch_addr,
                            existing["spatial"]["ring"],
                            is_running=True,
                            fallback_path=exe_path,
                        )
                    existing["integrity_level"] = _pick_higher_integrity(
                        existing.get("integrity_level", "Unknown"), integrity
                    )

                    mic_block = existing["microphone"]
                    if mic_active:
                        mic_block["active"] = True
                    if mic_perm != "Unknown" and (mic_block.get("permission") in (None, "Unknown") or mic_active):
                        mic_block["permission"] = mic_perm
                    if wasapi_has_session:
                        mic_block["wasapi_session"] = True
                    if wasapi_device and (wasapi_mic_active or not mic_block.get("device")):
                        mic_block["device"] = wasapi_device
                    if mic_last_start and (
                        not mic_block.get("last_start")
                        or (mic_block.get("last_start") == "WASAPI Session" and mic_last_start != "WASAPI Session")
                    ):
                        mic_block["last_start"] = mic_last_start

                    cam_block = existing["webcam"]
                    if cam_active:
                        cam_block["active"] = True
                    if cam_perm != "Unknown" and (cam_block.get("permission") in (None, "Unknown") or cam_active):
                        cam_block["permission"] = cam_perm
                    if cam_last_start and not cam_block.get("last_start"):
                        cam_block["last_start"] = cam_last_start

                    _merge_location_block(existing["location"], reg_loc)

                    if folders_touched:
                        for f_touched in folders_touched:
                            if f_touched not in existing["file_reach"]["folders_touched"]:
                                existing["file_reach"]["folders_touched"].append(f_touched)
                        _merge_recent_files(existing["file_reach"]["recent_files"], file_events)
                        existing["file_reach"]["has_access"] = True
            except Exception:
                continue

        # Merge stopped/historical ConsentStore apps across mic, webcam, and location
        prog_files = os.environ.get("ProgramFiles", r"C:\Program Files")
        for reg_entries, cap_name in (
            (reg_mic_entries, "microphone"),
            (reg_cam_entries, "webcam"),
            (reg_loc_list, "location"),
        ):
            for reg_item in reg_entries:
                ident = reg_item["identity"]
                if (cap_name, ident.lower()) in matched_reg_identities:
                    continue
                # Skip permission-only placeholders with zero usage history in stopped apps
                if not reg_item.get("is_active") and not reg_item.get("last_start_time"):
                    continue

                display_name = (
                    get_app_display_name(ident, reg_item["app_name"])
                    if not reg_item["is_packaged"]
                    else reg_item["app_name"]
                )
                existing = apps_by_name.get(display_name)
                if existing is None:
                    spatial_path = (
                        ident
                        if not reg_item["is_packaged"]
                        else os.path.join(prog_files, "WindowsApps", ident)
                    )
                    spatial = assign_ring_hierarchy(spatial_path, active_user=active_user, app_name=display_name)
                    loc_entry_block = {
                        "active": bool(reg_item["is_active"]) if cap_name == "location" else False,
                        "permission": reg_item.get("permission", "Unknown") if cap_name == "location" else "Unknown",
                        "last_start": reg_item["last_start_time"] if cap_name == "location" else None,
                        "last_stop": reg_item.get("last_stop_time") if cap_name == "location" else None,
                        "source": reg_item.get("source") if cap_name == "location" else None,
                    }
                    apps_by_name[display_name] = {
                        "app_name": display_name,
                        "process_name": reg_item["app_name"],
                        "path": ident,
                        "exe_path": ident,
                        "package_family_name": ident if reg_item["is_packaged"] else "",
                        "per_app_permissions_supported": bool(reg_item["is_packaged"]),
                        "icon": None,
                        "integrity_level": "Unknown",
                        "spatial": spatial,
                        "pids": [],
                        "primary_pid": None,
                        "is_running": False,
                        "microphone": {
                            "active": bool(reg_item["is_active"]) if cap_name == "microphone" else False,
                            "permission": reg_item.get("permission", "Unknown") if cap_name == "microphone" else "Unknown",
                            "last_start": reg_item["last_start_time"] if cap_name == "microphone" else None,
                            "wasapi_session": False,
                            "device": None,
                        },
                        "webcam": {
                            "active": bool(reg_item["is_active"]) if cap_name == "webcam" else False,
                            "permission": reg_item.get("permission", "Unknown") if cap_name == "webcam" else "Unknown",
                            "last_start": reg_item["last_start_time"] if cap_name == "webcam" else None,
                        },
                        "location": loc_entry_block,
                        "file_reach": {
                            "folders_touched": [],
                            "recent_files": [],
                            "has_access": False,
                        },
                    }
                elif not existing.get("is_running"):
                    if cap_name == "location":
                        _merge_location_block(existing["location"], reg_item)
                    else:
                        cap_block = existing[cap_name]
                        if reg_item.get("is_active"):
                            cap_block["active"] = True
                        if reg_item.get("permission") and cap_block.get("permission") in (None, "Unknown"):
                            cap_block["permission"] = reg_item["permission"]
                        if reg_item.get("last_start_time") and not cap_block.get("last_start"):
                            cap_block["last_start"] = reg_item["last_start_time"]

        apps_list = list(apps_by_name.values())

        def sort_priority(item: Dict[str, Any]) -> int:
            mic_data = item.get("microphone") or {}
            cam_data = item.get("webcam") or {}
            loc_data = item.get("location") or {}
            file_data = item.get("file_reach") or {}
            score = 0
            if mic_data.get("active") or cam_data.get("active"):
                score += 100
            if loc_data.get("active"):
                score += 85
            if file_data.get("has_access"):
                score += 70
            if mic_data.get("wasapi_session"):
                score += 40
            if mic_data.get("last_start") or cam_data.get("last_start") or loc_data.get("last_start"):
                score += 20
            if item.get("is_running"):
                score += 10
            return score

        apps_list.sort(key=sort_priority, reverse=True)

        active_count = sum(
            1
            for a in apps_list
            if (a.get("microphone") or {}).get("active") or (a.get("webcam") or {}).get("active")
        )
        active_location_count = sum(1 for a in apps_list if (a.get("location") or {}).get("active"))
        running_count = sum(1 for a in apps_list if a.get("is_running"))
        file_reach_count = sum(1 for a in apps_list if (a.get("file_reach") or {}).get("has_access"))

        now_ts = time.time()
        scan_time = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        interval_val = round(float(refresh_interval_sec), 3)
        resolved_loc_status = location_status or {
            "service_state": "Unknown",
            "hkcu_consent": "Unknown",
            "hklm_consent": "Unknown",
        }

        meta_dict = {
            "version": __version__,
            "timestamp": now_ts,
            "scan_time": scan_time,
            "refresh_interval_sec": interval_val,
            "active_user": active_user,
            "total_apps_tracked": len(apps_list),
            "running_apps_count": running_count,
            "active_hardware_count": active_count,
            "active_location_count": active_location_count,
            "apps_with_file_reach": file_reach_count,
        }
        if active_resolver is not None:
            meta_dict["icons_dir"] = active_resolver.icons_dir

        return {
            "meta": meta_dict,
            "timestamp": now_ts,
            "scan_time": scan_time,
            "refresh_interval_sec": interval_val,
            "total_apps_tracked": len(apps_list),
            "active_hardware_count": active_count,
            "active_location_count": active_location_count,
            "running_apps_count": running_count,
            "apps_with_file_reach": file_reach_count,
            "location_status": resolved_loc_status,
            "nonpackaged_permissions": np_perms,
            "skeleton": skeleton if skeleton is not None else scan_user_sectors(active_user=active_user),
            "file_summary": file_summary,
            "apps": apps_list,
        }


# ===========================================================================
# Localhost Static + Task-Manager / Permission Control Server (--serve)
# ===========================================================================
def create_control_http_server(
    runtime_dir: str,
    token: Optional[str] = None,
    port: Optional[int] = None,
    host: Optional[str] = None,
    icons_dir: Optional[str] = None,
    state_file: Optional[str] = None,
    icon_resolver: Optional[IconResolver] = None,
    on_terminate: Any = None,
    on_permission: Any = None,
    on_open_settings: Any = None,
    on_after_action: Any = None,
) -> Tuple[http.server.ThreadingHTTPServer, int, str]:
    """Create a loopback/host-configurable ThreadingHTTPServer serving UI files, icons, and /api/*."""
    ctrl_token = token or secrets.token_urlsafe(24)
    bind_host = (host if host is not None else os.environ.get("OBSERVATORY_HOST", "")).strip() or "127.0.0.1"
    if port is None:
        env_port = os.environ.get("OBSERVATORY_PORT", "").strip()
        bind_port = int(env_port) if env_port.isdigit() else 8765
    else:
        bind_port = int(port)
    resolved_icons_dir = os.path.abspath(
        icons_dir
        or (icon_resolver.icons_dir if icon_resolver else "")
        or os.environ.get("OBSERVATORY_ICONS_DIR", "").strip()
        or os.path.join(runtime_dir, "icons")
    )
    resolved_state_file = os.path.abspath(
        state_file or os.path.join(runtime_dir, "collector.json")
    )
    active_icon_resolver = icon_resolver or IconResolver(icons_dir=resolved_icons_dir)
    extra_origins = {
        o.strip().rstrip("/")
        for o in os.environ.get("OBSERVATORY_ALLOWED_ORIGINS", "").split(",")
        if o.strip()
    }
    term_fn = on_terminate or (lambda pids, include_children=True: terminate_app_processes(pids, include_children))
    perm_fn = on_permission or (
        lambda cap, state, pfn="", confirm=False: set_app_capability_permission(cap, state, pfn, confirm)
    )
    settings_fn = on_open_settings or open_privacy_settings

    class _ObservatoryHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            super().__init__(*args, directory=runtime_dir, **kwargs)

        def log_message(self, format: str, *args: Any) -> None:  # pragma: no cover
            return

        def end_headers(self) -> None:
            path = (self.path or "").split("?", 1)[0]
            if path.endswith(".json") or path.startswith("/api/"):
                self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            super().end_headers()

        def _is_allowed_origin(self) -> bool:
            bound_port = self.server.server_address[1]
            bound_addr = self.server.server_address[0]
            origin = self.headers.get("Origin")
            if not origin:
                return True
            clean_origin = origin.rstrip("/")
            allowed = {
                f"http://127.0.0.1:{bound_port}",
                f"http://localhost:{bound_port}",
                f"http://{bound_addr}:{bound_port}",
            } | extra_origins
            return clean_origin in allowed

        def _send_json(self, code: int, data: Dict[str, Any]) -> None:
            body = json.dumps(data).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _send_bytes(
            self,
            code: int,
            payload: bytes,
            content_type: str,
            cache_control: Optional[str] = None,
        ) -> None:
            self.send_response(code)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(payload)))
            if cache_control:
                self.send_header("Cache-Control", cache_control)
            self.end_headers()
            self.wfile.write(payload)

        def _serve_icon_file(self, icon_file: str) -> None:
            safe_name = os.path.basename(icon_file.strip())
            if not safe_name or not re.match(r"^[a-zA-Z0-9._-]+\.png$", safe_name, re.IGNORECASE):
                self._send_json(400, {"ok": False, "message": "Invalid icon filename."})
                return
            candidate = os.path.join(resolved_icons_dir, safe_name)
            if not _is_valid_png_file(candidate):
                extracted = active_icon_resolver.ensure_icon_by_id(safe_name)
                if extracted:
                    candidate = extracted
            if not _is_valid_png_file(candidate):
                self._send_json(404, {"ok": False, "message": "Icon not found."})
                return
            try:
                with open(candidate, "rb") as fp:
                    data = fp.read()
                self._send_bytes(200, data, "image/png", "public, max-age=300")
            except OSError:
                self._send_json(404, {"ok": False, "message": "Icon unavailable."})

        def _read_json_body(self) -> Optional[Dict[str, Any]]:
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                return None
            if length <= 0 or length > 65536:
                return None
            raw = self.rfile.read(length)
            try:
                obj = json.loads(raw.decode("utf-8"))
                return obj if isinstance(obj, dict) else None
            except Exception:
                return None

        def do_GET(self) -> None:
            parsed = urllib.parse.urlsplit(self.path or "")
            path = parsed.path
            if path == "/api/capabilities":
                if not self._is_allowed_origin():
                    self._send_json(403, {"ok": False, "message": "Cross-origin request rejected."})
                    return
                bound_addr, actual_port = self.server.server_address[:2]
                self._send_json(
                    200,
                    {
                        "control_enabled": True,
                        "token": ctrl_token,
                        "pid": os.getpid(),
                        "host": bound_addr,
                        "port": int(actual_port),
                        "icons_dir": resolved_icons_dir,
                        "collector_path": resolved_state_file,
                        "can_terminate": True,
                        "can_toggle_permissions": True,
                    },
                )
                return

            if path == "/collector.json":
                if not os.path.isfile(resolved_state_file):
                    self._send_json(404, {"ok": False, "message": "collector.json not ready."})
                    return
                try:
                    with open(resolved_state_file, "rb") as fp:
                        raw_json = fp.read()
                    self._send_bytes(200, raw_json, "application/json; charset=utf-8")
                except OSError:
                    self._send_json(503, {"ok": False, "message": "Failed to read collector.json."})
                return

            icon_prefix = f"/{active_icon_resolver.url_prefix}/" if active_icon_resolver.url_prefix else "/icons/"
            if path.startswith(icon_prefix) or path.startswith("/icons/"):
                rel_name = path.rsplit("/", 1)[-1]
                self._serve_icon_file(rel_name)
                return

            if path == "/api/icon":
                qs = urllib.parse.parse_qs(parsed.query)
                icon_id = (qs.get("id") or [""])[0]
                if icon_id:
                    self._serve_icon_file(f"{os.path.splitext(icon_id)[0]}.png")
                    return
                raw_target = (qs.get("path") or [""])[0]
                if raw_target:
                    resolved_rel = active_icon_resolver.resolve_for_app(raw_target, ring=4, is_running=True)
                    if resolved_rel:
                        self._serve_icon_file(os.path.basename(resolved_rel))
                        return
                self._send_json(404, {"ok": False, "message": "Icon not found."})
                return

            super().do_GET()

        def do_POST(self) -> None:
            if not self._is_allowed_origin():
                self._send_json(403, {"ok": False, "message": "Cross-origin request rejected."})
                return
            if self.headers.get("X-Observatory-Token") != ctrl_token:
                self._send_json(403, {"ok": False, "message": "Invalid or missing control token."})
                return

            path = (self.path or "").split("?", 1)[0]
            body = self._read_json_body()
            if body is None:
                self._send_json(400, {"ok": False, "message": "Invalid JSON body."})
                return

            if path == "/api/terminate":
                pids = body.get("pids")
                if not isinstance(pids, list):
                    self._send_json(400, {"ok": False, "message": "Expected 'pids' list."})
                    return
                include_children = bool(body.get("include_children", True))
                res = term_fn(pids, include_children)
                if on_after_action and res.get("terminated_pids"):
                    try:
                        on_after_action()
                    except Exception:
                        pass
                self._send_json(int(res.get("status_code", 200)), res)
                return

            if path == "/api/permission":
                cap = str(body.get("capability") or "")
                state = str(body.get("state") or "")
                pfn = str(body.get("package_family_name") or "")
                confirm_np = bool(body.get("confirm_nonpackaged", False))
                res = perm_fn(cap, state, pfn, confirm_np)
                if on_after_action and res.get("ok"):
                    try:
                        on_after_action()
                    except Exception:
                        pass
                self._send_json(int(res.get("status_code", 200)), res)
                return

            if path == "/api/open-settings":
                cap = str(body.get("capability") or "")
                res = settings_fn(cap)
                self._send_json(int(res.get("status_code", 200)), res)
                return

            self._send_json(404, {"ok": False, "message": f"Unknown API endpoint: {path}"})

    # Bind to requested port or find first available in port..port+10, then ephemeral 0
    candidate_ports = [0] if bind_port == 0 else list(range(bind_port, bind_port + 11)) + [0]
    last_err: Optional[Exception] = None
    for p in candidate_ports:
        try:
            srv = http.server.ThreadingHTTPServer((bind_host, p), _ObservatoryHandler)
            return srv, int(srv.server_address[1]), ctrl_token
        except OSError as exc:
            last_err = exc
    raise last_err if last_err is not None else OSError(f"Unable to bind HTTP server on {bind_host}:{bind_port}")


# ===========================================================================
# Daemon Lifecycle, CLI & Atomic JSON Writer
# ===========================================================================
def resolve_runtime_dir(explicit_dir: Optional[str] = None) -> str:
    if explicit_dir:
        return os.path.abspath(explicit_dir)
    if getattr(sys, "frozen", False):
        return os.path.dirname(os.path.abspath(sys.executable))
    entry = sys.argv[0] if sys.argv else ""
    if entry and entry.lower().endswith((".pyz", ".exe")):
        return os.path.dirname(os.path.abspath(entry))
    if os.path.exists(os.path.join(CURRENT_DIR, "collector.json")):
        return CURRENT_DIR
    return os.getcwd()


def get_running_daemon_pid(pid_file: str = PID_FILE) -> Optional[int]:
    current_pid = os.getpid()
    if os.path.exists(pid_file):
        try:
            with open(pid_file, "r", encoding="utf-8") as f:
                content = f.read().strip()
            if content.isdigit():
                pid = int(content)
                if pid != current_pid and pid_is_running(pid):
                    return pid
        except Exception:
            pass

    for proc in ProcessSnapshotCache().snapshot():
        try:
            if proc.pid == current_pid:
                continue
            if "python" in proc.name.lower():
                cmd = proc.cmdline()
                if any(
                    token in str(arg).lower()
                    for arg in cmd
                    for token in ("acquired.py", "observatory_backend", "observatory-daemon")
                ):
                    return proc.pid
        except Exception:
            continue
    return None


def ensure_daemon_running(interval_sec: float = 1.5, base_dir: Optional[str] = None) -> Tuple[bool, int]:
    runtime_dir = resolve_runtime_dir(base_dir or CURRENT_DIR)
    pid_file = os.path.join(runtime_dir, "acquired.pid")
    running_pid = get_running_daemon_pid(pid_file)
    if running_pid:
        return True, running_pid

    creation_flags = 0
    if IS_WINDOWS:
        creation_flags = subprocess.CREATE_NO_WINDOW | subprocess.DETACHED_PROCESS

    proc = subprocess.Popen(
        [sys.executable, os.path.abspath(__file__), str(interval_sec), "--background"],
        cwd=runtime_dir,
        creationflags=creation_flags,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        close_fds=True,
    )
    try:
        with open(pid_file, "w", encoding="utf-8") as f:
            f.write(str(proc.pid))
    except Exception:
        pass
    return False, proc.pid


def atomic_write_json(target_path: str, payload: Dict[str, Any], retries: int = 5) -> None:
    parent = os.path.dirname(os.path.abspath(target_path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    temp_file = f"{target_path}.tmp"
    with open(temp_file, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    last_err: Optional[Exception] = None
    for attempt in range(retries):
        try:
            os.replace(temp_file, target_path)
            return
        except PermissionError as err:
            last_err = err
            time.sleep(0.05 * (attempt + 1))
    if last_err is not None:
        raise last_err


def run_daemon(
    interval_sec: float = 1.5,
    is_background: bool = False,
    output_path: Optional[str] = None,
    base_dir: Optional[str] = None,
    once: bool = False,
    serve: bool = False,
    port: Optional[int] = None,
    host: Optional[str] = None,
    open_ui: bool = False,
) -> int:
    runtime_dir = resolve_runtime_dir(base_dir)
    state_file = os.path.abspath(output_path) if output_path else os.path.join(runtime_dir, "collector.json")
    pid_file = os.path.join(runtime_dir, "acquired.pid")
    server_state_files = list({
        os.path.join(runtime_dir, "acquired.server.json"),
        os.path.join(os.path.dirname(state_file), "acquired.server.json"),
    })

    if not once:
        existing_pid = get_running_daemon_pid(pid_file)
        if existing_pid:
            if is_background:
                return 0
            print(f"[*] Found existing daemon (PID: {existing_pid}). Taking over as interactive session...")
            try:
                terminate_by_pid(existing_pid)
                time.sleep(0.3)
            except Exception:
                pass
        try:
            with open(pid_file, "w", encoding="utf-8") as f:
                f.write(str(os.getpid()))
        except Exception:
            pass

    file_tracker = FileReachTracker()
    if not once:
        file_tracker.start()

    env_icons_dir = os.environ.get("OBSERVATORY_ICONS_DIR", "").strip()
    icons_dir = os.path.abspath(env_icons_dir or os.path.join(os.path.dirname(state_file), "icons"))
    icon_resolver = IconResolver(icons_dir=icons_dir)
    checker = HardwareAccessChecker(icon_resolver=icon_resolver)
    refresh_lock = threading.Lock()
    wake_event = threading.Event()
    http_server: Optional[http.server.ThreadingHTTPServer] = None
    http_thread: Optional[threading.Thread] = None

    def _run_one_tick(tick_num: int) -> Dict[str, Any]:
        with refresh_lock:
            data = checker.get_all_hardware_and_file_usage(
                file_tracker=file_tracker,
                refresh_interval_sec=interval_sec,
            )
            atomic_write_json(state_file, data)
            return data

    # Write initial snapshot before opening HTTP server / browser
    data = _run_one_tick(1)

    if serve and not once:
        http_server, bound_port, _ = create_control_http_server(
            runtime_dir=runtime_dir,
            port=port,
            host=host,
            icons_dir=icons_dir,
            state_file=state_file,
            icon_resolver=icon_resolver,
            on_after_action=wake_event.set,
        )
        bound_host = str(http_server.server_address[0])
        connect_host = "127.0.0.1" if bound_host in ("0.0.0.0", "::", "") else bound_host
        server_url = f"http://{connect_host}:{bound_port}"
        server_info = {
            "host": connect_host,
            "bind_host": bound_host,
            "port": bound_port,
            "url": server_url,
            "icons_dir": icons_dir,
            "collector_path": state_file,
            "pid": os.getpid(),
        }
        for sf in server_state_files:
            try:
                atomic_write_json(sf, server_info)
            except Exception:
                pass
        http_thread = threading.Thread(
            target=http_server.serve_forever,
            name="ObservatoryControlHTTP",
            daemon=True,
        )
        http_thread.start()
        ui_url = f"{server_url}/reference/"
        print(f"\n[*] Observatory: acquired.py daemon + control server running (PID: {os.getpid()})")
        print(f"[*] Radar UI & Control API : {ui_url}")
        if open_ui:
            try:
                webbrowser.open(ui_url)
            except Exception:
                pass
    elif not once:
        print(f"\n[*] Observatory: acquired.py daemon running (PID: {os.getpid()})")

    if not once:
        print("[*] Engines: Win32/PEB + WASAPI + ConsentStore + Location (lfsvc) + ReadDirectoryChangesW + Icons")
        print(f"[*] State file target: {state_file}")
        print("[*] Press Ctrl+C to stop.\n" + "-" * 85)

    iteration = 0
    try:
        while True:
            iteration += 1
            if iteration > 1:
                data = _run_one_tick(iteration)

            active_hw = [
                f"{a['app_name']}"
                for a in data["apps"]
                if (a.get("microphone") or {}).get("active") or (a.get("webcam") or {}).get("active")
            ]
            active_loc = [
                f"{a['app_name']}"
                for a in data["apps"]
                if (a.get("location") or {}).get("active")
            ]
            file_apps = [
                f"{a['app_name']} -> {','.join((a.get('file_reach') or {}).get('folders_touched', []))}"
                for a in data["apps"]
                if (a.get("file_reach") or {}).get("has_access")
            ]

            status_parts: List[str] = []
            if active_hw:
                status_parts.append(f"HW ACTIVE: {', '.join(active_hw)}")
            if active_loc:
                status_parts.append(f"LOC ACTIVE: {', '.join(active_loc)}")
            if file_apps:
                status_parts.append(f"FILES: {', '.join(file_apps[:2])}")
            if not status_parts:
                status_parts.append("Quiet")

            print(
                f"[{data['scan_time']}] Tick #{iteration:<3} | Tracked: {data['total_apps_tracked']:<2} | "
                f"Running: {data['running_apps_count']:<2} | [{' | '.join(status_parts)}]"
            )

            if once:
                break
            wake_event.wait(interval_sec)
            wake_event.clear()

    except KeyboardInterrupt:
        print("\n[*] acquired.py daemon stopped gracefully.")
    except Exception as exc:
        print(f"\n[!] Unexpected error in daemon: {exc}")
        traceback.print_exc()
        if not is_background and not once:
            input("\nPress Enter to exit...")
        return 1
    finally:
        if http_server is not None:
            try:
                http_server.shutdown()
                http_server.server_close()
            except Exception:
                pass
            for sf in server_state_files:
                try:
                    if os.path.exists(sf):
                        with open(sf, "r", encoding="utf-8") as f:
                            info = json.load(f)
                        if info.get("pid") == os.getpid():
                            os.remove(sf)
                except Exception:
                    pass
        file_tracker.stop()
        if not once and os.path.exists(pid_file):
            try:
                with open(pid_file, "r", encoding="utf-8") as f:
                    if f.read().strip() == str(os.getpid()):
                        os.remove(pid_file)
            except Exception:
                pass
    return 0


def _run_standalone_engine(engine_name: str) -> int:
    if engine_name == "process":
        procs = iter_processes()
        print(json.dumps({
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
        }, indent=2))
    elif engine_name == "wasapi":
        print(json.dumps(get_wasapi_audio_sessions(), indent=2))
    elif engine_name == "consent":
        print(json.dumps({
            "microphone": scan_consent_store("microphone"),
            "webcam": scan_consent_store("webcam"),
        }, indent=2))
    elif engine_name == "location":
        print(json.dumps(get_location_snapshot(), indent=2))
    elif engine_name == "file":
        tracker = FileReachTracker()
        tracker.start()
        try:
            time.sleep(1.5)
            print(json.dumps(tracker.get_summary(), indent=2))
        finally:
            tracker.stop()
    elif engine_name == "spatial":
        print(json.dumps(scan_user_sectors(force_refresh=True), indent=2))
    elif engine_name == "icons":
        print(json.dumps(get_icons_snapshot(), indent=2))
    return 0


def parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="acquired.py",
        description="Observatory self-contained Windows telemetry daemon",
    )
    parser.add_argument(
        "positional_interval",
        nargs="?",
        type=float,
        default=None,
        help="Optional polling interval in seconds (e.g. 1.5)",
    )
    parser.add_argument("-i", "--interval", type=float, default=None, help="Polling interval in seconds")
    parser.add_argument("-o", "--output", type=str, default=None, help="Path to output collector.json")
    parser.add_argument("--background", action="store_true", help="Run non-interactively in background")
    parser.add_argument("--once", action="store_true", help="Run a single telemetry snapshot and exit")
    parser.add_argument("--serve", action="store_true", help="Serve UI files and Task-Manager/permission API")
    parser.add_argument("--host", type=str, default=None, help="Bind host for --serve (env OBSERVATORY_HOST or 127.0.0.1)")
    parser.add_argument("--port", type=int, default=None, help="Bind port for --serve (env OBSERVATORY_PORT, 0=auto, default 8765)")
    parser.add_argument("--open-ui", action="store_true", help="Open browser to /reference/ when --serve starts")
    parser.add_argument(
        "--engine",
        choices=("process", "wasapi", "consent", "location", "file", "spatial", "icons"),
        default=None,
        help="Run a single independent telemetry engine and print JSON output",
    )
    return parser.parse_args(argv)


def main(argv: Optional[List[str]] = None, base_dir: Optional[str] = None) -> int:
    args = parse_args(argv)
    if args.engine:
        return _run_standalone_engine(args.engine)
    interval = args.interval if args.interval is not None else (
        args.positional_interval if args.positional_interval is not None else 1.5
    )
    if interval <= 0.1:
        interval = 0.2
    return run_daemon(
        interval_sec=interval,
        is_background=args.background,
        output_path=args.output,
        base_dir=base_dir,
        once=args.once,
        serve=args.serve,
        port=args.port,
        host=args.host,
        open_ui=args.open_ui,
    )


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:], base_dir=CURRENT_DIR))
