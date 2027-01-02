@echo off
rem First setup of the local copy on this computer. Run it once (it is safe to run again).
setlocal
cd /d "%~dp0.."
title Abbasi Poultry Supply - setup of the local copy

where php >nul 2>nul
if errorlevel 1 (
    echo.
    echo  PHP was not found on this computer.
    echo  Install "Laravel Herd" for Windows first ^(free^): https://herd.laravel.com/windows
    echo  Then close this window and run this setup again.
    echo.
    pause
    exit /b 1
)

if not exist vendor\autoload.php (
    where composer >nul 2>nul
    if errorlevel 1 (
        echo.
        echo  Composer was not found on this computer. It comes with Laravel Herd:
        echo  https://herd.laravel.com/windows
        echo.
        pause
        exit /b 1
    )
    echo.
    echo  Downloading the parts the system needs. This needs internet, one time only...
    echo.
    call composer install --no-dev --optimize-autoloader --no-interaction
    if errorlevel 1 goto failed
)

if not exist .env copy /y local\env.local .env >nul

call php artisan local:setup
if errorlevel 1 goto failed

echo.
pause
exit /b 0

:failed
echo.
echo  The setup did not finish. Read the message above, fix it, and run this setup again.
echo.
pause
exit /b 1
