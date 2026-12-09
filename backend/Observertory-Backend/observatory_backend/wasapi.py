"""
wasapi.py - Independent zero-dependency WASAPI Core Audio capture engine.

Pure Python ctypes COM vtable bindings (inspired by AndreMiras/pycaw) requiring
neither pycaw nor comtypes. Queries active eCapture (microphone) endpoints and
returns per-PID audio session state and device FriendlyName.
"""
from __future__ import annotations

import ctypes
import json
import sys
import uuid
from ctypes import wintypes
from typing import Any, Dict

IS_WINDOWS = sys.platform == "win32"

# AudioSessionState enum (audiopolicy.h)
AUDIO_SESSION_STATE_INACTIVE = 0
AUDIO_SESSION_STATE_ACTIVE = 1
AUDIO_SESSION_STATE_EXPIRED = 2

_STATE_NAMES = {
    AUDIO_SESSION_STATE_INACTIVE: "Inactive",
    AUDIO_SESSION_STATE_ACTIVE: "Active",
    AUDIO_SESSION_STATE_EXPIRED: "Expired",
}

if IS_WINDOWS:
    ole32 = ctypes.WinDLL("ole32", use_last_error=True)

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

    ole32.CoInitializeEx.argtypes = [ctypes.c_void_p, wintypes.DWORD]
    ole32.CoInitializeEx.restype = ctypes.c_long
    ole32.CoUninitialize.argtypes = []
    ole32.CoUninitialize.restype = None
    ole32.CoCreateInstance.argtypes = [
        ctypes.POINTER(GUID),
        ctypes.c_void_p,
        wintypes.DWORD,
        ctypes.POINTER(GUID),
        ctypes.POINTER(ctypes.c_void_p),
    ]
    ole32.CoCreateInstance.restype = ctypes.c_long
    ole32.PropVariantClear.argtypes = [ctypes.POINTER(PROPVARIANT)]
    ole32.PropVariantClear.restype = ctypes.c_long

    CLSID_MMDeviceEnumerator = GUID.from_str("{BCDE0395-E52F-467C-8E3D-C4579291692E}")
    IID_IMMDeviceEnumerator = GUID.from_str("{A95664D2-9614-4F35-A746-DE8DB63617E6}")
    IID_IAudioSessionManager2 = GUID.from_str("{77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F}")
    IID_IAudioSessionControl2 = GUID.from_str("{BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D}")
    PKEY_Device_FriendlyName = PROPERTYKEY(GUID.from_str("{A45C254E-DF1C-4EFD-8020-67D146A850E0}"), 14)

    _CLSCTX_ALL = 0x17
    _E_CAPTURE = 1
    _DEVICE_STATE_ACTIVE = 1
    _STGM_READ = 0
    _VT_LPWSTR = 31

    def _com_method(ptr: ctypes.c_void_p, vtable_idx: int, restype: Any, *argtypes: Any):
        vtbl = ctypes.cast(ptr, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
        return ctypes.WINFUNCTYPE(restype, ctypes.c_void_p, *argtypes)(vtbl[vtable_idx])

    def _release(ptr: ctypes.c_void_p) -> None:
        if ptr and ptr.value:
            try:
                _com_method(ptr, 2, wintypes.ULONG)(ptr)
            except Exception:
                pass


def _ensure_com_initialized() -> bool:
    """Initialize COM on the calling thread; returns True if we should CoUninitialize later."""
    if not IS_WINDOWS:
        return False
    # COINIT_MULTITHREADED = 0x0
    hr = ole32.CoInitializeEx(None, 0x0)
    # S_OK (0) or S_FALSE (1) mean we increased the refcount; RPC_E_CHANGED_MODE (0x80010106) means already init'd
    return hr in (0, 1)


def _read_device_friendly_name(dev_ptr: ctypes.c_void_p) -> str:
    ps_ptr = ctypes.c_void_p()
    # IMMDevice::OpenPropertyStore is vtable index 4
    hr = _com_method(dev_ptr, 4, ctypes.c_long, wintypes.DWORD, ctypes.POINTER(ctypes.c_void_p))(
        dev_ptr, _STGM_READ, ctypes.byref(ps_ptr)
    )
    if hr != 0 or not ps_ptr.value:
        return "Microphone"
    pv = PROPVARIANT()
    try:
        # IPropertyStore::GetValue is vtable index 5
        hr2 = _com_method(
            ps_ptr, 5, ctypes.c_long, ctypes.POINTER(PROPERTYKEY), ctypes.POINTER(PROPVARIANT)
        )(ps_ptr, ctypes.byref(PKEY_Device_FriendlyName), ctypes.byref(pv))
        if hr2 == 0 and pv.vt == _VT_LPWSTR and pv.val:
            return ctypes.wstring_at(pv.val)
    except Exception:
        pass
    finally:
        try:
            ole32.PropVariantClear(ctypes.byref(pv))
        except Exception:
            pass
        _release(ps_ptr)
    return "Microphone"


def get_wasapi_audio_sessions() -> Dict[int, Dict[str, Any]]:
    """
    Enumerate active Windows WASAPI capture (microphone) sessions keyed by PID.

    Returns:
        dict[pid -> {
            "active": bool,
            "state": int,
            "state_label": str,
            "device": str,
            "is_capture": True,
        }]
    """
    sessions_by_pid: Dict[int, Dict[str, Any]] = {}
    if not IS_WINDOWS:
        return sessions_by_pid

    did_init = _ensure_com_initialized()
    enum_ptr = ctypes.c_void_p()
    coll_ptr = ctypes.c_void_p()

    try:
        hr = ole32.CoCreateInstance(
            ctypes.byref(CLSID_MMDeviceEnumerator),
            None,
            _CLSCTX_ALL,
            ctypes.byref(IID_IMMDeviceEnumerator),
            ctypes.byref(enum_ptr),
        )
        if hr != 0 or not enum_ptr.value:
            return sessions_by_pid

        # IMMDeviceEnumerator::EnumAudioEndpoints = vtable 3
        hr = _com_method(
            enum_ptr, 3, ctypes.c_long, wintypes.UINT, wintypes.DWORD, ctypes.POINTER(ctypes.c_void_p)
        )(enum_ptr, _E_CAPTURE, _DEVICE_STATE_ACTIVE, ctypes.byref(coll_ptr))
        if hr != 0 or not coll_ptr.value:
            return sessions_by_pid

        dev_count = wintypes.UINT(0)
        # IMMDeviceCollection::GetCount = vtable 3
        hr = _com_method(coll_ptr, 3, ctypes.c_long, ctypes.POINTER(wintypes.UINT))(
            coll_ptr, ctypes.byref(dev_count)
        )
        if hr != 0:
            return sessions_by_pid

        for i in range(dev_count.value):
            dev_ptr = ctypes.c_void_p()
            mgr_ptr = ctypes.c_void_p()
            sess_enum_ptr = ctypes.c_void_p()
            try:
                # IMMDeviceCollection::Item = vtable 4
                hr = _com_method(coll_ptr, 4, ctypes.c_long, wintypes.UINT, ctypes.POINTER(ctypes.c_void_p))(
                    coll_ptr, i, ctypes.byref(dev_ptr)
                )
                if hr != 0 or not dev_ptr.value:
                    continue

                friendly_name = _read_device_friendly_name(dev_ptr)

                # IMMDevice::Activate = vtable 3
                hr = _com_method(
                    dev_ptr,
                    3,
                    ctypes.c_long,
                    ctypes.POINTER(GUID),
                    wintypes.DWORD,
                    ctypes.c_void_p,
                    ctypes.POINTER(ctypes.c_void_p),
                )(dev_ptr, ctypes.byref(IID_IAudioSessionManager2), _CLSCTX_ALL, None, ctypes.byref(mgr_ptr))
                if hr != 0 or not mgr_ptr.value:
                    continue

                # IAudioSessionManager2::GetSessionEnumerator = vtable 5
                hr = _com_method(mgr_ptr, 5, ctypes.c_long, ctypes.POINTER(ctypes.c_void_p))(
                    mgr_ptr, ctypes.byref(sess_enum_ptr)
                )
                if hr != 0 or not sess_enum_ptr.value:
                    continue

                sess_count = ctypes.c_int(0)
                # IAudioSessionEnumerator::GetCount = vtable 3
                hr = _com_method(sess_enum_ptr, 3, ctypes.c_long, ctypes.POINTER(ctypes.c_int))(
                    sess_enum_ptr, ctypes.byref(sess_count)
                )
                if hr != 0:
                    continue

                for j in range(sess_count.value):
                    sctl_ptr = ctypes.c_void_p()
                    sctl2_ptr = ctypes.c_void_p()
                    try:
                        # IAudioSessionEnumerator::GetSession = vtable 4
                        hr = _com_method(
                            sess_enum_ptr, 4, ctypes.c_long, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)
                        )(sess_enum_ptr, j, ctypes.byref(sctl_ptr))
                        if hr != 0 or not sctl_ptr.value:
                            continue

                        state = ctypes.c_int(-1)
                        # IAudioSessionControl::GetState = vtable 3
                        _com_method(sctl_ptr, 3, ctypes.c_long, ctypes.POINTER(ctypes.c_int))(
                            sctl_ptr, ctypes.byref(state)
                        )

                        # IUnknown::QueryInterface = vtable 0 for IAudioSessionControl2
                        hr = _com_method(
                            sctl_ptr, 0, ctypes.c_long, ctypes.POINTER(GUID), ctypes.POINTER(ctypes.c_void_p)
                        )(sctl_ptr, ctypes.byref(IID_IAudioSessionControl2), ctypes.byref(sctl2_ptr))
                        if hr != 0 or not sctl2_ptr.value:
                            continue

                        pid = wintypes.DWORD(0)
                        # IAudioSessionControl2::GetProcessId = vtable 14
                        hr = _com_method(sctl2_ptr, 14, ctypes.c_long, ctypes.POINTER(wintypes.DWORD))(
                            sctl2_ptr, ctypes.byref(pid)
                        )
                        if hr != 0 or pid.value == 0:
                            continue

                        is_active = state.value == AUDIO_SESSION_STATE_ACTIVE
                        existing = sessions_by_pid.get(pid.value)
                        if existing is None or (is_active and not existing.get("active")):
                            sessions_by_pid[pid.value] = {
                                "active": is_active,
                                "state": int(state.value),
                                "state_label": _STATE_NAMES.get(int(state.value), "Unknown"),
                                "device": friendly_name,
                                "is_capture": True,
                            }
                    finally:
                        _release(sctl2_ptr)
                        _release(sctl_ptr)
            finally:
                _release(sess_enum_ptr)
                _release(mgr_ptr)
                _release(dev_ptr)
    except Exception:
        pass
    finally:
        _release(coll_ptr)
        _release(enum_ptr)
        if did_init:
            try:
                ole32.CoUninitialize()
            except Exception:
                pass

    return sessions_by_pid


if __name__ == "__main__":
    print(json.dumps(get_wasapi_audio_sessions(), indent=2))
