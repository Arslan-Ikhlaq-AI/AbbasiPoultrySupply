@echo off
rem Puts a backup folder into the local copy (for example the newest data of the live system).
setlocal
cd /d "%~dp0.."
title Abbasi Poultry Supply - import a backup folder

echo.
echo  Drag the backup folder into this window, then press Enter.
echo  (The main folder with all its days, or the folder of one day.)
echo.
set "FOLDER="
set /p "FOLDER=Backup folder: "
if not defined FOLDER exit /b 0
set FOLDER=%FOLDER:"=%

call php artisan backup:import "%FOLDER%"
echo.
pause
