@echo off
rem Double-click to install (first run) and start Riwaq on Windows. Keep this window open.
setlocal
title Riwaq
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Riwaq needs Node.js 22.13 or newer, which was not found on this computer.
  echo Install the Node.js 22 LTS from https://nodejs.org, then double-click this file again.
  start "" https://nodejs.org/en/download
  echo.
  pause
  exit /b 1
)
node scripts\start.mjs
if errorlevel 1 (
  echo.
  pause
)
