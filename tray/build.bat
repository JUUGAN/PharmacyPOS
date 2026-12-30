@echo off
title Build MediFlow Tray App
cd /d "%~dp0"

echo.
echo  Building MediFlowPOS.exe...
echo.

pip install pystray pillow pyinstaller -q

python -m PyInstaller --onefile --windowed --name MediFlowPOS --collect-all pystray tray_app.py

if errorlevel 1 (
    echo.
    echo  [ERROR] Build failed — see errors above.
    pause
    exit /b 1
)

copy /Y dist\MediFlowPOS.exe ..\MediFlowPOS.exe

echo.
echo  Done!  MediFlowPOS.exe copied to project root.
echo  Double-click MediFlowPOS.exe to run.
echo.
pause
