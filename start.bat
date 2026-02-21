@echo off
REM API Manager Launcher Script (Windows)
REM This script starts the server and opens the browser automatically

echo.
echo 🚀 Starting API Manager...
echo.

REM Get the directory where the batch file is located
cd /d "%~dp0"

REM Kill any existing process on port 3000
taskkill /F /IM node.exe >nul 2>&1

REM Wait a moment
timeout /t 1 /nobreak >nul

REM Start the server
start cmd /k "node server.js"

REM Wait for the server to start
timeout /t 3 /nobreak >nul

REM Open the browser
start http://localhost:3000

echo.
echo ✅ API Manager is running at http://localhost:3000
echo 📝 The server window will stay open. Close it to stop the server.
echo.
pause
