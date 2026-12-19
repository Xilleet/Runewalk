@echo off
cd /d "%~dp0"
if not exist vendor mkdir vendor
del /q vendor\*.js 2>nul

echo Downloading single-file vendor libraries...
curl -L -f -sS "https://cdn.jsdelivr.net/gh/KilledByAPixel/ZzFX@master/ZzFX.js" -o "vendor\zzfx.js" || goto :err
curl -L -f -sS "https://cdn.jsdelivr.net/npm/ogl@0.0.64/dist/ogl.umd.js" -o "vendor\ogl.umd.js" || goto :err
curl -L -f -sS "https://cdn.jsdelivr.net/npm/animejs/dist/bundles/anime.esm.min.js" -o "vendor\animejs.js" || goto :err
curl -L -f -sS "https://cdn.jsdelivr.net/npm/@tsparticles/basic@4/tsparticles.basic.bundle.min.js" -o "vendor\tsparticles.basic.bundle.min.js" || goto :err
curl -L -f -sS "https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.min.js" -o "vendor\three.module.min.js" || goto :err
curl -L -f -sS "https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js" -o "vendor\cannon-es.js" || goto :err
curl -L -f -sS "https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.core.min.js" -o "vendor\three.core.min.js" || goto :err

echo Done! All 7 files saved to vendor\
pause
exit /b 0

:err
echo Failed to download one of the files.
pause
exit /b 1