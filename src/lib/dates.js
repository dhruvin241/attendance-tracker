// Date helpers. All dates in the app are local calendar dates stored as
// 'YYYY-MM-DD' strings, and times as 'HH:MM'. We never use toISOString()
// for dates, because that converts to UTC and can shift the day in India.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function pad(n) {
  return String(n).padStart(2, '0');
}

/** Is this a real calendar date like '2026-12-21'? (rejects '2026-02-30') */
export function isValidDate(s) {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1) return false;
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
}

export function isValidTime(s) {
  return typeof s === 'string' && TIME_RE.test(s);
}

/** 'YYYY-MM-DD' -> local Date at midnight */
export function toDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** local Date -> 'YYYY-MM-DD' */
export function fromDate(dt) {
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

export function todayStr(now = new Date()) {
  return fromDate(now);
}

export function nowTimeStr(now = new Date()) {
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function addDays(s, n) {
  const dt = toDate(s);
  dt.setDate(dt.getDate() + n);
  return fromDate(dt);
}

/** Whole days from a to b (b - a). Safe across daylight-saving changes. */
export function daysBetween(a, b) {
  const da = toDate(a);
  const db = toDate(b);
  return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) -
    Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / 86400000);
}

/** 1 = Monday ... 7 = Sunday */
export function weekdayOf(s) {
  const js = toDate(s).getDay(); // 0 = Sunday
  return js === 0 ? 7 : js;
}

export function minutesOf(t) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/** Hours a lecture counts for: 60 min = 1, 120 min = 2, rounded to the nearest half hour. */
export function hoursBetween(start, end) {
  const mins = minutesOf(end) - minutesOf(start);
  if (mins <= 0) return 0;
  return Math.max(0.5, Math.round(mins / 30) / 2);
}

export const WEEKDAY_SHORT = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAY_LONG = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 'Mon, 21 Dec' */
export function niceDate(s, withYear = false) {
  const dt = toDate(s);
  const base = `${WEEKDAY_SHORT[weekdayOf(s)]}, ${dt.getDate()} ${MONTH_SHORT[dt.getMonth()]}`;
  return withYear ? `${base} ${dt.getFullYear()}` : base;
}

/** '21 Dec 2026' */
export function shortDate(s) {
  const dt = toDate(s);
  return `${dt.getDate()} ${MONTH_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function firstOfMonth(s) {
  return s.slice(0, 8) + '01';
}

export function lastOfMonth(s) {
  const dt = toDate(firstOfMonth(s));
  dt.setMonth(dt.getMonth() + 1);
  dt.setDate(0);
  return fromDate(dt);
}

export function addMonths(s, n) {
  const dt = toDate(firstOfMonth(s));
  dt.setMonth(dt.getMonth() + n);
  return fromDate(dt);
}

export function minDate(a, b) {
  return a < b ? a : b;
}

export function maxDate(a, b) {
  return a > b ? a : b;
}
