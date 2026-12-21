@echo off
REM Starts the Attendance app on your Android Studio emulator.
REM 1) installs libraries (first time only)  2) starts the emulator  3) opens the app in Expo Go
cd /d "%~dp0"
set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
set "PATH=%ANDROID_HOME%\platform-tools;%ANDROID_HOME%\emulator;%PATH%"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from nodejs.org, then run this again.
  pause
  exit /b 1
)
if not exist "%ANDROID_HOME%\emulator\emulator.exe" (
  echo Android emulator not found at %ANDROID_HOME%. Open Android Studio ^> SDK Manager and install "Android Emulator".
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing libraries, this takes a few minutes the first time...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

set "AVD="
for /f "delims=" %%a in ('emulator -list-avds ^| findstr /v /i "Resizable"') do if not defined AVD set "AVD=%%a"
if not defined AVD for /f "delims=" %%a in ('emulator -list-avds') do if not defined AVD set "AVD=%%a"
if not defined AVD (
  echo No virtual phone found. Open Android Studio ^> Device Manager ^> Create device, then run this again.
  pause
  exit /b 1
)

adb devices | find "emulator-" >nul
if errorlevel 1 (
  echo Starting emulator %AVD% ...
  start "" emulator -avd "%AVD%" -no-snapshot-load -gpu swiftshader_indirect
)
adb wait-for-device
:boot
adb shell getprop sys.boot_completed 2>nul | find "1" >nul
if errorlevel 1 (
  timeout /t 3 >nul
  goto boot
)
echo Emulator ready. Opening the app...
call npx expo start --android
pause
