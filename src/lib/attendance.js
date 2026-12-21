// The attendance "brain" of the app. Everything here is plain JavaScript with
// no phone code, so it can be tested on a laptop with `npm test`.
//
// The app never stores percentages. It stores what happened (timetable,
// special days, marks) and calculates the % fresh every time. That way a
// change to the timetable or a holiday can never leave an old number wrong.

import { addDays, daysBetween, maxDate, minDate, minutesOf, todayStr, nowTimeStr, weekdayOf } from './dates.js';

export const AUTO_ABSENT_DAYS = 7;

/** Which timetable version applies on a date. Temporary ones win over permanent ones. */
export function activeVersion(state, date) {
  let temp = null;
  let perm = null;
  for (const v of state.versions) {
    if (v.from > date) continue;
    if (v.kind === 'temporary') {
      if (v.to && v.to >= date && (!temp || v.createdAt > temp.createdAt)) temp = v;
    } else if (!perm || v.from > perm.from || (v.from === perm.from && v.createdAt > perm.createdAt)) {
      perm = v;
    }
  }
  return temp || perm;
}

function slotsFor(state, versionId, weekday) {
  return state.slots
    .filter((s) => s.versionId === versionId && s.weekday === weekday)
    .map((s) => ({ key: 's:' + s.id, start: s.start, end: s.end, subjectId: s.subjectId, hours: s.hours }));
}

/** What kind of day is this, before looking at lectures? */
export function dayInfo(state, date) {
  const special = state.days.find((d) => d.date === date);
  if (special) {
    if (special.type === 'holiday') return { type: 'holiday' };
    if (special.type === 'follow') return { type: 'working', followWeekday: special.followWeekday, weekend: isOffDay(state, date) };
    if (special.type === 'custom') return { type: 'custom', weekend: isOffDay(state, date) };
  }
  // A Saturday is a college day only if the timetable has Saturday lectures.
  if (isOffDay(state, date)) return { type: 'weekend' };
  return { type: 'normal' };
}

/** True for days the college is normally closed: Sundays, and Saturdays with no Saturday lectures. */
export function isOffDay(state, date) {
  const wd = weekdayOf(date);
  if (wd === 7) return true;
  if (wd !== 6) return false;
  const v = activeVersion(state, date);
  return !v || !state.slots.some((x) => x.versionId === v.id && x.weekday === 6);
}

/** The lectures that happen on a date, sorted by start time. */
export function lecturesForDate(state, date) {
  const s = state.settings;
  if (!s.semStart || date < s.semStart || (s.semEnd && date > s.semEnd)) return [];
  const info = dayInfo(state, date);
  let list = [];
  if (info.type === 'holiday' || info.type === 'weekend') {
    list = [];
  } else if (info.type === 'custom') {
    list = state.dayLectures
      .filter((l) => l.date === date)
      .map((l) => ({ key: 'c:' + l.id, start: l.start, end: l.end, subjectId: l.subjectId, hours: l.hours }));
  } else {
    const v = activeVersion(state, date);
    if (v) list = slotsFor(state, v.id, info.type === 'working' ? info.followWeekday : weekdayOf(date));
  }
  return list.sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
}

/** Builds a quick lookup for marks: "date|key" -> mark */
export function markIndex(state) {
  const m = new Map();
  for (const mk of state.marks) m.set(mk.date + '|' + mk.key, mk);
  return m;
}

export function isOver(date, end, today, nowTime) {
  if (date < today) return true;
  if (date > today) return false;
  return minutesOf(end) <= minutesOf(nowTime);
}

/**
 * State of one lecture:
 *  upcoming - has not finished yet (not counted)
 *  present / absent - marked by the student
 *  pending - finished, not marked, less than 7 days old (not counted)
 *  auto - finished, not marked for 7+ days (counted as absent, "Not marked by you")
 */
export function lectureState(lec, mark, date, today, nowTime) {
  if (!isOver(date, lec.end, today, nowTime)) return 'upcoming';
  if (mark && mark.status === 'present') return 'present';
  if (mark && mark.status === 'absent') return 'absent';
  return daysBetween(date, today) >= AUTO_ABSENT_DAYS ? 'auto' : 'pending';
}

/** The subject the hour counts for: the "taught as" subject if set. */
export function effectiveSubject(lec, mark) {
  return (mark && mark.taughtAs) || lec.subjectId;
}

/**
 * Totals for a date range (inclusive), cut to the semester and to today.
 * Returns hours attended / held, overall and per subject, plus pending lectures.
 */
