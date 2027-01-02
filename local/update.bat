@echo off
rem Brings the local copy to the newest version of the system. Needs internet.
rem Do this whenever the live system was updated, before you import or export again.
setlocal
cd /d "%~dp0.."
title Abbasi Poultry Supply - update the local copy

rem A full copy of the database file first, in case anything goes wrong.
call php artisan app:backup

where git >nul 2>nul
if errorlevel 1 (
    echo.
    echo  Git was not found, so the new version cannot be downloaded by itself.
    echo  Copy the new project files over this folder, then run this update again.
    echo.
) else (
    if exist .git call git pull --ff-only
)

call composer install --no-dev --optimize-autoloader --no-interaction
call php artisan migrate --force
call php artisan optimize:clear

echo.
echo  Done. Start the system again with local\start.bat
echo.
pause
