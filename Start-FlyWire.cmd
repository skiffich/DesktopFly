@echo off
call "%~dp0setup\Run-PowerShell.cmd" "%~dp0Start-FlyWire.ps1" %*
exit /b %errorlevel%