export function computeStats(state, from, to, now = new Date()) {
  const today = todayStr(now);
  const nowTime = nowTimeStr(now);
  const s = state.settings;
  const result = { attended: 0, total: 0, absent: 0, auto: 0, bySubject: {}, pending: [] };
  if (!s.semStart) return result;
  let start = maxDate(from, s.semStart);
  let end = minDate(to, today);
  if (s.semEnd) end = minDate(end, s.semEnd);
  if (start > end) return result;
  const marks = markIndex(state);
  // Guard against a broken range ever looping forever (max ~2 years of days).
  for (let d = start, guard = 0; d <= end && guard < 800; d = addDays(d, 1), guard++) {
    for (const lec of lecturesForDate(state, d)) {
      const mark = marks.get(d + '|' + lec.key);
      const st = lectureState(lec, mark, d, today, nowTime);
      if (st === 'upcoming') continue;
      if (st === 'pending') {
        result.pending.push({ date: d, key: lec.key });
        continue;
      }
      const subj = effectiveSubject(lec, mark);
      const bucket = result.bySubject[subj] || (result.bySubject[subj] = { attended: 0, total: 0 });
      bucket.total += lec.hours;
      result.total += lec.hours;
      if (st === 'present') {
        bucket.attended += lec.hours;
        result.attended += lec.hours;
      } else if (st === 'auto') {
        result.auto += lec.hours;
      } else {
        result.absent += lec.hours;
      }
    }
  }
  return result;
}

export function percent(attended, total) {
  return total > 0 ? (attended / total) * 100 : null;
}

/**
 * The 75% helper, with whole-number maths (no rounding surprises).
 * min = minimum percent, e.g. 75.
 * need: how many more hours in a row to reach min.
 * skip: how many hours you can miss and still be at or above min.
 */
export function helper(attended, total, min) {
  if (total <= 0) return { kind: 'none' };
  if (attended * 100 >= min * total) {
    const skip = Math.floor((100 * attended - min * total) / min);
    return { kind: 'skip', n: Math.max(0, skip) };
  }
  if (min >= 100) return { kind: 'impossible' };
  const need = Math.ceil((min * total - 100 * attended) / (100 - min));
  return { kind: 'need', n: need };
}

export function helperText(h) {
  if (h.kind === 'skip') return h.n === 0 ? "Can't skip any" : `Can skip ${fmtHours(h.n)}`;
  if (h.kind === 'need') return `Attend next ${fmtHours(h.n)}`;
  if (h.kind === 'impossible') return 'Below minimum';
  return 'No lectures yet';
}

export function fmtHours(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/**
 * One day's summary for the calendar:
 * off, holiday, future, today-open, all, some, none, pending.
 */
export function dayStatus(state, date, now = new Date()) {
  const today = todayStr(now);
  const nowTime = nowTimeStr(now);
  const info = dayInfo(state, date);
  const s = state.settings;
  const inSem = s.semStart && date >= s.semStart && (!s.semEnd || date <= s.semEnd);
  if (info.type === 'holiday') return { kind: 'holiday', info };
  const lecs = lecturesForDate(state, date);
  if (!inSem || lecs.length === 0) return { kind: 'off', info };
  if (date > today) return { kind: 'future', info };
  const marks = markIndex(state);
  let present = 0;
  let counted = 0;
  let pending = 0;
  let upcoming = 0;
  for (const lec of lecs) {
    const st = lectureState(lec, marks.get(date + '|' + lec.key), date, today, nowTime);
    if (st === 'upcoming') upcoming++;
    else if (st === 'pending') pending++;
    else {
      counted++;
      if (st === 'present') present++;
    }
  }
  if (pending > 0) return { kind: 'pending', info, pending };
  if (counted === 0) return { kind: 'future', info };
  if (present === counted) return { kind: upcoming ? 'today-open' : 'all', info };
  if (present === 0) return { kind: 'none', info };
  return { kind: 'some', info };
}

/** Dates (oldest first) with unmarked finished lectures that are not yet auto-absent. */
export function pendingDays(state, now = new Date()) {
  const today = todayStr(now);
  const st = computeStats(state, addDays(today, -(AUTO_ABSENT_DAYS - 1)), today, now);
  const byDate = {};
  for (const p of st.pending) byDate[p.date] = (byDate[p.date] || 0) + 1;
  return Object.keys(byDate).sort().map((d) => ({ date: d, count: byDate[d], autoOn: addDays(d, AUTO_ABSENT_DAYS) }));
}
