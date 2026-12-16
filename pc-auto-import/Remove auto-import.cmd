@echo off
title Saved posts - remove auto-import
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0remove.ps1"
pause
