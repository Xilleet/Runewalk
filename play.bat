@echo off
cd /d "%~dp0"

set "PORT=8000"
set "PY="

python --version >nul 2>nul
if %errorlevel%==0 set "PY=python"

if not defined PY (
    py -3 --version >nul 2>nul
    if %errorlevel%==0 set "PY=py -3"
)

if not defined PY (
    echo Python not found. Install Python from https://www.python.org/
    pause
    exit /b 1
)

echo Server: http://localhost:%PORT%/
echo Close this window or press Ctrl+C to stop.
echo.

start "" /b cmd /c "ping -n 2 127.0.0.1 >nul && start http://localhost:%PORT%/"
%PY% -m http.server %PORT% --bind 127.0.0.1