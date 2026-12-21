// Turns the timetable reader's answer into lectures for the timetable editor.
// The answer comes from the internet, so it is checked again here, even
// though the server already cleans it.
// Keep the cleaning rules in step with server/timetable-reader/worker.js.

import { hoursBetween } from './dates.js';
import { LIMITS } from './limits.js';

const MAX_LECTURES = 150;
const DAY_NUM = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const SKIP = /^(break|short break|lunch|lunch break|recess|free|free period|-+|—|nil|na|n\/a)$/i;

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

export function cleanName(v) {
  if (typeof v !== 'string') return '';
  return v
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.nameLength);
}

/** Checks an answer and returns { isTimetable, lectures: [{ day, start, end, subject }] }. */
export function cleanResult(obj) {
  const out = { isTimetable: false, lectures: [] };
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.lectures)) return out;
  const seen = new Set();
  for (const item of obj.lectures.slice(0, MAX_LECTURES * 2)) {
    if (!item || typeof item !== 'object') continue;
    const day = dayNumber(item.day);
    const s = toMinutes(item.start);
    const e = toMinutes(item.end);
    const subject = cleanName(item.subject);
    if (!day || s == null || e == null || !subject || SKIP.test(subject)) continue;
    if (e <= s || e - s > 6 * 60 || s < 6 * 60 || e > 22 * 60) continue;
    const key = `${day}|${s}|${e}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.lectures.push({ day, start: hhmm(s), end: hhmm(e), subject });
    if (out.lectures.length >= MAX_LECTURES) break;
  }
  out.lectures.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  out.isTimetable = out.lectures.length > 0;
  return out;
}

const norm = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Matches lecture subjects to the student's existing subjects by name.
 * Returns { slots: [{ weekday, start, end, hours, subjectId | newIndex }], newNames }.
 */
export function planDraft(lectures, subjects) {
  const known = new Map(subjects.map((s) => [norm(s.name), s.id]));
  const newIndex = new Map();
  const newNames = [];
  const slots = [];
  for (const l of lectures) {
    const k = norm(l.subject) || l.subject;
    const slot = { weekday: l.day, start: l.start, end: l.end, hours: hoursBetween(l.start, l.end) };
    if (known.has(k)) slot.subjectId = known.get(k);
    else {
      if (!newIndex.has(k)) {
        if (subjects.length + newNames.length >= LIMITS.subjects) continue;
        newIndex.set(k, newNames.length);
        newNames.push(l.subject);
      }
      slot.newIndex = newIndex.get(k);
    }
    slots.push(slot);
  }
  return { slots, newNames };
}
