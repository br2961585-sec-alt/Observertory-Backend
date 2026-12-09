"""Automated unit and live Windows integration tests for observatory_backend."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from dataclasses import dataclass, field
from typing import List

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from observatory_backend.collector import HardwareAccessChecker
from observatory_backend.consent_store import ConsentStoreIndex, decode_app_identity, scan_consent_store
from observatory_backend.file_reach import FileReachTracker
from observatory_backend.spatial import assign_ring_hierarchy, scan_user_sectors
from observatory_backend.wasapi import get_wasapi_audio_sessions
from observatory_backend.win32_process import (
    ProcessSnapshotCache,
    get_process_cmdline,
    get_process_exe,
    get_token_integrity,
)


@dataclass
class _MockProc:
    pid: int
    name: str
    exe: str = ""
    ppid: int = 0
    package_family_name: str = ""
    integrity_level: str = "Medium"
    display_name: str = ""
    _cmd: List[str] = field(default_factory=list)

    def cmdline(self) -> List[str]:
        return self._cmd


class ConsentStoreTests(unittest.TestCase):
    def test_decode_nonpackaged_identities(self) -> None:
        self.assertEqual(
            decode_app_identity("C:#Program Files#Google#Chrome#Application#chrome.exe"),
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        )
        self.assertEqual(
            decode_app_identity("##fileserver#share#app.exe"),
            r"\\fileserver\share\app.exe",
        )

    def test_consent_store_index_matches_packaged_and_elevated(self) -> None:
        entries = [
            {
                "capability": "microphone",
                "app_name": "Microsoft.WindowsSoundRecorder",
                "identity": "Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe",
                "is_packaged": True,
                "is_active": True,
                "start_raw": 100,
                "stop_raw": 0,
                "last_start_time": "2026-12-07 15:00:00",
                "last_stop_time": "CURRENTLY STREAMING",
            },
            {
                "capability": "microphone",
                "app_name": "Discord.exe",
                "identity": r"C:\Users\demo\AppData\Local\Discord\app-1.0.9211\Discord.exe",
                "is_packaged": False,
                "is_active": False,
                "start_raw": 90,
                "stop_raw": 95,
                "last_start_time": "2026-12-07 14:50:00",
                "last_stop_time": "2026-12-07 14:55:00",
            },
        ]
        idx = ConsentStoreIndex(entries)

        # Packaged Store app match via PackageFamilyName even when exe differs
        uwp_hit = idx.match(
            exe_path=r"C:\Program Files\WindowsApps\Microsoft.WindowsSoundRecorder_11.24\SoundRec.exe",
            proc_name="SoundRec.exe",
            package_family_name="Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe",
        )
        self.assertIsNotNone(uwp_hit)
        self.assertTrue(uwp_hit["is_active"])

        # Elevated Win32 app with empty exe_path falls back to basename match
        elevated_hit = idx.match(exe_path="", proc_name="Discord.exe")
        self.assertIsNotNone(elevated_hit)
        self.assertEqual(elevated_hit["app_name"], "Discord.exe")


class CorrelationTests(unittest.TestCase):
    def test_multi_pid_propagates_mic_active_device_and_last_start(self) -> None:
        checker = HardwareAccessChecker(use_wasapi=False, use_consent_store=False)
        processes = [
            _MockProc(
                pid=100,
                name="chrome.exe",
                exe=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                display_name="Google Chrome",
            ),
            _MockProc(
                pid=101,
                name="chrome.exe",
                exe=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                display_name="Google Chrome",
            ),
        ]
        wasapi = {
            101: {
                "active": True,
                "state": 1,
                "state_label": "Active",
                "device": "USB Microphone",
                "is_capture": True,
            }
        }
        snapshot = checker.correlate_snapshot(
            processes=processes,
            wasapi_sessions=wasapi,
            reg_mic_entries=[],
            reg_cam_entries=[],
            file_summary={"monitored_folders": [], "folder_counts": {}, "recent_events": [], "app_activity": {}},
            refresh_interval_sec=2.0,
            skeleton={"ring1_windows": ["Windows"], "ring2_drive": [], "ring3_users": [], "ring4_active_user": {"username": "u", "subdirectories": []}},
        )

        self.assertEqual(snapshot["meta"]["refresh_interval_sec"], 2.0)
        self.assertEqual(snapshot["active_hardware_count"], 1)
        chrome = snapshot["apps"][0]
        self.assertEqual(chrome["pids"], [100, 101])
        self.assertTrue(chrome["microphone"]["active"])
        self.assertTrue(chrome["microphone"]["wasapi_session"])
        self.assertEqual(chrome["microphone"]["device"], "USB Microphone")
        self.assertEqual(chrome["microphone"]["last_start"], "WASAPI Session")

    def test_stopped_app_merges_both_microphone_and_webcam(self) -> None:
        checker = HardwareAccessChecker(use_wasapi=False, use_consent_store=False)
        reg_mic = [
            {
                "capability": "microphone",
                "app_name": "Microsoft.CameraApp",
                "identity": "Microsoft.CameraApp_8wekyb3d8bbwe",
                "is_packaged": True,
                "is_active": False,
                "start_raw": 10,
                "stop_raw": 20,
                "last_start_time": "2026-12-07 10:00:00",
                "last_stop_time": "2026-12-07 10:05:00",
            }
        ]
        reg_cam = [
            {
                "capability": "webcam",
                "app_name": "Microsoft.CameraApp",
                "identity": "Microsoft.CameraApp_8wekyb3d8bbwe",
                "is_packaged": True,
                "is_active": True,
                "start_raw": 30,
                "stop_raw": 0,
                "last_start_time": "2026-12-07 11:00:00",
                "last_stop_time": "CURRENTLY STREAMING",
            }
        ]
        snapshot = checker.correlate_snapshot(
            processes=[],
            wasapi_sessions={},
            reg_mic_entries=reg_mic,
            reg_cam_entries=reg_cam,
            file_summary={"monitored_folders": [], "folder_counts": {}, "recent_events": [], "app_activity": {}},
            skeleton={"ring1_windows": ["Windows"], "ring2_drive": [], "ring3_users": [], "ring4_active_user": {"username": "u", "subdirectories": []}},
        )

        self.assertEqual(len(snapshot["apps"]), 1)
        app = snapshot["apps"][0]
        self.assertEqual(app["microphone"]["last_start"], "2026-12-07 10:00:00")
        self.assertTrue(app["webcam"]["active"])
        self.assertEqual(app["webcam"]["last_start"], "2026-12-07 11:00:00")

    def test_running_packaged_app_deduplicates_consent_store_entry(self) -> None:
        checker = HardwareAccessChecker(use_wasapi=False, use_consent_store=False)
        processes = [
            _MockProc(
                pid=428,
                name="WhatsApp.Root.exe",
                exe=r"C:\Program Files\WindowsApps\5319275A.WhatsAppDesktop_2.2645.101.0_x64__cv1g1gvanyjgm\WhatsApp.Root.exe",
                package_family_name="5319275A.WhatsAppDesktop_cv1g1gvanyjgm",
                display_name="WhatsApp.Root",
            )
        ]
        reg_mic = [
            {
                "capability": "microphone",
                "app_name": "5319275A.WhatsAppDesktop",
                "identity": "5319275A.WhatsAppDesktop_cv1g1gvanyjgm",
                "is_packaged": True,
                "is_active": True,
                "start_raw": 50,
                "stop_raw": 0,
                "last_start_time": "2026-12-07 15:00:00",
                "last_stop_time": "CURRENTLY STREAMING",
            }
        ]
        snapshot = checker.correlate_snapshot(
            processes=processes,
            wasapi_sessions={},
            reg_mic_entries=reg_mic,
            reg_cam_entries=[],
            file_summary={"monitored_folders": [], "folder_counts": {}, "recent_events": [], "app_activity": {}},
            skeleton={"ring1_windows": ["Windows"], "ring2_drive": [], "ring3_users": [], "ring4_active_user": {"username": "u", "subdirectories": []}},
        )
        self.assertEqual(len(snapshot["apps"]), 1)
        self.assertTrue(snapshot["apps"][0]["is_running"])
        self.assertTrue(snapshot["apps"][0]["microphone"]["active"])


@unittest.skipUnless(sys.platform == "win32", "Windows-only live engine verification")
class WindowsLiveEngineTests(unittest.TestCase):
    def test_win32_process_engine_independent(self) -> None:
        pid = os.getpid()
        exe = get_process_exe(pid)
        self.assertTrue(exe.lower().endswith(".exe"))
        cmdline = get_process_cmdline(pid)
        self.assertGreater(len(cmdline), 0)
        integrity = get_token_integrity(pid)
        self.assertIn(integrity, ("Low", "Medium", "High", "System"))
        procs = ProcessSnapshotCache().snapshot()
        self.assertGreater(len(procs), 5)

    def test_wasapi_engine_independent(self) -> None:
        sessions = get_wasapi_audio_sessions()
        self.assertIsInstance(sessions, dict)

    def test_consent_store_engine_independent(self) -> None:
        mic = scan_consent_store("microphone")
        cam = scan_consent_store("webcam")
        self.assertIsInstance(mic, list)
        self.assertIsInstance(cam, list)

    def test_spatial_engine_independent(self) -> None:
        skel = scan_user_sectors(force_refresh=True)
        self.assertIn("ring1_windows", skel)
        self.assertIn("ring4_active_user", skel)
        ring = assign_ring_hierarchy(r"C:\Windows\System32\notepad.exe", app_name="Notepad")
        self.assertEqual(ring["ring"], 1)

    def test_file_reach_native_readdirectorychanges(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tracker = FileReachTracker(custom_paths=[("Documents", tmpdir)])
            tracker.start()
            try:
                time.sleep(0.2)
                test_file = os.path.join(tmpdir, "observatory_probe.txt")
                with open(test_file, "w", encoding="utf-8") as fp:
                    fp.write("hello observatory")
                deadline = time.monotonic() + 3.0
                while time.monotonic() < deadline:
                    summary = tracker.get_summary()
                    if summary["folder_counts"].get("Documents", 0) > 0:
                        break
                    time.sleep(0.1)
                summary = tracker.get_summary()
                self.assertGreater(summary["folder_counts"].get("Documents", 0), 0)
            finally:
                tracker.stop()

    def test_cli_once_outputs_valid_schema(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            out_json = os.path.join(tmpdir, "collector.json")
            res = subprocess.run(
                [sys.executable, "-m", "observatory_backend", "--once", "--output", out_json],
                cwd=ROOT_DIR,
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(res.returncode, 0, msg=res.stderr)
            self.assertTrue(os.path.exists(out_json))
            with open(out_json, "r", encoding="utf-8") as fp:
                data = json.load(fp)
            for key in ("meta", "skeleton", "file_summary", "apps"):
                self.assertIn(key, data)
            self.assertGreater(data["total_apps_tracked"], 0)


if __name__ == "__main__":
    unittest.main()
