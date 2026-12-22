// Rule checks on a timetable the AI has read, after it has also checked every day.
// The AI fixes what it can see. These rules catch what is still impossible, and
// turn only those into questions for the student. Most timetables get none.
//
// Doubt: { day, start, end, note, options: [lecture | null] }   (null = "no class")

import { code } from './timetablePhoto.js';

const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const sameBatch = (a, b) => !a.batch || !b.batch || code(a.batch) === code(b.batch);
const overlaps = (a, b) => a.day === b.day && mins(a.start) < mins(b.end) && mins(b.start) < mins(a.end) && sameBatch(a, b);

/** Most common value, if it appears at least twice. */
function usual(values) {
  const count = new Map();
  for (const v of values) count.set(v, (count.get(v) || 0) + 1);
  let best = null;
  for (const [v, n] of count) if (n >= 2 && (best == null || n > count.get(best))) best = v;
  return best;
}

/**
 * Finds what still looks wrong. Returns { doubts, missing }.
 * missing = subjects on the timetable's own subject list that never appear in the week.
 */
export function findProblems(lectures, facultyKey, subjectKey) {
  const doubts = [];
  const fk = new Set(facultyKey.map((f) => code(f.short)));
  const sk = new Map(subjectKey.map((s) => [code(s.code), s.name]));

  // 1. Two periods at the same time for the same students.
  const clash = new Set();
  for (let i = 0; i < lectures.length; i++) {
    for (let j = i + 1; j < lectures.length; j++) {
      const a = lectures[i];
      const b = lectures[j];
      if (!overlaps(a, b) || clash.has(a) || clash.has(b)) continue;
      clash.add(a);
      clash.add(b);
      const start = hhmm(Math.min(mins(a.start), mins(b.start)));
      const end = hhmm(Math.max(mins(a.end), mins(b.end)));
      doubts.push({ day: a.day, start, end, note: 'Two periods were read at the same time. Which one is right?', options: [a, b] });
    }
  }

  // 2. Faculty initials that are not on the timetable's faculty list (often the subject code read by mistake).
  if (fk.size) {
    for (const l of lectures) {
      if (clash.has(l) || l.kind === 'lab' || !l.facultyCode || fk.has(code(l.facultyCode))) continue;
      const elsewhere = new Map();
      for (const o of lectures) {
        if (o !== l && o.subject === l.subject && o.faculty && fk.has(code(o.facultyCode))) elsewhere.set(o.faculty, o);
      }
      const choices = [...elsewhere.values()].slice(0, 3).map((o) => ({ ...l, faculty: o.faculty, facultyCode: o.facultyCode }));
      choices.push({ ...l, faculty: '', facultyCode: '' });
      doubts.push({ day: l.day, start: l.start, end: l.end, note: `"${l.facultyCode}" is not on the faculty list. Who takes ${l.subject}?`, options: choices });
    }
  }

  // 3. A lab shorter than the timetable's usual lab, with free time right after it.
  const labLen = usual(lectures.filter((l) => l.kind === 'lab').map((l) => mins(l.end) - mins(l.start)));
  if (labLen) {
    for (const l of lectures) {
      if (l.kind !== 'lab' || clash.has(l)) continue;
      const len = mins(l.end) - mins(l.start);
      if (len >= labLen) continue;
      const longer = { ...l, end: hhmm(mins(l.start) + labLen) };
      if (lectures.some((o) => o !== l && overlaps(o, longer))) continue;
      doubts.push({ day: l.day, start: l.start, end: longer.end, note: `Labs here are usually ${labLen / 60} hrs. How long is ${l.subject}?`, options: [longer, l] });
    }
  }

  // Subjects on the timetable's own list that were never found in the week.
  const seen = new Set(lectures.map((l) => code(l.subjectCode)).filter(Boolean));
  const names = new Set(lectures.map((l) => l.subject));
  const missing = [];
  for (const [c, name] of sk) if (!seen.has(c) && !names.has(name)) missing.push(name);

  return { doubts, missing };
}

/** Applies the student's answer: the doubt's time slot gets the chosen period (or nothing). */
export function applyAnswer(lectures, doubt, choice) {
  const slot = { day: doubt.day, start: doubt.start, end: doubt.end, batch: choice ? choice.batch : '' };
  const kept = lectures.filter((l) => !(l.day === slot.day && mins(l.start) < mins(slot.end) && mins(slot.start) < mins(l.end) && (choice ? sameBatch(l, choice) : true)));
  if (choice) kept.push({ ...choice, day: doubt.day });
  return kept.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start) || (a.batch || '').localeCompare(b.batch || ''));
}

/** Only the questions that matter for the chosen batch. */
export function doubtsForBatch(doubts, batch) {
  if (!batch) return doubts;
  const want = code(batch);
  return doubts.filter((d) => d.options.some((o) => !o || !o.batch || code(o.batch) === want));
}
