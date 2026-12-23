@echo off
cd /d "%~dp0"
echo ========================================================================
echo   BNIS Intake - DSWD Region XII SFP CY 2026
echo   Building Standalone Windows Installer + Portable (.exe)
echo ========================================================================
echo.

if not exist "package.json" (
  echo [ERROR] package.json was not found in this folder:
  echo         %CD%
  echo.
  echo Please download and EXTRACT the ENTIRE project ZIP first, then open
  echo the extracted folder and double-click build-windows-exe.bat next to
  echo package.json, electron\, and src\.
  echo.
  pause
  exit /b 1
)

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js is not installed on this computer.
  echo Please install Node.js 22 LTS from https://nodejs.org and run this again.
  pause
  exit /b 1
)

echo [1/3] Installing app dependencies...
call npm install
if %errorlevel% neq 0 (
  echo [ERROR] npm install failed.
  pause
  exit /b 1
)

echo.
echo [2/3] Installing Electron 35 and electron-builder (no C++ compiler required)...
call npm install --no-save electron@35 electron-builder@25
if %errorlevel% neq 0 (
  echo [ERROR] Failed to install Electron packager.
  pause
  exit /b 1
)

echo.
echo [3/3] Packaging standalone Windows .exe files into the release\ folder...
call npm run build:win
if %errorlevel% neq 0 (
  echo [ERROR] Build failed. Check the messages above.
  pause
  exit /b 1
)

echo.
echo ========================================================================
echo   BUILD COMPLETE!
echo   Your ready-to-install .exe files are inside the "release" folder.
echo ========================================================================
explorer release
pause
