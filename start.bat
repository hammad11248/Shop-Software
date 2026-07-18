@echo off
title OPICC Startup Runner
echo ====================================================
echo           Starting OPICC Desktop Application...
echo ====================================================

rem 1. Check PostgreSQL Service
echo [1/3] Checking database system...
netstat -ano | findstr :5432 >nul
if %errorlevel% neq 0 (
    echo Database port 5432 is not active. Attempting to start service...
    net start postgresql-x64-16 >nul 2>&1
    if %errorlevel% neq 0 (
        net start postgresql-x64-15 >nul 2>&1
        if %errorlevel% neq 0 (
            net start postgresql >nul 2>&1
            if %errorlevel% neq 0 (
                echo WARNING: Could not start PostgreSQL service automatically.
                echo If Postgres is not running locally, database connections will fail.
            )
        )
    )
) else (
    echo Database port 5432 is active.
)

rem 2. Check if client needs to be built
if not exist "client\dist" (
    echo [2/3] First-time launch detected. Building React frontend client...
    start /wait /d client cmd /c "npm run build"
) else (
    echo [2/3] React frontend build folder exists.
)

rem 3. Start the Express Engine
echo [3/3] Launching Backend Engine...
start "OPICC Engine" /d server cmd /c "npm start"

echo Waiting for OPICC Engine to respond...
:wait_loop
powershell -Command "try { $r = Invoke-WebRequest -Uri http://localhost:3000/api/auth/status -UseBasicParsing -TimeoutSec 1; exit 0 } catch { exit 1 }" >nul 2>&1
if %errorlevel% neq 0 (
    timeout /t 1 /nobreak >nul
    goto wait_loop
)

echo OPICC Engine is online. Launching App Shell...
start chrome --app=http://localhost:3000
if %errorlevel% neq 0 (
    echo Failed to start Chrome in app mode. Opening default browser...
    start http://localhost:3000
)

echo Startup complete!
exit
