@echo off
rem Saves the work since the last backup into the backup folder, now.
setlocal
cd /d "%~dp0.."
title Abbasi Poultry Supply - backup now

call php artisan backup:days
echo.
pause
