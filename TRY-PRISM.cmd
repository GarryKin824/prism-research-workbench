@echo off
setlocal
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>nul
if errorlevel 1 (
  echo PRISM needs Node.js 24 or later on PATH. See QUICKSTART.zh-CN.md.
  pause
  exit /b 1
)
if exist "%~dp0reader\client.js" (
  node.exe "%~dp0scripts\read-locally.mjs" --packaged %*
) else (
  node.exe "%~dp0scripts\read-locally.mjs" %*
)
if errorlevel 1 (pause & exit /b 1)
endlocal
