// Turns the timetable reader's answer into lectures for the timetable editor.
// The answer comes from the internet, so it is checked again here, even
// though the server already cleans it.
// Keep the cleaning rules in step with server/timetable-reader/worker.js.

import { hoursBetween } from './dates.js';
import { LIMITS } from './limits.js';
import { subjectKey } from './subjects.js';

const MAX_LECTURES = 150;
const MAX_NAME = LIMITS.nameLength;
// ---- cleaning: same code as in server/timetable-reader/worker.js (a test checks they match) ----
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
const code = (v) => (typeof v === 'string' ? v : '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function cleanName(v) {
  if (typeof v !== 'string') return '';
  return v
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME);
}

/** The timetable's faculty key: short code -> full name. */
export function facultyMap(list) {
  const map = new Map();
  if (!Array.isArray(list)) return map;
  for (const row of list.slice(0, 100)) {
    if (!row || typeof row !== 'object') continue;
    const k = code(row.short);
    const full = cleanName(row.full);
    if (k && full && !map.has(k)) map.set(k, full);
  }
  return map;
}

/** One faculty: full name from the key if it has one. More than one (like "AB/CD") gives "". */
export function resolveFaculty(v, map) {
  const f = cleanName(v);
  if (!f || /[\/,&+]|\band\b/i.test(f)) return '';
  return (map && map.get(code(f))) || f;
}

/** "B1", "Batch A"... "" when the period is for the whole class. */
export function cleanBatch(v) {
  const b = cleanName(v).slice(0, 12);
  return /^(all|none|whole|class|-|na|n\/a)$/i.test(b) ? '' : b;
}

/**
 * Checks an answer and returns
 * { isTimetable, lectures: [{ day, start, end, subject, faculty, kind: 'lecture' | 'lab', batch }] }.
 * A lab never has a faculty (both faculties take it), and its name always says "Lab",
 * so it stays a separate subject from the theory lectures.
 */
export function cleanResult(obj) {
  const out = { isTimetable: false, lectures: [] };
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.lectures)) return out;
  const key = facultyMap(obj.facultyKey);
  const seen = new Set();
  for (const item of obj.lectures.slice(0, MAX_LECTURES * 2)) {
    if (!item || typeof item !== 'object') continue;
    const day = dayNumber(item.day);
    const s = toMinutes(item.start);
    const e = toMinutes(item.end);
    let subject = cleanName(item.subject);
    if (!day || s == null || e == null || !subject || SKIP.test(subject)) continue;
    if (e <= s || e - s > 6 * 60 || s < 6 * 60 || e > 22 * 60) continue;
    const lab = item.kind === 'lab' || LAB_WORD.test(subject);
    if (lab && !LAB_WORD.test(subject)) subject = cleanName(`${subject} Lab`);
    const batch = cleanBatch(item.batch);
    const seenKey = `${day}|${s}|${e}|${code(batch)}`;
    if (seen.has(seenKey)) continue;
    seen.add(seenKey);
    out.lectures.push({
      day, start: hhmm(s), end: hhmm(e), subject,
      faculty: lab ? '' : resolveFaculty(item.faculty, key),
      kind: lab ? 'lab' : 'lecture',
      batch,
    });
    if (out.lectures.length >= MAX_LECTURES) break;
  }
  out.lectures.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start) || a.batch.localeCompare(b.batch));
  out.isTimetable = out.lectures.length > 0;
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
