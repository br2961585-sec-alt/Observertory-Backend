"""Automated unit and live Windows integration tests for observatory_backend."""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from typing import List

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from observatory_backend.collector import HardwareAccessChecker
from observatory_backend.consent_store import (
    ConsentStoreIndex,
    decode_app_identity,
    get_nonpackaged_permissions,
    scan_consent_store,
    set_app_capability_permission,
)
from observatory_backend.daemon import (
    create_control_http_server,
    is_protected_process,
    terminate_app_processes,
)
from observatory_backend.file_reach import FileReachTracker
from observatory_backend.icon_engine import IconResolver, encode_rgba_png
from observatory_backend.location_engine import (
    LocationAccessIndex,
    get_global_location_consent,
    get_location_service_status,
    get_location_snapshot,
    scan_location_consent_store,
)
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

    def test_location_multi_pid_and_stopped_filtering(self) -> None:
        checker = HardwareAccessChecker(use_wasapi=False, use_consent_store=False, use_location=False)
        processes = [
            _MockProc(
                pid=200,
                name="msedge.exe",
                exe=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                display_name="Microsoft Edge",
            ),
            _MockProc(
                pid=201,
                name="msedge.exe",
                exe=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                display_name="Microsoft Edge",
            ),
        ]
        reg_loc = [
            {
                "capability": "location",
                "app_name": "msedge.exe",
                "identity": r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                "is_packaged": False,
                "is_active": True,
                "permission": "Allow",
                "source": "HKCU",
                "start_raw": 200,
                "stop_raw": 0,
                "last_start_time": "2026-12-09 12:00:00",
                "last_stop_time": "CURRENTLY STREAMING",
            },
            # Unused packaged app with only Prompt permission should not bloat stopped apps
            {
                "capability": "location",
                "app_name": "Microsoft.BingWeather",
                "identity": "Microsoft.BingWeather_8wekyb3d8bbwe",
                "is_packaged": True,
                "is_active": False,
                "permission": "Prompt",
                "source": "HKCU",
                "start_raw": 0,
                "stop_raw": 0,
                "last_start_time": None,
                "last_stop_time": None,
            },
        ]
        snapshot = checker.correlate_snapshot(
            processes=processes,
            wasapi_sessions={},
            reg_mic_entries=[],
            reg_cam_entries=[],
            reg_loc_entries=reg_loc,
            location_status={"service_state": "Running", "hkcu_consent": "Allow", "hklm_consent": "Allow"},
            file_summary={"monitored_folders": [], "folder_counts": {}, "recent_events": [], "app_activity": {}},
            skeleton={"ring1_windows": ["Windows"], "ring2_drive": [], "ring3_users": [], "ring4_active_user": {"username": "u", "subdirectories": []}},
        )

        self.assertEqual(snapshot["active_location_count"], 1)
        self.assertEqual(snapshot["location_status"]["service_state"], "Running")
        self.assertEqual(len(snapshot["apps"]), 1)
        edge = snapshot["apps"][0]
        self.assertTrue(edge["location"]["active"])
        self.assertEqual(edge["location"]["permission"], "Allow")
        self.assertEqual(edge["location"]["source"], "HKCU")
        self.assertEqual(edge["location"]["last_start"], "2026-12-09 12:00:00")

    def test_icon_resolver_skips_ring1_and_encodes_png(self) -> None:
        raw = bytes([255, 0, 0, 255] * 4)  # 2x2 red RGBA
        png = encode_rgba_png(2, 2, raw)
        self.assertTrue(png.startswith(b"\x89PNG\r\n\x1a\n"))
        self.assertIn(b"IHDR", png)
        self.assertIn(b"IEND", png)

        with tempfile.TemporaryDirectory() as td:
            resolver = IconResolver(icons_dir=td)
            # Ring 1 core OS apps must never get icons
            self.assertIsNone(resolver.resolve_for_app(sys.executable, ring=1, is_running=True))
            # Stopped apps must never get icons
            self.assertIsNone(resolver.resolve_for_app(sys.executable, ring=2, is_running=False))


