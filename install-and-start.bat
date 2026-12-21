@echo off
REM Installs new libraries (after an update) and starts the app on the emulator.
cd /d "%~dp0"
set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "PATH=%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator;%PATH%"
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":8081 .*LISTENING"') do taskkill /pid %%p /f >nul 2>&1
echo Installing libraries...
call npm install
if errorlevel 1 (
  echo npm install failed.
  pause
  exit /b 1
)
call npx expo start --android --port 8081 --clear
pause
