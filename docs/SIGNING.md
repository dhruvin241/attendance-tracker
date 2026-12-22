# Signing the APK (one-time setup)

Every Android app is signed with a key. It proves that updates come from you.
Android only installs an update over the old app if both are signed with the
**same key**, so you make the key once and keep it forever.

## 1. Make the key (on your laptop)

Double-click `make-signing-key.bat` in the project folder.

- It asks for a password: choose one (6+ characters) and **write it down**.
  Nothing shows on screen while you type it.
- It saves the key in `C:\Users\<you>\attendance-signing\`, outside the
  project, so it never goes to GitHub.
- It also makes `keystore-base64.txt`: the same key written as text, so GitHub
  can store it.

**Back up that folder** (pen drive, private Google Drive). If you lose the key
or its password, you can't publish updates to the same app anymore.

## 2. Give GitHub the key, as secrets

On GitHub, open the repository, then **Settings → Secrets and variables →
Actions → New repository secret**, and add these three:

| Name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | everything inside `keystore-base64.txt` (open it in Notepad, Ctrl+A, Ctrl+C) |
| `ANDROID_KEYSTORE_PASSWORD` | the password you chose |
| `ANDROID_KEY_ALIAS` | `attendance` |

GitHub keeps secrets encrypted. Nobody can read them back, not even you; the
build can only use them.

## 3. Build the APK

**Actions** tab → **Build Android APK** → **Run workflow** → type a version
like `1.0.0` → **Run workflow**.

It takes about 10–15 minutes. When it finishes, the APK is on the
**Releases** page (right side of the repository's main page) as
`Attendance-1.0.0.apk`.

For the next update, run it again with a higher version, like `1.0.1`. It
installs over the old app and keeps everyone's attendance.

## Before the key is set up: test builds

If the three secrets aren't there yet, **Run workflow** still works. It makes
`Attendance-1.0.0-test.apk`, signed with the standard React Native test key, as
a "pre-release". It's fine for trying the app yourself.

The catch: the real release (signed with your key) can't install over a test
build. You'd have to uninstall the test app first, which deletes the attendance
saved in it. So use test builds for testing, and make the key before you give
the app to friends.
