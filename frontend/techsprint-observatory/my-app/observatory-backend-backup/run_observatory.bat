@echo off
title Observatory - Full System Launcher
cd /d "%~dp0"
color 0A

echo =====================================================================
echo               OBSERVATORY: FULL SYSTEM LAUNCHER
echo =====================================================================
echo [*] Checking Python environment...
python --version >nul 2>&1
if %errorlevel% neq 0 (
    color 0C
    echo [!] ERROR: Python is not found in your system PATH.
    echo     Please install Python 3.9+ and ensure "Add to PATH" is checked.
    pause
    exit /b 1
)

python launcher.py

pause
