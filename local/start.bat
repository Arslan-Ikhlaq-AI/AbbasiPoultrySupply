@echo off
rem Starts the local copy. Keep this window open while you work; close it to stop the system.
setlocal
cd /d "%~dp0.."
title Abbasi Poultry Supply (local copy) - keep this window open

if not exist .env (
    echo.
    echo  The local copy is not set up yet. Run local\setup.bat first.
    echo.
    pause
    exit /b 1
)

rem A full copy of the database file first (the last 14 days of copies are kept).
call php artisan app:backup >nul 2>nul

rem The day by day backup, by itself every few minutes, as long as this window is open.
start "" /b cmd /c "php artisan schedule:work >> storage\logs\schedule.log 2>&1"

echo.
echo  Abbasi Poultry Supply - LOCAL COPY
echo.
echo  Open this address in the browser:   http://localhost:8000
echo  Keep this window open while you work. Close it to stop the system.
echo.

start "" http://localhost:8000
call php artisan serve --host=127.0.0.1 --port=8000

echo.
echo  The system has stopped.
pause
