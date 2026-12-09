"""
build_bundle.py - Package observatory_backend as a standalone zero-dependency bundle.

Default: builds `dist/observatory-daemon.pyz` using Python's built-in zipapp.
Optional: pass `--exe` to also compile `dist/observatory-daemon.exe` if PyInstaller
is installed.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import zipapp

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PKG_DIR = os.path.join(ROOT_DIR, "observatory_backend")
DIST_DIR = os.path.join(ROOT_DIR, "dist")


def build_pyz(output_name: str = "observatory-daemon.pyz") -> str:
    os.makedirs(DIST_DIR, exist_ok=True)
    target = os.path.join(DIST_DIR, output_name)
    with tempfile.TemporaryDirectory() as staging:
        shutil.copy2(os.path.join(ROOT_DIR, "acquired.py"), os.path.join(staging, "acquired.py"))
        dest_pkg = os.path.join(staging, "observatory_backend")
        shutil.copytree(
            PKG_DIR,
            dest_pkg,
            ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "*.pyo"),
        )
        zipapp.create_archive(
            staging,
            target=target,
            interpreter="/usr/bin/env python3",
            main="acquired:main",
            compressed=True,
        )
    return target


def build_exe() -> int:
    os.makedirs(DIST_DIR, exist_ok=True)
    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--onefile",
        "--name",
        "observatory-daemon",
        "--distpath",
        DIST_DIR,
        os.path.join(ROOT_DIR, "acquired.py"),
    ]
    return subprocess.call(cmd, cwd=ROOT_DIR)


def main() -> int:
    parser = argparse.ArgumentParser(description="Build portable Observatory backend bundles")
    parser.add_argument("--exe", action="store_true", help="Also build single-file .exe via PyInstaller")
    args = parser.parse_args()

    pyz_path = build_pyz()
    size_kb = os.path.getsize(pyz_path) / 1024.0
    print(f"[OK] Built portable zipapp: {pyz_path} ({size_kb:.1f} KB)")

    if args.exe:
        rc = build_exe()
        if rc != 0:
            print("[!] PyInstaller build failed or PyInstaller is not installed.")
            return rc
        print(f"[OK] Built standalone executable in: {DIST_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
