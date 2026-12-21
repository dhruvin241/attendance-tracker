@echo off
REM Stops the old app server (only the one on port 8081) and starts a fresh one that opens the app on the emulator.
cd /d "%~dp0"
set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "PATH=%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator;%PATH%"
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":8081 .*LISTENING"') do (
  echo Stopping old app server pid %%p
  taskkill /pid %%p /f >nul 2>&1
)
timeout /t 2 >nul
call npx expo start --android --port 8081
pause
