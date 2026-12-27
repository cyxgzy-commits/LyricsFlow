@echo off
cd /d "%~dp0"
set "LYRIC_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%LYRIC_NODE%" set "LYRIC_NODE=node"
if not exist "node_modules\kuromoji" (
  call npm ci --ignore-scripts
  if errorlevel 1 goto fail
)
echo LyricFlow - http://localhost:3000
"%LYRIC_NODE%" server.js
if not errorlevel 1 exit /b
:fail
pause
