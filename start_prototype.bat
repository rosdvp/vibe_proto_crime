@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

where node.exe >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js is required to run the prototype.
    echo Download and install Node.js from https://nodejs.org/
    echo.
    pause
    exit /b 1
)

if not exist "node_modules\vite\bin\vite.js" (
    echo First launch: installing dependencies...
    call npm.cmd install --ignore-scripts --no-audit --no-fund
    if errorlevel 1 (
        echo.
        echo [ERROR] Failed to install dependencies.
        pause
        exit /b 1
    )
)

echo Starting the prototype...
start "MMA Prototype Server" cmd.exe /k "npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort"
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:5173/"

exit /b 0
