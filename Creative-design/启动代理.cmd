@echo off
cd /d "%~dp0"
echo ============================================
echo  Local proxy : http://127.0.0.1:8879
echo  Ark  key    : ark_key.txt
echo  MiniMax key : mm_key.txt
echo  Keep this window open. Close it to stop.
echo ============================================
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0ark_proxy.ps1"
echo.
echo Proxy stopped. Press any key to close.
pause >nul
