@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Observatory - V2 Backend + Next.js Botony Dashboard

for %%I in ("%~dp0..") do set "DEFAULT_BACKEND_DIR=%%~fI"
for %%I in ("%~dp0.") do set "FRONTEND_DIR=%%~fI"

if defined OBSERVATORY_BACKEND_DIR (
    set "BACKEND_DIR=%OBSERVATORY_BACKEND_DIR%"
) else (
    set "BACKEND_DIR=%DEFAULT_BACKEND_DIR%"
)

echo =====================================================================
echo        OBSERVATORY: V2 BACKEND + BOTONY SUNBURST DASHBOARD
echo   acquired.py (--serve) --^> collector.json --^> assembly.js --^> Next.js
echo =====================================================================

if not exist "%BACKEND_DIR%\acquired.py" (
    echo [!] ERROR: Could not locate V2 backend at "%BACKEND_DIR%\acquired.py".
    echo     Keep Observatory-frontend inside observatory-backend or set OBSERVATORY_BACKEND_DIR.
    pause
    exit /b 1
)

rem --- Find real Python >= 3.9 (skipping Windows Store 0-byte python.exe stub) ---
set "PY_EXE="
for %%C in ("python" "py -3" "python3") do (
    if not defined PY_EXE (
        for /f "usebackq delims=" %%P in (`%%~C -c "import sys; print(sys.executable) if sys.version_info >= (3,9) else sys.exit(1)" 2^>nul`) do (
            if not defined PY_EXE set "PY_EXE=%%~P"
        )
    )
)

if not defined PY_EXE (
    echo [!] ERROR: Python 3.9+ was not found ^(or only the Windows Store stub exists^).
    echo     Install Python 3.9+ from https://www.python.org/downloads/ and try again.
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [!] ERROR: Node.js / npm was not found in PATH.
    echo     Install Node.js LTS ^(18.18+ or 20+^) from https://nodejs.org/ and try again.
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

rem --- Probe ports 8765..8775 and 3000..3010 cleanly without hijacking other apps ---
set "BACKEND_PORT="
set "BACKEND_STATE="
set "DASH_PORT="
set "DASH_STATE="

for /f "usebackq tokens=1,2 delims==" %%A in (`powershell -NoProfile -Command ^
  "$ErrorActionPreference = 'SilentlyContinue';" ^
  "$used = @([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port });" ^
  "$bPort = $null; $bState = 'START';" ^
  "foreach ($p in 8765..8775) {" ^
  "  if ($used -contains $p) {" ^
  "    try { $r = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $p + '/api/capabilities') -TimeoutSec 1; if ($r.control_enabled) { $bPort = $p; $bState = 'REUSE'; break } } catch {}" ^
  "  } elseif ($null -eq $bPort) { $bPort = $p }" ^
  "}" ^
  "if ($null -eq $bPort) { $bPort = 8765 };" ^
  "$dPort = $null; $dState = 'START';" ^
  "foreach ($p in 3000..3010) {" ^
  "  if ($used -contains $p) {" ^
  "    try { $r = Invoke-RestMethod -Uri ('http://127.0.0.1:' + $p + '/api/capabilities') -TimeoutSec 1; if ($null -ne $r.host) { $dPort = $p; $dState = 'REUSE'; break } } catch {}" ^
  "  } elseif ($null -eq $dPort) { $dPort = $p }" ^
  "}" ^
  "if ($null -eq $dPort) { $dPort = 3000 };" ^
  "Write-Output ('BACKEND_PORT=' + $bPort);" ^
  "Write-Output ('BACKEND_STATE=' + $bState);" ^
  "Write-Output ('DASH_PORT=' + $dPort);" ^
  "Write-Output ('DASH_STATE=' + $dState)"`) do (
    set "%%A=%%B"
)

if not defined BACKEND_PORT set "BACKEND_PORT=8765"
if not defined BACKEND_STATE set "BACKEND_STATE=START"
if not defined DASH_PORT set "DASH_PORT=3000"
if not defined DASH_STATE set "DASH_STATE=START"

set "OBSERVATORY_BACKEND_DIR=%BACKEND_DIR%"
set "OBSERVATORY_CONTROL_URL=http://127.0.0.1:%BACKEND_PORT%"

if /I "%BACKEND_STATE%"=="REUSE" (
    echo [*] Observatory V2 daemon already listening on :%BACKEND_PORT% - reusing running instance.
) else (
    echo [*] Using Python: "%PY_EXE%"
    echo [*] Starting V2 telemetry + control server on http://127.0.0.1:%BACKEND_PORT% ...
    start "Observatory V2 Daemon" /D "%BACKEND_DIR%" cmd /k ""%PY_EXE%" acquired.py 1.5 --serve --port %BACKEND_PORT%"
)

if /I "%DASH_STATE%"=="REUSE" (
    echo [*] Observatory Next.js dashboard already running on http://localhost:%DASH_PORT%/dashboard
    if not "%OBSERVATORY_NO_BROWSER%"=="1" start "" "http://localhost:%DASH_PORT%/dashboard"
    exit /b 0
)

if exist "%FRONTEND_DIR%\.next\dev\lock" (
    del /q "%FRONTEND_DIR%\.next\dev\lock" >nul 2>&1
)

if not "%OBSERVATORY_NO_BROWSER%"=="1" (
    start "" /b powershell -NoProfile -Command "for ($i=0; $i -lt 180; $i++) { try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', %DASH_PORT%); $c.Close(); Start-Process 'http://localhost:%DASH_PORT%/dashboard'; break } catch { Start-Sleep -Milliseconds 500 } }"
)

echo [*] Starting Next.js dashboard on http://localhost:%DASH_PORT%/dashboard ...
call npm run dev -- -p %DASH_PORT%
if errorlevel 1 (
    echo.
    echo [!] Next.js server exited with an error.
    pause
    exit /b 1
)
endlocal
