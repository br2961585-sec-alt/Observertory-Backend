"""
collector.py - Telemetry correlation engine for observatory_backend.

Combines independent outputs from win32_process, wasapi, consent_store,
file_reach, and spatial into the unified collector.json snapshot contract.
"""
from __future__ import annotations

import getpass
import os
import time
from datetime import datetime
from typing import Any, Dict, List, Optional

from observatory_backend.consent_store import ConsentStoreIndex, scan_consent_store
from observatory_backend.file_reach import FileReachTracker
from observatory_backend.spatial import assign_ring_hierarchy, get_app_launch_address, scan_user_sectors
from observatory_backend.wasapi import get_wasapi_audio_sessions
from observatory_backend.win32_process import (
    ProcessSnapshotCache,
    get_app_display_name,
    is_core_os_service,
)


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


class HardwareAccessChecker:
    """
    Correlates running processes with live WASAPI capture sessions, Windows
    ConsentStore (microphone & webcam) entries, and personal folder file reach.
    """

    def __init__(
        self,
        process_cache: Optional[ProcessSnapshotCache] = None,
        use_wasapi: bool = True,
        use_consent_store: bool = True,
    ) -> None:
        self.capabilities = ["microphone", "webcam"]
        self.process_cache = process_cache or ProcessSnapshotCache()
        self.use_wasapi = use_wasapi
        self.use_consent_store = use_consent_store

    def get_wasapi_audio_sessions(self) -> Dict[int, Dict[str, Any]]:
        if not self.use_wasapi:
            return {}
        return get_wasapi_audio_sessions()

    def scan_consent_store(self, capability: str) -> List[Dict[str, Any]]:
        if not self.use_consent_store:
            return []
        return scan_consent_store(capability)

    def get_all_hardware_and_file_usage(
        self,
        file_tracker: Optional[FileReachTracker] = None,
        refresh_interval_sec: float = 1.5,
    ) -> Dict[str, Any]:
        wasapi_sessions = self.get_wasapi_audio_sessions()
        reg_mic_entries = self.scan_consent_store("microphone")
        reg_cam_entries = self.scan_consent_store("webcam")

        return self.correlate_snapshot(
            processes=self.process_cache.snapshot(),
            wasapi_sessions=wasapi_sessions,
            reg_mic_entries=reg_mic_entries,
            reg_cam_entries=reg_cam_entries,
            file_summary=(
                file_tracker.get_summary()
                if file_tracker is not None
                else {"monitored_folders": [], "folder_counts": {}, "recent_events": [], "app_activity": {}}
            ),
            refresh_interval_sec=refresh_interval_sec,
        )

    def correlate_snapshot(
        self,
        processes: List[Any],
        wasapi_sessions: Dict[int, Dict[str, Any]],
        reg_mic_entries: List[Dict[str, Any]],
        reg_cam_entries: List[Dict[str, Any]],
        file_summary: Dict[str, Any],
        refresh_interval_sec: float = 1.5,
        skeleton: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Pure correlation routine (easy to unit-test deterministically with mock inputs)."""
        mic_index = ConsentStoreIndex(reg_mic_entries)
        cam_index = ConsentStoreIndex(reg_cam_entries)
        app_file_map = file_summary.get("app_activity", {})
        active_user = getpass.getuser()

        apps_by_name: Dict[str, Dict[str, Any]] = {}
        matched_reg_identities = set()

        for p in processes:
            try:
                proc_name = (getattr(p, "name", "") or "").strip()
                exe_path = (getattr(p, "exe", "") or "").strip()
                pid = int(getattr(p, "pid", 0) or 0)
                if not proc_name or pid <= 0:
                    continue

                if is_core_os_service(proc_name, exe_path):
                    continue

                pkg_family = (getattr(p, "package_family_name", "") or "").strip()
                integrity = getattr(p, "integrity_level", "Unknown") or "Unknown"

                launch_addr, is_pwa, pwa_name = get_app_launch_address(p)
                cached_disp = getattr(p, "display_name", "") or ""
                if is_pwa and pwa_name:
                    display_name = pwa_name
                elif cached_disp:
                    display_name = cached_disp
                else:
                    display_name = get_app_display_name(exe_path, proc_name)

                spatial = assign_ring_hierarchy(launch_addr, active_user=active_user, app_name=display_name)

                wasapi_info = wasapi_sessions.get(pid) or {}
                wasapi_mic_active = bool(wasapi_info.get("active", False) and wasapi_info.get("is_capture", False))
                wasapi_has_session = wasapi_info.get("state") is not None
                wasapi_device = wasapi_info.get("device")

                reg_mic = mic_index.match(exe_path=exe_path, proc_name=proc_name, package_family_name=pkg_family)
                reg_cam = cam_index.match(exe_path=exe_path, proc_name=proc_name, package_family_name=pkg_family)
                if reg_mic:
                    matched_reg_identities.add(("microphone", reg_mic["identity"].lower()))
                if reg_cam:
                    matched_reg_identities.add(("webcam", reg_cam["identity"].lower()))

                reg_mic_active = bool(reg_mic.get("is_active")) if reg_mic else False
                reg_cam_active = bool(reg_cam.get("is_active")) if reg_cam else False

                mic_active = wasapi_mic_active or reg_mic_active
                cam_active = reg_cam_active

                mic_last_start = (
                    reg_mic["last_start_time"]
                    if reg_mic and reg_mic.get("last_start_time")
                    else ("WASAPI Session" if wasapi_has_session else None)
                )
                cam_last_start = reg_cam["last_start_time"] if reg_cam else None

                file_events = app_file_map.get(display_name) or app_file_map.get(proc_name) or []
                folders_touched = sorted({e["folder"] for e in file_events if "folder" in e})

                group_key = display_name if display_name else proc_name
                if group_key not in apps_by_name:
                    apps_by_name[group_key] = {
                        "app_name": group_key,
                        "process_name": proc_name,
                        "path": launch_addr,
                        "exe_path": exe_path,
                        "integrity_level": integrity,
                        "spatial": spatial,
                        "pids": [pid],
                        "primary_pid": pid,
                        "is_running": True,
                        "microphone": {
                            "active": mic_active,
                            "last_start": mic_last_start,
                            "wasapi_session": wasapi_has_session,
                            "device": wasapi_device,
                        },
                        "webcam": {
                            "active": cam_active,
                            "last_start": cam_last_start,
                        },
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
                    existing["integrity_level"] = _pick_higher_integrity(
                        existing.get("integrity_level", "Unknown"), integrity
                    )

                    mic_block = existing["microphone"]
                    if mic_active:
                        mic_block["active"] = True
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
                    if cam_last_start and not cam_block.get("last_start"):
                        cam_block["last_start"] = cam_last_start

                    if folders_touched:
                        for f_touched in folders_touched:
                            if f_touched not in existing["file_reach"]["folders_touched"]:
                                existing["file_reach"]["folders_touched"].append(f_touched)
                        _merge_recent_files(existing["file_reach"]["recent_files"], file_events)
                        existing["file_reach"]["has_access"] = True
            except Exception:
                continue

        # Merge stopped/historical ConsentStore apps (preserving both microphone and webcam)
        prog_files = os.environ.get("ProgramFiles", r"C:\Program Files")
        for reg_entries, cap_name in ((reg_mic_entries, "microphone"), (reg_cam_entries, "webcam")):
            for reg_item in reg_entries:
                ident = reg_item["identity"]
                if (cap_name, ident.lower()) in matched_reg_identities:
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
                    apps_by_name[display_name] = {
                        "app_name": display_name,
                        "process_name": reg_item["app_name"],
                        "path": ident,
                        "exe_path": ident,
                        "integrity_level": "Unknown",
                        "spatial": spatial,
                        "pids": [],
                        "primary_pid": None,
                        "is_running": False,
                        "microphone": {
                            "active": bool(reg_item["is_active"]) if cap_name == "microphone" else False,
                            "last_start": reg_item["last_start_time"] if cap_name == "microphone" else None,
                            "wasapi_session": False,
                            "device": None,
                        },
                        "webcam": {
                            "active": bool(reg_item["is_active"]) if cap_name == "webcam" else False,
                            "last_start": reg_item["last_start_time"] if cap_name == "webcam" else None,
                        },
                        "file_reach": {
                            "folders_touched": [],
                            "recent_files": [],
                            "has_access": False,
                        },
                    }
                elif not existing.get("is_running"):
                    cap_block = existing[cap_name]
                    if reg_item.get("is_active"):
                        cap_block["active"] = True
                    if reg_item.get("last_start_time") and not cap_block.get("last_start"):
                        cap_block["last_start"] = reg_item["last_start_time"]

        apps_list = list(apps_by_name.values())

        def sort_priority(item: Dict[str, Any]) -> int:
            mic_data = item.get("microphone") or {}
            cam_data = item.get("webcam") or {}
            file_data = item.get("file_reach") or {}
            score = 0
            if mic_data.get("active") or cam_data.get("active"):
                score += 100
            if file_data.get("has_access"):
                score += 70
            if mic_data.get("wasapi_session"):
                score += 40
            if mic_data.get("last_start") or cam_data.get("last_start"):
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
        running_count = sum(1 for a in apps_list if a.get("is_running"))
        file_reach_count = sum(1 for a in apps_list if (a.get("file_reach") or {}).get("has_access"))

        now_ts = time.time()
        scan_time = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        interval_val = round(float(refresh_interval_sec), 3)

        meta_dict = {
            "version": "2.0.0",
            "timestamp": now_ts,
            "scan_time": scan_time,
            "refresh_interval_sec": interval_val,
            "active_user": active_user,
            "total_apps_tracked": len(apps_list),
            "running_apps_count": running_count,
            "active_hardware_count": active_count,
            "apps_with_file_reach": file_reach_count,
        }

        return {
            "meta": meta_dict,
            "timestamp": now_ts,
            "scan_time": scan_time,
            "refresh_interval_sec": interval_val,
            "total_apps_tracked": len(apps_list),
            "active_hardware_count": active_count,
            "running_apps_count": running_count,
            "apps_with_file_reach": file_reach_count,
            "skeleton": skeleton if skeleton is not None else scan_user_sectors(active_user=active_user),
            "file_summary": file_summary,
            "apps": apps_list,
        }
