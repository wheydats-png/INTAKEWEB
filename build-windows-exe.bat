@echo off
cd /d "%~dp0"
echo ========================================================================
echo   BNIS Intake - DSWD Region XII SFP CY 2026
echo   Building Standalone Windows Installer and Portable EXE
echo ========================================================================
echo.

if not exist "package.json" goto :no_pkg
where node >nul 2>nul
if errorlevel 1 goto :no_node

echo [1/3] Installing app dependencies...
call npm install --legacy-peer-deps
if errorlevel 1 goto :fail_npm

echo.
echo [2/3] Installing Electron 35 and electron-builder...
call npm install --no-save --legacy-peer-deps electron@35 electron-builder@25
if errorlevel 1 goto :fail_electron

echo.
echo [3/3] Packaging standalone Windows EXE files into release folder...
call npm run build:win
if errorlevel 1 goto :fail_build

echo.
echo ========================================================================
echo   BUILD COMPLETE! Opening the release folder with your EXE files...
echo ========================================================================
explorer release
pause
exit /b 0

:no_pkg
echo [ERROR] package.json was not found in: %CD%
echo Please run this script inside the extracted project folder next to package.json.
pause
exit /b 1

:no_node
echo [ERROR] Node.js is not installed. Download Node.js 22 LTS from https://nodejs.org
pause
exit /b 1

:fail_npm
echo [ERROR] npm install failed.
pause
exit /b 1

:fail_electron
echo [ERROR] Failed to install Electron and electron-builder.
pause
exit /b 1

:fail_build
echo [ERROR] Windows EXE packaging failed. Check the output above.
pause
exit /b 1
