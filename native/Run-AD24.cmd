@echo off
setlocal
where pwsh.exe >nul 2>&1
if errorlevel 1 (
  echo PowerShell 7 required. Or open AD-Solder.PrjScr in AD and run Solder.pas ^> RunSolder.
  pause
  exit /b 1
)
pwsh.exe -NoLogo -NoProfile -File "%~dp0Start-AD24.ps1" %*
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" if "%~1"=="" pause
exit /b %RESULT%
