@echo off
setlocal
pushd "%~dp0"
if errorlevel 1 goto :fail
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>nul
if errorlevel 1 (
  echo PRISM needs Node.js 24 or later. See QUICKSTART.zh-CN.md.
  goto :fail
)
if not exist "node_modules" (
  echo Installing locked build dependencies with npm. No model or DSH login is needed.
  call npm.cmd ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 goto :fail
)
call npm.cmd run package:windows
if errorlevel 1 goto :fail
echo.
echo Windows ZIP and checksums are in artifacts\windows.
echo Double-click TRY-PRISM.cmd to read locally without an account.
popd
pause
exit /b 0
:fail
echo Build stopped. See the first error above. Use a fresh source folder with Node.js and npm on PATH.
popd
pause
exit /b 1
