// Extra config on top of app.json.
// The address of your timetable-reader server (Cloudflare Worker) can also be
// given when building, so it doesn't have to be written into app.json:
//   TIMETABLE_READER_URL=https://... TIMETABLE_READER_KEY=... npx expo start

module.exports = ({ config }) => {
  const reader = { ...(config.extra?.timetableReader || {}) };
  if (process.env.TIMETABLE_READER_URL) reader.url = process.env.TIMETABLE_READER_URL;
  if (process.env.TIMETABLE_READER_KEY) reader.appKey = process.env.TIMETABLE_READER_KEY;
  config.extra = { ...(config.extra || {}), timetableReader: reader };
  return config;
};
