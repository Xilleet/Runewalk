@echo off
cd /d "%~dp0"

where node >nul 2>nul || (
  echo Node.js is required to run vendor-sync.mjs
  pause
  exit /b 1
)

echo Syncing vendor libraries with vendor\manifest.json...
node vendor-sync.mjs %*
if errorlevel 1 (
  echo Failed! Existing working files were kept intact.
  pause
  exit /b 1
)

echo Done!
pause
exit /b 0