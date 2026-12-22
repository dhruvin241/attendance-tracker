// Turns the timetable reader's answer into lectures for the timetable editor.
// The answer comes from the internet, so it is checked again here, even
// though the server already cleans it.
// Keep the cleaning rules in step with server/timetable-reader/worker.js.

import { hoursBetween } from './dates.js';
import { LIMITS } from './limits.js';
import { subjectKey } from './subjects.js';

const MAX_LECTURES = 150;
const MAX_NAME = LIMITS.nameLength;
// ---- cleaning: same code in src/lib/timetablePhoto.js and worker.js (a test checks they match) ----
const DAY_NUM = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const SKIP = /^(break|short break|lunch|lunch break|recess|free|free period|library|-+|—|nil|na|n\/a)$/i;
const LAB_WORD = /\b(lab|labs|laboratory|practical|practicals|prac)\b/i;

export function dayNumber(v) {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 6) return v;
  if (typeof v !== 'string') return null;
  return DAY_NUM[v.trim().slice(0, 3).toLowerCase()] || null;
}

/** "9:30", "09.30", "1:30" -> minutes since midnight (college hours 07:00-19:00). */
export function toMinutes(v) {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/i);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (min > 59 || h > 23) return null;
  const ap = m[3] && m[3].toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  if (!ap && h >= 1 && h < 7) h += 12;
  return h * 60 + min;
}

const hhmm = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
export const code = (v) => (typeof v === 'string' ? v : '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function cleanName(v) {
  if (typeof v !== 'string') return '';
  return v
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
}

/** Faculty list printed on the timetable: [{ short, full }]. */
export function cleanFacultyKey(list) {
  const out = [];
  const seen = new Set();
  if (!Array.isArray(list)) return out;
  for (const row of list.slice(0, 100)) {
    if (!row || typeof row !== 'object') continue;
    const short = cleanName(row.short).slice(0, 12);
    const full = cleanName(row.full);
    if (!code(short) || !full || seen.has(code(short))) continue;
    seen.add(code(short));
    out.push({ short, full });
  }
  return out;
}

/** Subject list printed on the timetable: [{ code, name }]. */
export function cleanSubjectKey(list) {
  const out = [];
  const seen = new Set();
  if (!Array.isArray(list)) return out;
  for (const row of list.slice(0, 100)) {
    if (!row || typeof row !== 'object') continue;
    const c = cleanName(row.code).slice(0, 20);
    const name = cleanName(row.name);
    if (!code(c) || !name || seen.has(code(c))) continue;
    seen.add(code(c));
    out.push({ code: c, name });
  }
  return out;
}

export function keyMaps(facultyKey, subjectKey) {
  return {
    faculty: new Map(facultyKey.map((f) => [code(f.short), f.full])),
    subject: new Map(subjectKey.map((s) => [code(s.code), s.name])),
  };
}

/** "RS/KP", "RS, KP", "RS & KP" -> ["RS", "KP"]. */
export function splitCodes(v) {
  const t = cleanName(v);
  if (!t) return [];
  return t.split(/\s*(?:[\/,&+]|\band\b)\s*/i).map((x) => x.trim()).filter(Boolean).slice(0, 6);
}

/** "B1", "Batch A"... "" when the period is for the whole class. */
export function cleanBatch(v) {
  const b = cleanName(v).slice(0, 12);
  return /^(all|none|whole|class|-|na|n\/a)$/i.test(b) ? '' : b;
}

/**
 * One period. Keeps the codes as written (subjectCode, facultyCode) next to the
 * full names, so the app can check them against the timetable's own lists.
 * A lab never has a faculty (both faculties take it) and its name always says "Lab",
 * so it stays a separate subject from the theory lectures.
 */
export function cleanLecture(item, maps, forceDay) {
  if (!item || typeof item !== 'object') return null;
  const day = forceDay || dayNumber(item.day);
  const s = toMinutes(item.start);
  const e = toMinutes(item.end);
  const subjectCode = cleanName(item.subjectCode).slice(0, 20);
  let subject = cleanName(item.subject);
  const named = maps.subject.get(code(subject)) || maps.subject.get(code(subjectCode));
  if (named && (!subject || maps.subject.has(code(subject)))) subject = named;
  if (!day || s == null || e == null || !subject || SKIP.test(subject)) return null;
  if (e <= s || e - s > 6 * 60 || s < 6 * 60 || e > 22 * 60) return null;
  const lab = item.kind === 'lab' || LAB_WORD.test(subject) || LAB_WORD.test(subjectCode);
  if (lab && !LAB_WORD.test(subject)) subject = cleanName(`${subject} Lab`);
  const given = cleanName(item.facultyCode);
  const codes = splitCodes(given || item.faculty);
  const one = codes.length === 1 ? codes[0].slice(0, 12) : '';
  const fromKey = one ? maps.faculty.get(code(one)) : '';
  const faculty = lab || !one ? '' : fromKey || (given ? cleanName(item.faculty) || one : one);
  return {
    day, start: hhmm(s), end: hhmm(e), subject, subjectCode,
    faculty, facultyCode: lab ? '' : one,
    kind: lab ? 'lab' : 'lecture',
    batch: cleanBatch(item.batch),
  };
}

