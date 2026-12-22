# Attendance Tracker

## [⬇️ Download the app (Android APK)](https://github.com/dhruvin241/attendance-tracker/releases/latest/download/Attendance.apk)

Tap the link above on your Android phone, open the downloaded file and tap **Install**.
If Android asks, allow installing from your browser or Files app. This link always gives the newest version.

An attendance app for college students. You add your timetable once, tick off
each lecture as Attended or Not attended, and it tells you your percentage for
every subject, and how many hours you can skip or still need to attend to stay
above 75%.

This is the "small version": one student, on one phone. No login and no account.
Your attendance is saved only on your phone.

Built with Expo (React Native), SDK 58. Android first.

![Home, Today, Calendar and Reports screens](docs/banner.png)

## What it does

- Subject-wise and overall attendance %, counted in hours (a 1-hour lecture is 1,
  a 2-hour lab is 2)
- "Attend the next X hrs" / "You can skip X hrs" for your minimum % (default 75)
- Mark a whole day present in one tap
- "Taught as…" for when another teacher takes the slot for their subject
- Holidays and working Saturdays ("this Saturday follows Monday's timetable"),
  straight from the calendar
- Timetable changes mid-sem: permanent from a date, or temporary between two dates
- Lectures you never mark count as absent after 7 days
- Reports for this month, last month, the whole sem or any date range
- A daily reminder to mark your lectures
- **Fill the timetable from a photo**: take a picture of the printed timetable
  and AI reads it. You check every day before saving.

## Timetable from a photo

Instead of typing 28 lectures one by one, take a photo of the printed timetable.
This sample photo:

<img src="docs/sample-timetable.jpg" alt="Sample printed timetable" width="600">

became this timetable in one step. Breaks and lunch were skipped, labs came in
as 2 hours, and "1:15" was read as 13:15:

![Choosing a photo, the result, and the filled timetable](docs/photo-feature.png)

The screenshots use sample data.

## Run it on your phone

1. Install Node.js 18 or newer on your laptop, and **Expo Go** on your Android phone.
2. In this folder:
   ```
   npm install
   npx expo start
   ```
3. Keep the phone and laptop on the same Wi-Fi and scan the QR code with Expo Go.

On Windows you can also double-click `start-app.bat` (or `install-and-start.bat`
after pulling new changes). `run-on-emulator.bat` opens it on an Android Studio
emulator.

Checks: `npm test` runs the logic tests, `npx expo lint` checks the code.

## Timetable photo reader

Reading a photo needs AI, so this is the one part that goes online. The photo is
sent to a small free server (a Cloudflare Worker in `server/timetable-reader/`),
which asks Google Gemini to read it and sends back only the lectures. The Gemini
key stays on that server and is never inside the app. Nothing else (attendance,
names) ever leaves the phone.

Setup steps are in [`server/timetable-reader/SETUP.md`](server/timetable-reader/SETUP.md).
The app finds the server through `extra.timetableReader.url` in `app.json`. If
that is empty, the photo button simply doesn't show.

## Download the app

Get the latest `Attendance-x.y.z.apk` from the **Releases** page and open it on
your Android phone. Android will ask you to allow installing from Chrome, Files
or WhatsApp. That's normal for apps that aren't from the Play Store.

## Building the APK

The APK is built on GitHub's servers with the normal Android build (Gradle),
signed with my own key, and attached to a Release automatically:
**Actions → Build Android APK → Run workflow**. The one-time key setup is in
[`docs/SIGNING.md`](docs/SIGNING.md).

## Where things are

| File | What it does |
|---|---|
| `src/lib/attendance.js` | The main logic: which lectures happen on a day, %, skip / attend numbers, auto-absent |
| `src/lib/dates.js` | Date and time helpers |
| `src/lib/timetablePhoto.js` | Checks the photo reader's answer and turns it into timetable lectures |
| `src/lib/photoReader.js` | Picks or takes the photo, shrinks it and sends it to the server |
| `src/lib/device.js` | Daily reminder notifications |
| `src/db/db.js` | The SQLite database on the phone |
| `src/store.js` | Holds the data in memory and saves every change |
| `src/components/DayView.js` | One day: marking, Taught as, holidays, working Saturdays |
| `src/app/` | The screens. `(tabs)` are the five bottom tabs |
| `server/timetable-reader/worker.js` | The photo-reading server |
| `test/` | Tests for the attendance logic and the photo answer checks |

## Security

- Attendance is stored only in the app's private storage. Android cloud backup is off.
- Database queries use bound parameters, never text joined into SQL.
- The photo reader's answer is treated as untrusted twice, once on the server
  and once in the app: unknown fields are dropped, and every day, time and name
  is checked.
- The server limits photo size and how many photos one phone can send per minute.
  The Gemini key is on the free tier with billing off, so it can't cost money.
- Permissions: camera (only for the timetable photo), internet (only for the photo
  reader) and notifications. Location, contacts, microphone, storage and overlay
  are blocked.

## Not done yet

- iPhone version (planned as an offline web app)
- Starting a new sem while keeping the old one to look back at
- Copying one day's timetable to another day
- The class version, where a CR sets up the timetable for everyone
