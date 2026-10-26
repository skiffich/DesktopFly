@echo off
call "%~dp0setup\Run-PowerShell.cmd" "%~dp0setup\Setup.ps1" %*
exit /b %errorlevel%