class ControlPlaneTests(unittest.TestCase):
    def test_protected_process_guard_and_terminate_refuses_core_os(self) -> None:
        self.assertTrue(is_protected_process(0))
        self.assertTrue(is_protected_process(4))
        self.assertTrue(is_protected_process(os.getpid()))
        self.assertTrue(is_protected_process(999999, proc_name="csrss.exe", integrity_level="System"))
        self.assertFalse(is_protected_process(999999, proc_name="notepad.exe", integrity_level="Medium"))

        snapshot = [
            _MockProc(pid=4, name="System", integrity_level="System"),
            _MockProc(pid=500, name="svchost.exe", exe=r"C:\Windows\System32\svchost.exe", integrity_level="System"),
        ]
        res = terminate_app_processes([4, 500, os.getpid()], include_children=True, process_snapshot=snapshot)
        self.assertFalse(res["ok"])
        self.assertEqual(res["status_code"], 403)
        self.assertIn(4, res["protected_pids"])
        self.assertIn(500, res["protected_pids"])
        self.assertIn(os.getpid(), res["protected_pids"])

    def test_permission_validation_and_nonpackaged_confirmation_guard(self) -> None:
        bad_cap = set_app_capability_permission("bluetooth", "Deny", package_family_name="Foo_bar")
        self.assertFalse(bad_cap["ok"])
        self.assertEqual(bad_cap["status_code"], 400)

        bad_state = set_app_capability_permission("microphone", "Maybe", package_family_name="Foo_bar")
        self.assertFalse(bad_state["ok"])
        self.assertEqual(bad_state["status_code"], 400)

        need_confirm = set_app_capability_permission("camera" if False else "webcam", "Deny", package_family_name="")
        self.assertFalse(need_confirm["ok"])
        self.assertEqual(need_confirm["status_code"], 409)
        self.assertTrue(need_confirm["requires_scope_confirm"])
        self.assertEqual(need_confirm["scope"], "nonpackaged_global")

    def test_correlation_emits_permission_and_package_family_fields(self) -> None:
        checker = HardwareAccessChecker(use_wasapi=False, use_consent_store=False, use_location=False)
        processes = [
            _MockProc(
                pid=4280,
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
                "is_active": False,
                "permission": "Deny",
                "start_raw": 50,
                "stop_raw": 60,
                "last_start_time": "2026-12-09 10:00:00",
                "last_stop_time": "2026-12-09 10:01:00",
            }
        ]
        reg_cam = [
            {
                "capability": "webcam",
                "app_name": "5319275A.WhatsAppDesktop",
                "identity": "5319275A.WhatsAppDesktop_cv1g1gvanyjgm",
                "is_packaged": True,
                "is_active": False,
                "permission": "Allow",
                "start_raw": 70,
                "stop_raw": 80,
                "last_start_time": "2026-12-09 10:02:00",
                "last_stop_time": "2026-12-09 10:03:00",
            }
        ]
        snapshot = checker.correlate_snapshot(
            processes=processes,
            wasapi_sessions={},
            reg_mic_entries=reg_mic,
            reg_cam_entries=reg_cam,
            reg_loc_entries=[],
            file_summary={"monitored_folders": [], "folder_counts": {}, "recent_events": [], "app_activity": {}},
            skeleton={"ring1_windows": ["Windows"], "ring2_drive": [], "ring3_users": [], "ring4_active_user": {"username": "u", "subdirectories": []}},
        )
        self.assertIn("nonpackaged_permissions", snapshot)
        self.assertEqual(len(snapshot["apps"]), 1)
        app = snapshot["apps"][0]
        self.assertEqual(app["package_family_name"], "5319275A.WhatsAppDesktop_cv1g1gvanyjgm")
        self.assertTrue(app["per_app_permissions_supported"])
        self.assertEqual(app["microphone"]["permission"], "Deny")
        self.assertEqual(app["webcam"]["permission"], "Allow")
        self.assertIn("permission", app["location"])

    def test_control_http_server_auth_origin_and_routes(self) -> None:
        after_calls = []

        def fake_terminate(pids, include_children=True):
            return {
                "ok": True,
                "status_code": 200,
                "terminated_pids": list(pids),
                "access_denied_pids": [],
                "protected_pids": [],
                "not_running_pids": [],
                "message": "ok",
            }

        def fake_permission(capability, state, package_family_name="", confirm_nonpackaged=False):
            if not package_family_name and not confirm_nonpackaged:
                return {
                    "ok": False,
                    "status_code": 409,
                    "requires_scope_confirm": True,
                    "scope": "nonpackaged_global",
                    "message": "confirm",
                }
            return {"ok": True, "status_code": 200, "capability": capability, "state": state}

        server, port, token = create_control_http_server(
            runtime_dir=ROOT_DIR,
            token="test-token-123",
            port=0,
            on_terminate=fake_terminate,
            on_permission=fake_permission,
            on_after_action=lambda: after_calls.append(True),
        )
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = f"http://127.0.0.1:{port}"
        try:
            with urllib.request.urlopen(f"{base}/api/capabilities", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
                caps = json.loads(resp.read().decode("utf-8"))
                self.assertTrue(caps["control_enabled"])
                self.assertEqual(caps["token"], token)

            with urllib.request.urlopen(f"{base}/reference/index.html", timeout=5) as resp:
                self.assertEqual(resp.status, 200)
            with urllib.request.urlopen(f"{base}/assembly.js", timeout=5) as resp:
                self.assertEqual(resp.status, 200)

            def post_json(path: str, payload: dict, hdrs: dict):
                req = urllib.request.Request(
                    f"{base}{path}",
                    data=json.dumps(payload).encode("utf-8"),
                    headers={"Content-Type": "application/json", **hdrs},
                    method="POST",
                )
                try:
                    with urllib.request.urlopen(req, timeout=5) as r:
                        return r.status, json.loads(r.read().decode("utf-8"))
                except urllib.error.HTTPError as exc:
                    return exc.code, json.loads(exc.read().decode("utf-8"))

            status_no_tok, _ = post_json("/api/terminate", {"pids": [1234]}, {})
            self.assertEqual(status_no_tok, 403)

            status_bad_origin, _ = post_json(
                "/api/terminate",
                {"pids": [1234]},
                {"X-Observatory-Token": token, "Origin": "http://evil.example"},
            )
            self.assertEqual(status_bad_origin, 403)

            status_ok, body_ok = post_json(
                "/api/terminate",
                {"pids": [1234], "include_children": True},
                {"X-Observatory-Token": token, "Origin": base},
            )
            self.assertEqual(status_ok, 200)
            self.assertEqual(body_ok["terminated_pids"], [1234])
            self.assertEqual(len(after_calls), 1)

            status_conf, body_conf = post_json(
                "/api/permission",
                {"capability": "microphone", "state": "Deny", "package_family_name": "", "confirm_nonpackaged": False},
                {"X-Observatory-Token": token, "Origin": base},
            )
            self.assertEqual(status_conf, 409)
            self.assertTrue(body_conf["requires_scope_confirm"])

            status_perm_ok, body_perm_ok = post_json(
                "/api/permission",
                {"capability": "microphone", "state": "Deny", "package_family_name": "Pkg_1", "confirm_nonpackaged": False},
                {"X-Observatory-Token": token, "Origin": base},
            )
            self.assertEqual(status_perm_ok, 200)
            self.assertTrue(body_perm_ok["ok"])
            self.assertEqual(len(after_calls), 2)
        finally:
            server.shutdown()
            server.server_close()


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

    def test_location_engine_independent(self) -> None:
        svc = get_location_service_status()
        self.assertIn(svc, ("Running", "Stopped", "StartPending", "StopPending", "Paused", "Unknown"))
        consent = get_global_location_consent()
        self.assertIn("hkcu_consent", consent)
        self.assertIn("hklm_consent", consent)
        entries = scan_location_consent_store()
        self.assertIsInstance(entries, list)
        snap = get_location_snapshot()
        self.assertIn("active_apps", snap)
        idx = LocationAccessIndex(entries)
        self.assertIsNotNone(idx)

    def test_icon_engine_extracts_real_exe_and_pwa_lnk(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            resolver = IconResolver(icons_dir=td)
            # Ring 2/4 running process extraction on real Windows executable
            rel = resolver.resolve_for_app(sys.executable, ring=4, is_running=True)
            self.assertIsNotNone(rel)
            png_path = os.path.join(td, os.path.basename(rel))
            self.assertTrue(os.path.isfile(png_path))
            with open(png_path, "rb") as fp:
                self.assertEqual(fp.read(8), b"\x89PNG\r\n\x1a\n")

            # Second call hits cache cleanly
            mtime_before = os.path.getmtime(png_path)
            rel_cached = resolver.resolve_for_app(sys.executable, ring=4, is_running=True)
            self.assertEqual(rel_cached, rel)
            self.assertEqual(os.path.getmtime(png_path), mtime_before)

            # Optional real Chrome PWA YouTube.lnk check if present on host
            yt_lnk = os.path.join(
                os.environ.get("USERPROFILE", ""),
                r"AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Chrome Apps\YouTube.lnk",
            )
            if os.path.isfile(yt_lnk):
                yt_rel = resolver.resolve_for_app(yt_lnk, ring=4, is_running=True)
                self.assertIsNotNone(yt_rel)
                with open(os.path.join(td, os.path.basename(yt_rel)), "rb") as fp:
                    self.assertEqual(fp.read(8), b"\x89PNG\r\n\x1a\n")

            # Fallback path recovery when launch_path is missing
            fallback_rel = resolver.resolve_for_app(
                r"C:\NonExistent\MissingApp.lnk",
                ring=4,
                is_running=True,
                fallback_path=sys.executable,
            )
            self.assertIsNotNone(fallback_rel)
            self.assertTrue(os.path.isfile(os.path.join(td, os.path.basename(fallback_rel))))

    def test_icon_http_server_serves_and_auto_extracts_from_custom_dirs(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            icons_dir = os.path.join(td, "custom_icons")
            state_file = os.path.join(td, "custom_collector.json")
            with open(state_file, "w", encoding="utf-8") as fp:
                json.dump({"meta": {"icons_dir": icons_dir}, "apps": []}, fp)

            resolver = IconResolver(icons_dir=icons_dir)
            rel = resolver.resolve_for_app(sys.executable, ring=4, is_running=True)
            self.assertIsNotNone(rel)
            icon_filename = os.path.basename(rel)
            icon_path = os.path.join(icons_dir, icon_filename)
            self.assertTrue(os.path.isfile(icon_path))

            # Remove cached PNG on disk to verify on-demand auto-extraction via HTTP
            os.remove(icon_path)
            self.assertFalse(os.path.exists(icon_path))

            server, port, _ = create_control_http_server(
                runtime_dir=ROOT_DIR,
                port=0,
                icons_dir=icons_dir,
                state_file=state_file,
                icon_resolver=resolver,
            )
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            base = f"http://127.0.0.1:{port}"
            try:
                with urllib.request.urlopen(f"{base}/api/capabilities", timeout=5) as resp:
                    caps = json.loads(resp.read().decode("utf-8"))
                    self.assertEqual(caps["port"], port)
                    self.assertEqual(os.path.abspath(caps["icons_dir"]), os.path.abspath(icons_dir))

                with urllib.request.urlopen(f"{base}/collector.json", timeout=5) as resp:
                    snap = json.loads(resp.read().decode("utf-8"))
                    self.assertEqual(snap["meta"]["icons_dir"], icons_dir)

                with urllib.request.urlopen(f"{base}/icons/{icon_filename}", timeout=5) as resp:
                    self.assertEqual(resp.status, 200)
                    self.assertEqual(resp.headers.get("Content-Type"), "image/png")
                    self.assertEqual(resp.read(8), b"\x89PNG\r\n\x1a\n")

                with self.assertRaises(urllib.error.HTTPError) as ctx:
                    urllib.request.urlopen(f"{base}/icons/nonexistent_0000.png", timeout=5)
                self.assertEqual(ctx.exception.code, 404)
            finally:
                server.shutdown()
                server.server_close()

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

    def test_live_nonpackaged_permissions_and_terminate_disposable_child(self) -> None:
        perms = get_nonpackaged_permissions()
        self.assertEqual(set(perms.keys()), {"microphone", "webcam", "location"})
        for val in perms.values():
            self.assertIn(val, ("Allow", "Deny", "Prompt", "Unknown"))

        proc = subprocess.Popen(
            [sys.executable, "-c", "import time; time.sleep(30)"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            time.sleep(0.2)
            self.assertIsNone(proc.poll())
            res = terminate_app_processes([proc.pid], include_children=True)
            self.assertTrue(res["ok"], msg=res)
            self.assertEqual(res["status_code"], 200)
            self.assertIn(proc.pid, res["terminated_pids"])
            proc.wait(timeout=5)
            self.assertIsNotNone(proc.poll())
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait(timeout=5)


if __name__ == "__main__":
    unittest.main()
