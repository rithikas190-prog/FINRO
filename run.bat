@echo off
setlocal enabledelayedexpansion

title FINORA AI Launcher

echo ========================================================
echo   FINORA AI - Personal Financial Digital Twin Platform
echo ========================================================
echo.

if not exist "backend\app\main.py" (
    echo [ERROR] backend\app\main.py not found. Run this script from the project root directory.
    pause
    exit /b 1
)

if not exist "frontend\package.json" (
    echo [ERROR] frontend\package.json not found. Run this script from the project root directory.
    pause
    exit /b 1
)

if not exist "data\finora_bank_statement_dataset.csv" (
    echo [WARNING] data\finora_bank_statement_dataset.csv not found. You can still upload your own CSV files.
)

where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed or not on PATH.
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js / npm is not installed or not on PATH.
    pause
    exit /b 1
)

if not exist "frontend\node_modules" (
    echo [INFO] Installing frontend dependencies...
    pushd frontend
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        popd
        pause
        exit /b 1
    )
    popd
)

echo [INFO] Starting FastAPI Backend on http://127.0.0.1:8000 ...
start "FINORA AI Backend (Port 8000)" cmd /k "cd /d "%~dp0backend" && python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

echo [INFO] Starting React Frontend on http://localhost:5173 ...
start "FINORA AI Frontend (Port 5173)" cmd /k "cd /d "%~dp0frontend" && npm run dev -- --port 5173"

echo.
echo ========================================================
echo   FINORA AI is launching in two terminal windows:
echo   - Frontend URL : http://localhost:5173
echo   - Backend API  : http://127.0.0.1:8000
echo   - API Docs     : http://127.0.0.1:8000/docs
echo.
echo   To stop FINORA AI: Close both opened terminal windows
echo   or press Ctrl+C inside each window.
echo ========================================================
echo.
pause
