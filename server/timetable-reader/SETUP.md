# Timetable reader: free setup (about 10 minutes)

This small server reads timetable photos with Google's Gemini AI.
Your Gemini key lives only here, never inside the app.
Cost: ₹0. No card needed for either account.

## 1. Get a Gemini key (Google)

1. Open https://aistudio.google.com and sign in with your Google account.
2. Click **Get API key** → **Create API key**.
3. Copy the key and keep it private (don't share it on WhatsApp or GitHub).
4. **Do not turn on billing** for this Google project. Without billing,
   Google can never charge you. If the free limit runs out, photo reading
   just stops until the next day.

## 2. Make the server (Cloudflare)

1. Open https://dash.cloudflare.com and sign up (free plan, no card).
2. Go to **Workers & Pages** → **Create** → **Create Worker**
   (pick the "Hello World" starter).
3. Name it `timetable-reader` and click **Deploy**.
4. Click **Edit code**. Delete everything in the editor, paste the whole of
   `worker.js` from this folder, and click **Deploy**.
5. Go back to the worker → **Settings** → **Variables and Secrets** → **Add**:
   - Type **Secret**, name `GEMINI_API_KEY`, value = your Gemini key.
   - Optional: type **Secret**, name `APP_KEY`, value = any long random text.
     If you set it, put the same text in the app (step 3).
   - Optional: type **Text**, name `GEMINI_MODEL`, if Google renames the model.
6. Copy your worker's address. It looks like
   `https://timetable-reader.YOUR-NAME.workers.dev`

## 3. Put the address in the app

Open `app.json` and fill in:

```json
"extra": {
  "timetableReader": {
    "url": "https://timetable-reader.YOUR-NAME.workers.dev",
    "appKey": "the same long random text as APP_KEY"
  }
}
```

The **Fill from a timetable photo** button appears in the timetable editor
once the address is filled in.

## What protects your free limit

- The Gemini key is a secret on Cloudflare. It's never in the app.
- If you set an `APP_KEY`, the app must send it. It's inside the app, so a
  determined person could find it; it only stops random bots.
- If one Gemini model is busy, the next one is tried automatically.
- Each phone or network can only try 6 photos a minute.
- Photos over about 4.5 MB are refused before reaching Gemini.
- Without billing on Google, the worst case is the free limit running out
  for the day. It can never cost money.

## What is sent

Only the photo. No attendance, names or other data leave the phone.
Google's free tier may use the photo to improve its products. A college
timetable has no personal data, but don't scan anything private.
