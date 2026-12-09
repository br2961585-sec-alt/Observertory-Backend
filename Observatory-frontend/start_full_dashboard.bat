@echo off
setlocal EnableExtensions
title Observatory - V2 Backend + Next.js Botony Dashboard
for %%I in ("%~dp0..") do set "BACKEND_DIR=%%~fI"
for %%I in ("%~dp0.") do set "FRONTEND_DIR=%%~fI"

echo =====================================================================
echo        OBSERVATORY: V2 BACKEND + BOTONY SUNBURST DASHBOARD
echo   acquired.py (--serve :8765) --^> collector.json --^> assembly.js --^> Next.js (:3000)
echo =====================================================================

where python >nul 2>&1
if errorlevel 1 (
    echo [!] ERROR: Python 3.9+ was not found in PATH.
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [!] ERROR: Node.js / npm was not found in PATH.
    pause
    exit /b 1
)

if not exist "%BACKEND_DIR%\acquired.py" (
    echo [!] ERROR: Could not locate V2 backend at "%BACKEND_DIR%\acquired.py".
    pause
    exit /b 1
)

cd /d "%FRONTEND_DIR%"

if not exist "%FRONTEND_DIR%\node_modules" (
    echo [*] Installing frontend dependencies ^(first run^)...
    call npm install
    if errorlevel 1 (
        echo [!] ERROR: npm install failed.
        pause
        exit /b 1
    )
)

netstat -ano -p TCP | findstr /R /C:":8765 .*LISTENING" >nul 2>&1
if errorlevel 1 (
    echo [*] Starting V2 telemetry + control server on http://127.0.0.1:8765 ...
    start "Observatory V2 Daemon" /D "%BACKEND_DIR%" cmd /k python "%BACKEND_DIR%\acquired.py" 1.5 --serve --port 8765
) else (
    echo [*] V2 daemon already listening on :8765 - reusing running instance.
)

netstat -ano -p TCP | findstr /R /C:":3000 .*LISTENING" >nul 2>&1
if not errorlevel 1 (
    echo [*] Next.js dashboard already running on http://localhost:3000/dashboard
    if not "%OBSERVATORY_NO_BROWSER%"=="1" start "" "http://localhost:3000/dashboard"
    exit /b 0
)

if exist "%FRONTEND_DIR%\.next\dev\lock" (
    del /q "%FRONTEND_DIR%\.next\dev\lock" >nul 2>&1
)

if not "%OBSERVATORY_NO_BROWSER%"=="1" (
    start "" /b powershell -NoProfile -Command "for ($i=0; $i -lt 40; $i++) { try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', 3000); $c.Close(); Start-Process 'http://localhost:3000/dashboard'; break } catch { Start-Sleep -Milliseconds 500 } }"
)

echo [*] Starting Next.js dashboard on http://localhost:3000/dashboard ...
call npm run dev
if errorlevel 1 (
    echo.
    echo [!] Next.js server exited with an error.
    pause
)
endlocal
