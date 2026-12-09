@echo off
setlocal
title Observatory - Full Stack Launcher
for %%I in ("%~dp0..") do set "ROOT_DIR=%%~fI"
cd /d "%ROOT_DIR%"
color 0A

echo =====================================================================
echo               OBSERVATORY: FULL-STACK LAUNCHER
echo   acquired.py (--serve)  --^>  collector.json  --^>  assembly.js  --^>  botony.js
echo =====================================================================
echo [*] Checking Python environment...
python --version >nul 2>&1
if %errorlevel% neq 0 (
    color 0C
    echo [!] ERROR: Python is not found in your system PATH.
    echo     Please install Python 3.9+ and add it to PATH.
    pause
    exit /b 1
)

echo [*] Starting Observatory telemetry + control server and opening Radar UI...
echo [*] Press Ctrl+C at any time to stop cleanly.
echo =====================================================================
python "%ROOT_DIR%\acquired.py" 1.5 --serve --port 8765 --open-ui

if exist "%ROOT_DIR%\acquired.pid" del /q "%ROOT_DIR%\acquired.pid" >nul 2>&1
pause
endlocal
