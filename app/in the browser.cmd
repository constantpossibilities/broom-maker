@echo off
rem The tool in your own browser instead of its window.
title Broom Maker
cd /d "%~dp0.."
where node >nul 2>nul
if errorlevel 1 (
  echo Broom Maker needs Node.js. Get it from https://nodejs.org and start this again.
  pause
  exit /b
)
node serve.js
pause
