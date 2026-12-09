@echo off
setlocal
title Observatory - V2 Backend + Next.js Botony Dashboard
for %%I in ("%~dp0..") do set "BACKEND_DIR=%%~fI"
for %%I in ("%~dp0.") do set "FRONTEND_DIR=%%~fI"

echo =====================================================================
echo        OBSERVATORY: V2 BACKEND + BOTONY SUNBURST DASHBOARD
echo   acquired.py (--serve :8765) --^> collector.json --^> assembly.js --^> Next.js (:3000)
echo =====================================================================

start "Observatory V2 Daemon" /D "%BACKEND_DIR%" cmd /k python "%BACKEND_DIR%\acquired.py" 1.5 --serve --port 8765

cd /d "%FRONTEND_DIR%"
echo [*] Starting Next.js dashboard on http://localhost:3000/dashboard ...
call npm run dev
endlocal
