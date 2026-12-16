@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title EFMD Local Media Library

echo.
echo   EFMD Local Media Library
echo   ----------------------------------------
echo   First run installs dependencies and builds the terminal.
echo   Phone and PC must be on the same Wi-Fi.
echo.

set "NODE_EXE=node"
if exist "%~dp0runtime\node.exe" set "NODE_EXE=%~dp0runtime\node.exe"
if /i "%NODE_EXE%"=="node" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo   Node.js 22+ was not found.
    echo   Install Node.js, or use the EFMD-Setup.exe installer.
    pause
    exit /b 1
  )
)

if not exist "node_modules\express\package.json" (
  echo   Installing dependencies...
  call npm.cmd install --no-audit --no-fund
  if errorlevel 1 (
    echo   Dependency installation failed.
    pause
    exit /b 1
  )
)

if not exist "v3\dist\index.html" (
  echo   Building the 3D terminal...
  if not exist "v3\node_modules" call npm.cmd --prefix v3 install --no-audit --no-fund
  call npm.cmd run v3
)

echo   Starting server; the browser will open.
echo   Close this window to stop the server.
echo.
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 1800; Start-Process 'http://127.0.0.1:8787/'"
"%NODE_EXE%" server\index.js
echo.
echo   Server stopped.
pause
