@echo off
rem ASAX FINANCE API installer for Windows Command Prompt
rem   curl -fsSL https://finance.asax.co.ke/apicli.cmd -o %TEMP%\asaxapi.cmd && %TEMP%\asaxapi.cmd
setlocal
set "BASE=https://finance.asax.co.ke"
set "T=%TEMP%\asax-api-install.js"
del "%T%" >nul 2>&1
where node >nul 2>&1 || (echo Node.js 18+ is required. Install it from https://nodejs.org and run this again. & exit /b 1)
node -e "process.exit(+process.versions.node.split('.')[0]>=18?0:1)" || (echo Node 18+ is required. & exit /b 1)
curl.exe -fsSL "%BASE%/asax-api.js" -o "%T%" 2>nul || powershell -NoProfile -Command "Invoke-WebRequest -UseBasicParsing %BASE%/asax-api.js -OutFile %T%"
if not exist "%T%" (echo Download failed. Check that %BASE%/asax-api.js is uploaded. & exit /b 1)
node "%T%" install %*
del "%T%" >nul 2>&1
endlocal