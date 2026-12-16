@echo off
title Saved posts - Reddit import
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0import-reddit.ps1"
pause