function sortLectures(list) {
  return list.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start) || a.batch.localeCompare(b.batch));
}

/** Checks a whole-timetable answer. */
export function cleanResult(obj) {
  const out = { isTimetable: false, facultyKey: [], subjectKey: [], lectures: [] };
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.lectures)) return out;
  out.facultyKey = cleanFacultyKey(obj.facultyKey);
  out.subjectKey = cleanSubjectKey(obj.subjectKey);
  const maps = keyMaps(out.facultyKey, out.subjectKey);
  const seen = new Set();
  for (const item of obj.lectures.slice(0, MAX_LECTURES * 2)) {
    const l = cleanLecture(item, maps);
    if (!l) continue;
    const k = `${l.day}|${l.start}|${l.end}|${code(l.batch)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.lectures.push(l);
    if (out.lectures.length >= MAX_LECTURES) break;
  }
  sortLectures(out.lectures);
  out.isTimetable = out.lectures.length > 0;
  return out;
}

/** Checks one day's answer: { lectures, doubts: [{ start, end, note, options: [lecture | null] }] }. */
export function cleanDayCheck(obj, day, facultyKey, subjectKey) {
  const out = { lectures: [], doubts: [] };
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.lectures)) return out;
  const maps = keyMaps(cleanFacultyKey(facultyKey), cleanSubjectKey(subjectKey));
  const seen = new Set();
  for (const item of obj.lectures.slice(0, 40)) {
    const l = cleanLecture(item, maps, day);
    if (!l) continue;
    const k = `${l.start}|${l.end}|${code(l.batch)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.lectures.push(l);
  }
  sortLectures(out.lectures);
  for (const d of (Array.isArray(obj.doubts) ? obj.doubts : []).slice(0, 3)) {
    if (!d || typeof d !== 'object' || !Array.isArray(d.options)) continue;
    const s = toMinutes(d.start);
    const e = toMinutes(d.end);
    if (s == null || e == null || e <= s) continue;
    const options = [];
    const keys = new Set();
    for (const o of d.options.slice(0, 4)) {
      const free = !o || o === 'free' || (typeof o === 'object' && o.free === true);
      const l = free ? null : cleanLecture({ start: hhmm(s), end: hhmm(e), ...o }, maps, day);
      const k = l ? `${l.subject}|${l.faculty}|${l.start}|${l.end}` : 'free';
      if ((!free && !l) || keys.has(k)) continue;
      keys.add(k);
      options.push(l);
    }
    if (options.length < 2) continue;
    out.doubts.push({ day, start: hhmm(s), end: hhmm(e), note: cleanName(d.note).slice(0, 120), options });
  }
  return out;
}
// ---- end of shared cleaning ----

/** Batch names found in the timetable, like ["B1", "B2"]. Empty when nothing is batch-wise. */
export function batchesIn(lectures) {
  const seen = new Map();
  for (const l of lectures) if (l.batch && !seen.has(code(l.batch))) seen.set(code(l.batch), l.batch);
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** Keeps whole-class periods plus the chosen batch's periods. batch = null keeps everything. */
export function forBatch(lectures, batch) {
  if (!batch) return lectures;
  const want = code(batch);
  return lectures.filter((l) => !l.batch || code(l.batch) === want);
}

/**
 * Matches lectures to the student's existing subjects by name and faculty.
 * Returns { slots: [{ weekday, start, end, hours, subjectId | newIndex }], newSubjects: [{ name, faculty }] }.
 */
export function planDraft(lectures, subjects) {
  const known = new Map(subjects.map((s) => [subjectKey(s.name, s.faculty), s.id]));
  const newIndex = new Map();
  const newSubjects = [];
  const slots = [];
  for (const l of lectures) {
    const k = subjectKey(l.subject, l.faculty || '');
    const slot = { weekday: l.day, start: l.start, end: l.end, hours: hoursBetween(l.start, l.end) };
    if (known.has(k)) slot.subjectId = known.get(k);
    else {
      if (!newIndex.has(k)) {
        if (subjects.length + newSubjects.length >= LIMITS.subjects) continue;
        newIndex.set(k, newSubjects.length);
        newSubjects.push({ name: l.subject, faculty: l.faculty || '' });
      }
      slot.newIndex = newIndex.get(k);
    }
    slots.push(slot);
  }
  return { slots, newSubjects };
}
