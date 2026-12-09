"""
consent_store.py - Independent Windows CapabilityAccessManager ConsentStore engine.

Zero external dependencies (pure Python stdlib + winreg). Inspired by
farflashgroup/PrivacyDot. Scans both HKCU and HKLM ConsentStore trees for
microphone and webcam access (Packaged, NonPackaged, and ConsentV2Unverified)
and provides fast normalized-path, PackageFamilyName, and basename lookups.
"""
from __future__ import annotations

import json
import os
import sys
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

IS_WINDOWS = sys.platform == "win32"

CONSENT_STORE_BASE = r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore"
WINDOWS_EPOCH_DIFF = 116444736000000000


def _filetime_to_datetime(filetime: int) -> Optional[str]:
    if not filetime or filetime <= 0:
        return None
    try:
        unix_sec = (filetime - WINDOWS_EPOCH_DIFF) / 10000000.0
        if unix_sec > 0:
            return datetime.fromtimestamp(unix_sec).strftime("%Y-%m-%d %H:%M:%S")
    except Exception:
        pass
    return None


def decode_app_identity(raw_key_name: str) -> str:
    """Restore '#' separators to backslashes for NonPackaged Win32 registry keys."""
    if not raw_key_name:
        return raw_key_name
    if raw_key_name.startswith("##"):
        return "\\\\" + raw_key_name[2:].replace("#", "\\")
    if len(raw_key_name) > 2 and raw_key_name[1] == ":" and "#" in raw_key_name:
        return raw_key_name.replace("#", "\\")
    if "#" in raw_key_name and (raw_key_name[0].isalpha() and ":" in raw_key_name):
        return raw_key_name.replace("#", "\\")
    return raw_key_name


def normalize_path_key(path: str) -> str:
    """Normalize filesystem path for reliable case-insensitive Windows matching."""
    if not path:
        return ""
    try:
        return os.path.normcase(os.path.normpath(path.strip()))
    except Exception:
        return path.strip().lower()


def _parse_registry_entry(
    capability: str, app_identity: str, reg_key: Any, is_packaged: bool
) -> Optional[Dict[str, Any]]:
    import winreg

    try:
        start_val, _ = winreg.QueryValueEx(reg_key, "LastUsedTimeStart")
        stop_val, _ = winreg.QueryValueEx(reg_key, "LastUsedTimeStop")
        start = int(start_val)
        stop = int(stop_val)
    except (OSError, ValueError, TypeError):
        return None

    is_active = (start > 0) and (stop == 0 or stop < start)
    app_name = os.path.basename(app_identity) if not is_packaged else app_identity.split("_")[0]
    return {
        "capability": capability,
        "app_name": app_name,
        "identity": app_identity,
        "is_packaged": is_packaged,
        "is_active": is_active,
        "start_raw": start,
        "stop_raw": stop,
        "last_start_time": _filetime_to_datetime(start),
        "last_stop_time": _filetime_to_datetime(stop) if stop > 0 else "CURRENTLY STREAMING",
    }


def _scan_non_packaged_key(
    winreg_mod: Any, capability: str, subkey_handle: Any, results: List[Dict[str, Any]]
) -> None:
    np_count, _, _ = winreg_mod.QueryInfoKey(subkey_handle)
    for j in range(np_count):
        sub_name = winreg_mod.EnumKey(subkey_handle, j)
        decoded_path = decode_app_identity(sub_name)
        try:
            with winreg_mod.OpenKey(subkey_handle, sub_name) as entry_key:
                entry = _parse_registry_entry(capability, decoded_path, entry_key, is_packaged=False)
                if entry:
                    results.append(entry)
        except OSError:
            pass


def scan_consent_store(capability: str) -> List[Dict[str, Any]]:
    """
    Scan HKCU and HKLM ConsentStore for a given capability ('microphone' or 'webcam').
    Deduplicates identical identities while preferring active or more recent entries.
    """
    if not IS_WINDOWS:
        return []
    import winreg

    by_identity: Dict[str, Dict[str, Any]] = {}
    base_path = f"{CONSENT_STORE_BASE}\\{capability}"
    hives = (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE)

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

    for hive in hives:
        try:
            with winreg.OpenKey(hive, base_path) as cap_key:
                num_subkeys, _, _ = winreg.QueryInfoKey(cap_key)
                for i in range(num_subkeys):
                    app_key_name = winreg.EnumKey(cap_key, i)
                    if app_key_name in ("NonPackaged", "ConsentV2Unverified"):
                        try:
                            with winreg.OpenKey(cap_key, app_key_name) as sub_key:
                                sub_results: List[Dict[str, Any]] = []
                                _scan_non_packaged_key(winreg, capability, sub_key, sub_results)
                                for item in sub_results:
                                    _record(item)
                        except OSError:
                            pass
                        continue
                    try:
                        with winreg.OpenKey(cap_key, app_key_name) as entry_key:
                            entry = _parse_registry_entry(capability, app_key_name, entry_key, is_packaged=True)
                            if entry:
                                _record(entry)
                    except OSError:
                        pass
        except OSError:
            pass

    return list(by_identity.values())


class ConsentStoreIndex:
    """
    Indexed view over ConsentStore entries supporting exact executable path,
    Packaged App Family Name, and basename fallback matching.
    """

    def __init__(self, entries: List[Dict[str, Any]]) -> None:
        self.entries = entries
        self.by_path: Dict[str, Dict[str, Any]] = {}
        self.by_family: Dict[str, Dict[str, Any]] = {}
        self.by_basename: Dict[str, Dict[str, Any]] = {}

        for entry in entries:
            ident = entry["identity"]
            if entry["is_packaged"]:
                self._store_best(self.by_family, ident.lower(), entry)
                # Also index prefix before '_' for broad package prefix fallback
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


def build_consent_indexes() -> Tuple[ConsentStoreIndex, ConsentStoreIndex]:
    """Convenience builder returning (microphone_index, webcam_index)."""
    return (
        ConsentStoreIndex(scan_consent_store("microphone")),
        ConsentStoreIndex(scan_consent_store("webcam")),
    )


if __name__ == "__main__":
    payload = {
        "microphone": scan_consent_store("microphone"),
        "webcam": scan_consent_store("webcam"),
    }
    print(json.dumps(payload, indent=2))
