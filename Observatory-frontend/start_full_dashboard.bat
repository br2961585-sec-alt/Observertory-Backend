@echo off
setlocal EnableExtensions EnableDelayedExpansion
title Observatory - Backend + Next.js Botony Dashboard

for %%I in ("%~dp0..") do set "DEFAULT_BACKEND_DIR=%%~fI"
for %%I in ("%~dp0.") do set "FRONTEND_DIR=%%~fI"

if defined OBSERVATORY_BACKEND_DIR (
    set "BACKEND_DIR=%OBSERVATORY_BACKEND_DIR%"
) else (
    set "BACKEND_DIR=%DEFAULT_BACKEND_DIR%"
)

if not defined OBSERVATORY_HOST set "OBSERVATORY_HOST=127.0.0.1"

echo =====================================================================
echo        OBSERVATORY: BACKEND + BOTONY SUNBURST DASHBOARD
echo   acquired.py (--serve) --^> collector.json --^> assembly.js --^> Next.js
echo =====================================================================

if not exist "%BACKEND_DIR%\acquired.py" (
    echo [!] ERROR: Could not locate backend at "%BACKEND_DIR%\acquired.py".
    echo     Keep Observatory-frontend inside the backend folder or set OBSERVATORY_BACKEND_DIR.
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

rem --- Dynamically discover running server or pick free ports without hardcoding ---
set "BACKEND_PORT="
set "BACKEND_STATE="
set "DASH_PORT="
set "DASH_STATE="

for /f "usebackq tokens=1,2 delims==" %%A in (`powershell -NoProfile -Command ^
  "$ErrorActionPreference = 'SilentlyContinue';" ^
  "$h = $env:OBSERVATORY_HOST; if ([string]::IsNullOrWhiteSpace($h)) { $h = '127.0.0.1' };" ^
  "$used = @([System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port });" ^
  "function Get-FreePort([int]$pref, [int[]]$range) {" ^
  "  if ($pref -gt 0 -and -not ($used -contains $pref)) { return $pref }" ^
  "  foreach ($p in $range) { if (-not ($used -contains $p)) { return $p } }" ^
  "  $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0);" ^
  "  $l.Start(); $ep = $l.LocalEndpoint.Port; $l.Stop(); return $ep" ^
  "}" ^
  "$bPort = $null; $bState = 'START';" ^
  "$srvFile = Join-Path $env:BACKEND_DIR 'acquired.server.json';" ^
  "if (Test-Path $srvFile) {" ^
  "  try {" ^
  "    $info = Get-Content $srvFile -Raw | ConvertFrom-Json;" ^
  "    if ($info.url) {" ^
  "      $r = Invoke-RestMethod -Uri ($info.url.TrimEnd('/') + '/api/capabilities') -TimeoutSec 1;" ^
  "      if ($r.control_enabled) { $bPort = [int]$info.port; $bState = 'REUSE' }" ^
  "    }" ^
  "  } catch {}" ^
  "}" ^
  "if ($null -eq $bPort) {" ^
  "  $reqB = 0; if ($env:BACKEND_PORT) { $reqB = [int]$env:BACKEND_PORT } elseif ($env:OBSERVATORY_PORT) { $reqB = [int]$env:OBSERVATORY_PORT };" ^
  "  $bRange = if ($reqB -gt 0) { @($reqB) } else { 8765..8775 };" ^
  "  foreach ($p in $bRange) {" ^
  "    if ($used -contains $p) {" ^
  "      try { $r = Invoke-RestMethod -Uri ('http://' + $h + ':' + $p + '/api/capabilities') -TimeoutSec 1; if ($r.control_enabled) { $bPort = $p; $bState = 'REUSE'; break } } catch {}" ^
  "    }" ^
  "  }" ^
  "  if ($null -eq $bPort) { $bPort = Get-FreePort $reqB (8765..8775) }" ^
  "}" ^
  "$dPort = $null; $dState = 'START';" ^
  "$reqD = 0; if ($env:DASH_PORT) { $reqD = [int]$env:DASH_PORT };" ^
  "$dRange = if ($reqD -gt 0) { @($reqD) } else { 3000..3010 };" ^
  "foreach ($p in $dRange) {" ^
  "  if ($used -contains $p) {" ^
  "    try { $r = Invoke-RestMethod -Uri ('http://' + $h + ':' + $p + '/api/capabilities') -TimeoutSec 1; if ($null -ne $r.host) { $dPort = $p; $dState = 'REUSE'; break } } catch {}" ^
  "  }" ^
  "}" ^
  "if ($null -eq $dPort) { $dPort = Get-FreePort $reqD (3000..3010) };" ^
  "Write-Output ('BACKEND_PORT=' + $bPort);" ^
  "Write-Output ('BACKEND_STATE=' + $bState);" ^
  "Write-Output ('DASH_PORT=' + $dPort);" ^
  "Write-Output ('DASH_STATE=' + $dState)"`) do (
    set "%%A=%%B"
)

if not defined BACKEND_STATE set "BACKEND_STATE=START"
if not defined DASH_STATE set "DASH_STATE=START"

set "OBSERVATORY_BACKEND_DIR=%BACKEND_DIR%"
set "OBSERVATORY_CONTROL_HOST=%OBSERVATORY_HOST%"
set "OBSERVATORY_CONTROL_URL=http://%OBSERVATORY_HOST%:%BACKEND_PORT%"

if /I "%BACKEND_STATE%"=="REUSE" (
    echo [*] Observatory daemon already listening on http://%OBSERVATORY_HOST%:%BACKEND_PORT% - reusing running instance.
) else (
    echo [*] Using Python: "%PY_EXE%"
    echo [*] Starting telemetry + icon + control server on http://%OBSERVATORY_HOST%:%BACKEND_PORT% ...
    start "Observatory Daemon" /D "%BACKEND_DIR%" cmd /k ""%PY_EXE%" acquired.py 1.5 --serve --host %OBSERVATORY_HOST% --port %BACKEND_PORT%"
)

if /I "%DASH_STATE%"=="REUSE" (
    echo [*] Observatory Next.js dashboard already running on http://%OBSERVATORY_HOST%:%DASH_PORT%/dashboard
    if not "%OBSERVATORY_NO_BROWSER%"=="1" start "" "http://%OBSERVATORY_HOST%:%DASH_PORT%/dashboard"
    exit /b 0
)

if exist "%FRONTEND_DIR%\.next\dev\lock" (
    del /q "%FRONTEND_DIR%\.next\dev\lock" >nul 2>&1
)

if /I "%OBSERVATORY_DEV%"=="1" (
    if not "%OBSERVATORY_NO_BROWSER%"=="1" (
        start "" /b powershell -NoProfile -Command "for ($i=0; $i -lt 180; $i++) { try { $c = New-Object Net.Sockets.TcpClient('%OBSERVATORY_HOST%', %DASH_PORT%); $c.Close(); Start-Process 'http://%OBSERVATORY_HOST%:%DASH_PORT%/dashboard'; break } catch { Start-Sleep -Milliseconds 500 } }"
    )
    echo [*] Starting Next.js dev server on http://%OBSERVATORY_HOST%:%DASH_PORT%/dashboard ...
    call npm run dev -- -H %OBSERVATORY_HOST% -p %DASH_PORT%
) else (
    set "NEED_BUILD=0"
    for /f "usebackq delims=" %%R in (`powershell -NoProfile -Command ^
      "$ErrorActionPreference = 'SilentlyContinue';" ^
      "$buildId = Join-Path $env:FRONTEND_DIR '.next\BUILD_ID';" ^
      "if ($env:OBSERVATORY_REBUILD -eq '1' -or -not (Test-Path $buildId)) { Write-Output '1'; exit 0 }" ^
      "$bt = (Get-Item $buildId).LastWriteTimeUtc;" ^
      "$files = @();" ^
      "foreach ($d in @('app','components','context','lib','public')) { $p = Join-Path $env:FRONTEND_DIR $d; if (Test-Path $p) { $files += Get-ChildItem -Path $p -Recurse -File } }" ^
      "foreach ($f in @('next.config.mjs','package.json','.env.local')) { $p = Join-Path $env:FRONTEND_DIR $f; if (Test-Path $p) { $files += Get-Item $p } }" ^
      "$asm = Join-Path $env:BACKEND_DIR 'assembly.js'; if (Test-Path $asm) { $files += Get-Item $asm };" ^
      "$stale = $files | Where-Object { $_.LastWriteTimeUtc -gt $bt } | Select-Object -First 1;" ^
      "if ($stale) { Write-Output '1' } else { Write-Output '0' }"`) do (
        set "NEED_BUILD=%%R"
    )
    if "%NEED_BUILD%"=="1" (
        echo [*] Building Observatory frontend ^(preventing OneDrive file-lock errors^)...
        call npm run build
        if errorlevel 1 (
            echo.
            echo [!] Next.js build failed.
            pause
            exit /b 1
        )
    )
    if not "%OBSERVATORY_NO_BROWSER%"=="1" (
        start "" /b powershell -NoProfile -Command "for ($i=0; $i -lt 180; $i++) { try { $c = New-Object Net.Sockets.TcpClient('%OBSERVATORY_HOST%', %DASH_PORT%); $c.Close(); Start-Process 'http://%OBSERVATORY_HOST%:%DASH_PORT%/dashboard'; break } catch { Start-Sleep -Milliseconds 500 } }"
    )
    echo [*] Starting Next.js dashboard on http://%OBSERVATORY_HOST%:%DASH_PORT%/dashboard ...
    call npm run start -- -H %OBSERVATORY_HOST% -p %DASH_PORT%
)
if errorlevel 1 (
    echo.
    echo [!] Next.js server exited with an error.
    pause
    exit /b 1
)
endlocal
