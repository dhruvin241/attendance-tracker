@echo off
REM Creates your app's signing key ONCE. Keep the key and its password safe forever:
REM every future update of the app must be signed with the same key.
REM The key is saved OUTSIDE this project, in %USERPROFILE%\attendance-signing, so it never goes to GitHub.
setlocal
set "KEYDIR=%USERPROFILE%\attendance-signing"
set "KS=%KEYDIR%\attendance-release.keystore"

set "KT="
for %%p in ("%ProgramFiles%\Android\Android Studio1\jbr\bin\keytool.exe" "%ProgramFiles%\Android\Android Studio\jbr\bin\keytool.exe") do if exist %%p set "KT=%%~p"
if not defined KT for /f "delims=" %%k in ('where keytool 2^>nul') do if not defined KT set "KT=%%k"
if not defined KT (
  echo Could not find keytool. It comes with Android Studio.
  pause
  exit /b 1
)

if exist "%KS%" (
  echo A signing key already exists at %KS%
  echo Not making a new one, because a new key would stop updates from installing.
  pause
  exit /b 1
)

mkdir "%KEYDIR%" 2>nul
echo.
echo Choose a password for your signing key (at least 6 characters).
echo Write it down somewhere safe. You will type it twice; nothing shows while typing.
echo.
"%KT%" -genkeypair -storetype PKCS12 -keystore "%KS%" -alias attendance -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Dhruvin Jobanputra, O=Attendance Tracker, C=IN"
if errorlevel 1 (
  echo Making the key failed.
  pause
  exit /b 1
)

certutil -f -encode "%KS%" "%KEYDIR%\tmp-base64.txt" >nul
findstr /v /c:"-----" "%KEYDIR%\tmp-base64.txt" > "%KEYDIR%\keystore-base64.txt"
del "%KEYDIR%\tmp-base64.txt"

echo.
echo Done. Your key is in %KEYDIR%
echo Next: open docs\SIGNING.md and add the three GitHub secrets.
explorer "%KEYDIR%"
pause
