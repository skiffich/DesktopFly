@echo off
setlocal
set "flyPolicy="
for /f "delims=" %%P in ('powershell.exe -NoProfile -Command "Get-ExecutionPolicy"') do set "flyPolicy=%%P"
set "flyPolicyArgument="
if /i "%flyPolicy%"=="Bypass" goto run
if /i "%flyPolicy%"=="Unrestricted" goto run
echo Windows restricts unsigned PowerShell scripts.
echo Allow this checkout's setup and launch scripts for this process only?
echo Machine policy and saved settings will not be changed.
choice /C YN /N /M "Allow [Y/N]? "
if errorlevel 2 exit /b 1
set "flyPolicyArgument=-ExecutionPolicy Bypass"
:run
powershell.exe -NoProfile %flyPolicyArgument% -File "%~1" %2 %3
set "flyExitCode=%errorlevel%"
if not "%flyExitCode%"=="0" pause
exit /b %flyExitCode%
