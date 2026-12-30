@echo off
title Pharmacy POS Server
cd /d "%~dp0"

echo.
echo  =========================================
echo   MediFlow Pharmacy POS  ^|  Starting...
echo  =========================================
echo.

:: Check if the build exists
if not exist "server\dist\index.js" (
    echo  [ERROR] Build not found. Running build first...
    call npm run build
    if errorlevel 1 (
        echo  [ERROR] Build failed. Fix errors above and try again.
        pause
        exit /b 1
    )
)

echo  Server starting on http://localhost:3001
echo  Press Ctrl+C to stop.
echo.

set NODE_ENV=production
node server/dist/index.js

echo.
echo  Server stopped.
pause
