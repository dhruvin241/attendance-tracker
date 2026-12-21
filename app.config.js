// Extra config on top of app.json.
// The address of your timetable-reader server (Cloudflare Worker) can also be
// given when building, so it doesn't have to be written into app.json:
//   TIMETABLE_READER_URL=https://... TIMETABLE_READER_KEY=... npx expo start

module.exports = ({ config }) => {
  const reader = { ...(config.extra?.timetableReader || {}) };
  if (process.env.TIMETABLE_READER_URL) reader.url = process.env.TIMETABLE_READER_URL;
  if (process.env.TIMETABLE_READER_KEY) reader.appKey = process.env.TIMETABLE_READER_KEY;
  config.extra = { ...(config.extra || {}), timetableReader: reader };

  // Set by the GitHub build: the version name comes from the release tag (v1.2.0 -> 1.2.0)
  // and the version code goes up with every build, so a new APK installs over the old one.
  if (/^\d+\.\d+\.\d+$/.test(process.env.APP_VERSION || '')) config.version = process.env.APP_VERSION;
  const code = Number(process.env.VERSION_CODE);
  if (Number.isInteger(code) && code > 0) config.android = { ...config.android, versionCode: code };
  return config;
};
