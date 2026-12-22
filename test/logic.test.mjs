import { test } from 'node:test';
import assert from 'node:assert/strict';
import NodeFs from 'node:fs';
import * as D from '../src/lib/dates.js';
import * as A from '../src/lib/attendance.js';

// ---------- helpers to build a sample state ----------
function baseState() {
  return {
    settings: { semStart: '2026-12-01', semEnd: null, minPercent: 75, reminderTime: '18:00', remindersOn: false, setupDone: true },
    subjects: [
      { id: 'java', name: 'Advanced Java' },
      { id: 'cloud', name: 'Cloud Computing' },
      { id: 'unix', name: 'UNIX & Shell' },
      { id: 'asp', name: 'ASP.NET' },
    ],
    versions: [{ id: 'v1', kind: 'permanent', from: '2026-12-01', to: null, createdAt: 1 }],
    slots: [
      // Monday
      { id: 'm1', versionId: 'v1', weekday: 1, start: '10:00', end: '11:00', subjectId: 'java', hours: 1 },
      { id: 'm2', versionId: 'v1', weekday: 1, start: '11:00', end: '12:00', subjectId: 'cloud', hours: 1 },
      { id: 'm3', versionId: 'v1', weekday: 1, start: '12:30', end: '14:30', subjectId: 'asp', hours: 2 },
      // Tuesday
      { id: 't1', versionId: 'v1', weekday: 2, start: '10:00', end: '11:00', subjectId: 'unix', hours: 1 },
    ],
    days: [],
    dayLectures: [],
    marks: [],
  };
}
// 2026-12-21 is a Monday. "now" is late evening so all Monday lectures are over.
const MON = '2026-12-21';
const NOW = new Date(2026, 11, 21, 20, 0);

// ---------- dates ----------
test('valid and invalid dates', () => {
  assert.equal(D.isValidDate('2026-12-21'), true);
  assert.equal(D.isValidDate('2026-02-30'), false);
  assert.equal(D.isValidDate('2026-2-3'), false);
  assert.equal(D.isValidDate('1999-01-01'), false);
  assert.equal(D.isValidDate(null), false);
  assert.equal(D.isValidDate('2026-12-21T00:00'), false);
});

test('weekday, day maths and month ends', () => {
  assert.equal(D.weekdayOf('2026-12-21'), 1); // Monday
  assert.equal(D.weekdayOf('2026-12-26'), 6); // Saturday
  assert.equal(D.weekdayOf('2026-12-27'), 7); // Sunday
  assert.equal(D.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(D.daysBetween('2026-12-21', '2026-12-28'), 7);
  assert.equal(D.lastOfMonth('2028-02-10'), '2028-02-29');
  assert.equal(D.addMonths('2026-12-15', 1), '2027-01-01');
});

test('lecture hours from times', () => {
  assert.equal(D.hoursBetween('10:00', '11:00'), 1);
  assert.equal(D.hoursBetween('12:30', '14:30'), 2);
  assert.equal(D.hoursBetween('10:00', '10:45'), 1);
  assert.equal(D.hoursBetween('10:00', '10:20'), 0.5);
  assert.equal(D.hoursBetween('11:00', '10:00'), 0);
  assert.equal(D.isValidTime('24:00'), false);
  assert.equal(D.isValidTime('09:05'), true);
});

// ---------- 75% helper ----------
test('helper matches the formulas from the plan', () => {
  assert.deepEqual(A.helper(30, 42, 75), { kind: 'need', n: 6 }); // 3t - 4a
  assert.deepEqual(A.helper(40, 48, 75), { kind: 'skip', n: 5 });
  assert.deepEqual(A.helper(36, 48, 75), { kind: 'skip', n: 0 }); // exactly 75%
  assert.deepEqual(A.helper(0, 0, 75), { kind: 'none' });
  assert.deepEqual(A.helper(0, 4, 75), { kind: 'need', n: 12 });
  // check: after attending "need" more, we reach the minimum, and one fewer does not
  for (const [a, t, p] of [[20, 28, 75], [7, 10, 80], [3, 9, 70]]) {
    const h = A.helper(a, t, p);
    assert.equal(h.kind, 'need');
    assert.ok((a + h.n) * 100 >= p * (t + h.n));
    assert.ok((a + h.n - 1) * 100 < p * (t + h.n - 1));
  }
  // check: after skipping "skip", still at/above; one more drops below
  for (const [a, t, p] of [[25, 32, 75], [40, 48, 75], [9, 10, 60]]) {
    const h = A.helper(a, t, p);
    assert.equal(h.kind, 'skip');
    assert.ok(a * 100 >= p * (t + h.n));
    assert.ok(a * 100 < p * (t + h.n + 1));
  }
  assert.equal(A.helperText({ kind: 'skip', n: 0 }), "Can't skip any");
  assert.equal(A.helperText({ kind: 'need', n: 2.5 }), 'Attend next 2.5');
});

// ---------- which lectures happen ----------
test('normal weekday, weekend, before sem start', () => {
  const s = baseState();
  assert.equal(A.lecturesForDate(s, MON).length, 3);
  assert.deepEqual(A.lecturesForDate(s, '2026-12-22').map((l) => l.subjectId), ['unix']);
  assert.equal(A.lecturesForDate(s, '2026-12-26').length, 0); // Saturday off
  assert.equal(A.lecturesForDate(s, '2026-12-27').length, 0); // Sunday off
  assert.equal(A.lecturesForDate(s, '2026-11-30').length, 0); // before sem
});

test('sem end date cuts lectures', () => {
  const s = baseState();
  s.settings.semEnd = '2026-12-20';
  assert.equal(A.lecturesForDate(s, MON).length, 0);
});

test('holiday removes a weekday; working Saturday follows a weekday', () => {
  const s = baseState();
  s.days.push({ date: MON, type: 'holiday', followWeekday: null });
  assert.equal(A.lecturesForDate(s, MON).length, 0);
  s.days.push({ date: '2026-12-26', type: 'follow', followWeekday: 1 });
  const sat = A.lecturesForDate(s, '2026-12-26');
  assert.deepEqual(sat.map((l) => l.subjectId), ['java', 'cloud', 'asp']);
  assert.equal(A.dayInfo(s, '2026-12-26').type, 'working');
});

test('custom day uses its own lectures, sorted by time', () => {
  const s = baseState();
  s.days.push({ date: '2026-12-26', type: 'custom', followWeekday: null });
  s.dayLectures.push({ id: 'x2', date: '2026-12-26', start: '12:00', end: '13:00', subjectId: 'unix', hours: 1 });
  s.dayLectures.push({ id: 'x1', date: '2026-12-26', start: '09:00', end: '10:00', subjectId: 'java', hours: 1 });
  assert.deepEqual(A.lecturesForDate(s, '2026-12-26').map((l) => l.key), ['c:x1', 'c:x2']);
});

test('timetable versions: new permanent version applies from its date, old days unchanged', () => {
  const s = baseState();
  s.versions.push({ id: 'v2', kind: 'permanent', from: '2026-12-21', to: null, createdAt: 2 });
  s.slots.push({ id: 'n1', versionId: 'v2', weekday: 1, start: '09:00', end: '10:00', subjectId: 'unix', hours: 1 });
  assert.deepEqual(A.lecturesForDate(s, '2026-12-14').map((l) => l.subjectId), ['java', 'cloud', 'asp']);
  assert.deepEqual(A.lecturesForDate(s, MON).map((l) => l.subjectId), ['unix']);
});

test('temporary version wins only inside its dates', () => {
  const s = baseState();
  s.versions.push({ id: 'tmp', kind: 'temporary', from: '2026-12-21', to: '2026-12-22', createdAt: 5 });
  s.slots.push({ id: 'e1', versionId: 'tmp', weekday: 1, start: '10:00', end: '13:00', subjectId: 'asp', hours: 3 });
  assert.deepEqual(A.lecturesForDate(s, MON).map((l) => l.subjectId), ['asp']);
  assert.equal(A.lecturesForDate(s, '2026-12-22').length, 0); // temp has no Tuesday lectures
  assert.equal(A.lecturesForDate(s, '2026-12-28').length, 3); // back to normal
});

// ---------- states and stats ----------
test('upcoming lectures are not counted, finished unmarked are pending', () => {
  const s = baseState();
  const noon = new Date(2026, 11, 21, 12, 15);
  const st = A.computeStats(s, MON, MON, noon);
  // 10-11 java and 11-12 cloud are over and unmarked; 12:30 lab is upcoming
  assert.equal(st.total, 0);
  assert.equal(st.pending.length, 2);
});

test('present / absent counting in hours', () => {
  const s = baseState();
  s.marks.push({ date: MON, key: 's:m1', status: 'present', taughtAs: null });
  s.marks.push({ date: MON, key: 's:m2', status: 'absent', taughtAs: null });
  s.marks.push({ date: MON, key: 's:m3', status: 'present', taughtAs: null });
  const st = A.computeStats(s, MON, MON, NOW);
  assert.equal(st.attended, 3);
  assert.equal(st.total, 4);
  assert.equal(st.absent, 1);
  assert.deepEqual(st.bySubject.asp, { attended: 2, total: 2 });
  assert.deepEqual(st.bySubject.cloud, { attended: 0, total: 1 });
});

test('taught-as moves the hour to the taught subject, and undo moves it back', () => {
  const s = baseState();
  s.marks.push({ date: MON, key: 's:m2', status: 'present', taughtAs: 'unix' });
  let st = A.computeStats(s, MON, MON, NOW);
  assert.deepEqual(st.bySubject.unix, { attended: 1, total: 1 });
  assert.equal(st.bySubject.cloud, undefined);
  s.marks[0].taughtAs = null;
  st = A.computeStats(s, MON, MON, NOW);
  assert.deepEqual(st.bySubject.cloud, { attended: 1, total: 1 });
  assert.equal(st.bySubject.unix, undefined);
});

test('auto-absent after 7 days, and marking later fixes it', () => {
  const s = baseState();
  const later = new Date(2026, 11, 28, 9, 0); // 7 days after MON
  let st = A.computeStats(s, MON, MON, later);
  assert.equal(st.auto, 4);
  assert.equal(st.total, 4);
  assert.equal(st.attended, 0);
  s.marks.push({ date: MON, key: 's:m1', status: 'present', taughtAs: null });
  st = A.computeStats(s, MON, MON, later);
  assert.equal(st.attended, 1);
  assert.equal(st.auto, 3);
  // 6 days later it is still pending, not absent
  const sixDays = new Date(2026, 11, 27, 9, 0);
  st = A.computeStats(baseState(), MON, MON, sixDays);
  assert.equal(st.total, 0);
  assert.equal(st.pending.length, 3);
});

test('holiday is not counted at all', () => {
  const s = baseState();
  s.days.push({ date: MON, type: 'holiday', followWeekday: null });
  const st = A.computeStats(s, MON, MON, new Date(2027, 0, 30));
  assert.equal(st.total, 0);
});

test('range never goes into the future or before sem start', () => {
  const s = baseState();
  const st = A.computeStats(s, '2020-01-01', '2030-01-01', NOW);
  // only Mondays/Tuesdays from 1 Dec up to 21 Dec are counted or pending
  assert.ok(st.total + st.pending.length > 0);
  const st2 = A.computeStats(s, '2027-01-01', '2027-01-31', NOW);
  assert.equal(st2.total, 0);
});

test('removing a working Saturday removes its lectures', () => {
  const s = baseState();
  s.days.push({ date: '2026-12-26', type: 'follow', followWeekday: 1 });
  assert.equal(A.lecturesForDate(s, '2026-12-26').length, 3);
  s.days = [];
  assert.equal(A.lecturesForDate(s, '2026-12-26').length, 0);
});

test('day status for the calendar', () => {
  const s = baseState();
  assert.equal(A.dayStatus(s, '2026-12-26', NOW).kind, 'off');
  assert.equal(A.dayStatus(s, '2026-12-28', NOW).kind, 'future');
  assert.equal(A.dayStatus(s, MON, NOW).kind, 'pending');
  for (const k of ['s:m1', 's:m2', 's:m3']) s.marks.push({ date: MON, key: k, status: 'present', taughtAs: null });
  assert.equal(A.dayStatus(s, MON, NOW).kind, 'all');
  s.marks[1].status = 'absent';
  assert.equal(A.dayStatus(s, MON, NOW).kind, 'some');
  s.days.push({ date: '2026-12-22', type: 'holiday', followWeekday: null });
  assert.equal(A.dayStatus(s, '2026-12-22', NOW).kind, 'holiday');
});

test('pending days list', () => {
  const s = baseState();
  const p = A.pendingDays(s, NOW);
  assert.deepEqual(p.map((x) => x.date), ['2026-12-15', '2026-12-21']);
  assert.equal(p[1].autoOn, '2026-12-28');
});


// ---------- timetable photo ----------
import * as P from '../src/lib/timetablePhoto.js';

test('photo answer is cleaned again in the app', () => {
  const r = P.cleanResult({ lectures: [
    { day: 1, start: '09:00', end: '10:00', subject: 'Java' },
    { day: 'Tuesday', start: '1:30', end: '3:30', subject: 'DBMS  Lab' },
    { day: 7, start: '09:00', end: '10:00', subject: 'Sunday?' },
    { day: 'Wed', start: '10:00', end: '10:00', subject: 'Zero length' },
    { day: 'Wed', start: '03:00', end: '04:00', subject: 'Night' },
    { day: 'Thu', start: '10:00', end: '11:00', subject: 'Recess' },
    { day: 'Fri', start: '10:00', end: '11:00', subject: ['x'] },
    null,
  ] });
  assert.deepEqual(r.lectures, [
    { day: 1, start: '09:00', end: '10:00', subject: 'Java', subjectCode: '', faculty: '', facultyCode: '', kind: 'lecture', batch: '' },
    { day: 2, start: '13:30', end: '15:30', subject: 'DBMS Lab', subjectCode: '', faculty: '', facultyCode: '', kind: 'lab', batch: '' },
    { day: 3, start: '15:00', end: '16:00', subject: 'Night', subjectCode: '', faculty: '', facultyCode: '', kind: 'lecture', batch: '' },
  ]);
  assert.equal(P.cleanResult('nonsense').lectures.length, 0);
  assert.equal(P.cleanResult({ lectures: 'x' }).isTimetable, false);
});

test('photo lectures match existing subjects and create new ones once', () => {
  const plan = P.planDraft(
    [
      { day: 1, start: '09:00', end: '10:00', subject: 'advanced java' },
      { day: 1, start: '10:00', end: '12:00', subject: 'DBMS Lab' },
      { day: 2, start: '09:00', end: '10:00', subject: 'DBMS lab' },
    ],
    [{ id: 'j', name: 'Advanced Java' }],
  );
  assert.deepEqual(plan.newSubjects, [{ name: 'DBMS Lab', faculty: '' }]);
  assert.equal(plan.slots[0].subjectId, 'j');
  assert.equal(plan.slots[1].newIndex, 0);
  assert.equal(plan.slots[2].newIndex, 0);
  assert.equal(plan.slots[1].hours, 2);
});

test('Saturday lectures in the timetable make every Saturday a college day', () => {
  const st = baseState();
  assert.equal(A.dayInfo(st, '2026-12-19').type, 'weekend');
  assert.equal(A.lecturesForDate(st, '2026-12-19').length, 0);
  st.slots.push({ id: 's1', versionId: 'v1', weekday: 6, start: '09:00', end: '10:00', subjectId: 'java', hours: 1 });
  assert.equal(A.dayInfo(st, '2026-12-19').type, 'normal');
  assert.equal(A.lecturesForDate(st, '2026-12-19').length, 1);
  assert.equal(A.dayInfo(st, '2026-12-20').type, 'weekend'); // Sunday stays off
  st.days.push({ date: '2026-12-19', type: 'holiday' });
  assert.equal(A.lecturesForDate(st, '2026-12-19').length, 0);
});

import * as S from '../src/lib/subjects.js';

test('two faculties of one subject are separate subjects with their own %', () => {
  const subjects = [
    { id: 'ja', name: 'Adv. Java', faculty: 'Prof A' },
    { id: 'jb', name: 'Adv. Java', faculty: 'Prof B' },
    { id: 'lab', name: 'Java Lab', faculty: '' },
  ];
  assert.equal(S.subjectLabel(subjects[0]), 'Adv. Java · Prof A');
  assert.equal(S.subjectLabel(subjects[2]), 'Java Lab');
  assert.equal(S.findSame(subjects, 'adv java', 'prof. a')?.id, 'ja');
  assert.equal(S.findSame(subjects, 'Adv. Java', 'Prof C'), null);
  assert.equal(S.findSame(subjects, 'Adv. Java', 'Prof A', 'ja'), null);
  // Swap list: the other faculty of the same subject comes first
  assert.deepEqual(S.swapOrder(subjects, 'ja').map((x) => x.id), ['jb', 'lab']);

  // Monday: Prof A at 9, Prof B at 10. Attended A, missed B.
  const state = {
    settings: { semStart: '2026-12-07', semEnd: '2027-04-30', minPercent: 75 },
    subjects,
    versions: [{ id: 'v', kind: 'permanent', from: '2026-12-07', to: null, createdAt: 1 }],
    slots: [
      { id: 's1', versionId: 'v', weekday: 1, start: '09:00', end: '10:00', subjectId: 'ja', hours: 1 },
      { id: 's2', versionId: 'v', weekday: 1, start: '10:00', end: '11:00', subjectId: 'jb', hours: 1 },
    ],
    days: [], dayLectures: [], marks: [],
  };
  const lec = A.lecturesForDate(state, '2026-12-07');
  state.marks = [
    { date: '2026-12-07', key: lec[0].key, status: 'present', taughtAs: null },
    { date: '2026-12-07', key: lec[1].key, status: 'absent', taughtAs: null },
  ];
  const st = A.computeStats(state, '2026-12-07', '2026-12-07', new Date('2026-12-07T18:00:00'));
  assert.equal(st.bySubject.ja.attended, 1);
  assert.equal(st.bySubject.jb.attended, 0);
  assert.equal(st.bySubject.jb.total, 1);

  // Prof B took Prof A's lecture: it counts under Prof B
  state.marks[0] = { ...state.marks[0], taughtAs: 'jb' };
  const st2 = A.computeStats(state, '2026-12-07', '2026-12-07', new Date('2026-12-07T18:00:00'));
  assert.equal(st2.bySubject.jb.attended, 1);
  assert.equal(st2.bySubject.jb.total, 2);
  assert.equal(st2.bySubject.ja?.total || 0, 0);
});

test('photo reader keeps one faculty and drops shared ones', () => {
  const r = P.cleanResult({ lectures: [
    { day: 'Mon', start: '09:00', end: '10:00', subject: 'Adv Java', faculty: 'RS' },
    { day: 'Mon', start: '10:00', end: '11:00', subject: 'Adv Java', faculty: 'KP' },
    { day: 'Tue', start: '09:00', end: '11:00', subject: 'Java Lab', faculty: 'RS/KP' },
  ] });
  assert.deepEqual(r.lectures.map((l) => l.faculty), ['RS', 'KP', '']);
  const plan = P.planDraft(r.lectures, [{ id: 'x', name: 'Adv. Java', faculty: 'rs' }]);
  assert.equal(plan.slots[0].subjectId, 'x');
  assert.deepEqual(plan.newSubjects, [{ name: 'Adv Java', faculty: 'KP' }, { name: 'Java Lab', faculty: '' }]);
});

import * as W from '../server/timetable-reader/worker.js';

test('app and server clean photo answers the same way', () => {
  const sample = {
    facultyKey: [{ short: 'RS', full: 'Prof. Riya Shah' }],
    lectures: [
      { day: 'Mon', start: '9:00', end: '10:00', subject: 'Adv Java', faculty: 'RS' },
      { day: 'Mon', start: '10:00', end: '12:00', subject: 'Java', kind: 'lab', faculty: 'RS/KP', batch: 'B2' },
      { day: 'Mon', start: '10:00', end: '12:00', subject: 'UNIX Lab', faculty: 'MJ', batch: 'B1' },
      { day: 'Tue', start: '1:30', end: '2:30', subject: 'Cloud\u202E', faculty: 'Dr. A & Dr. B' },
      { day: 'Sun', start: '9:00', end: '10:00', subject: 'X' },
    ],
  };
  assert.deepEqual(P.cleanResult(sample), W.cleanResult(sample));
  // the shared cleaning code is the same text in both files
  const fs = NodeFs;
  const grab = (f) => { const t = fs.readFileSync(f, 'utf8'); return t.slice(t.indexOf('const DAY_NUM'), t.indexOf('// ---- end of shared cleaning')); };
  assert.equal(grab('src/lib/timetablePhoto.js'), grab('server/timetable-reader/worker.js'));
});

test('batch-wise periods: pick your batch', () => {
  const r = P.cleanResult({ lectures: [
    { day: 'Mon', start: '9:00', end: '10:00', subject: 'Adv Java', faculty: 'RS' },
    { day: 'Mon', start: '10:00', end: '12:00', subject: 'Java Lab', batch: 'B2' },
    { day: 'Mon', start: '10:00', end: '12:00', subject: 'UNIX Lab', batch: 'B1' },
    { day: 'Tue', start: '10:00', end: '12:00', subject: 'UNIX Lab', batch: 'B10' },
  ] });
  assert.deepEqual(P.batchesIn(r.lectures), ['B1', 'B2', 'B10']);
  assert.deepEqual(P.forBatch(r.lectures, 'b1').map((l) => l.subject), ['Adv Java', 'UNIX Lab']);
  assert.equal(P.forBatch(r.lectures, null).length, 4);
  assert.deepEqual(P.batchesIn(P.cleanResult({ lectures: [{ day: 'Mon', start: '9:00', end: '10:00', subject: 'A' }] }).lectures), []);
});

import * as K from '../src/lib/timetableChecks.js';

// The SCET Sem 6 timetable that was misread (22 Dec 2026), as the first reading came back.
const SCET_KEYS = {
  facultyKey: [
    ['KP', 'Dr. Kaushika Pal'], ['JA', 'Dr. Jayana Ahuja'], ['VP', 'Mr.Veer Pachchigar'], ['PK', 'Dr. Prashant Keswani'],
    ['MJ', 'Dr. Mayank Jain'], ['BP', 'Mr.Bikash Pradhan'], ['KNP', 'Prof. Karuna N. Patel'], ['KB', 'Khyati Bhavsar'],
    ['ZV', 'Dr. Zankhana Vaishnav'], ['SB', 'Mr. Smit Bhathgara'], ['SM', 'Saloni Aakash Mevawala'],
  ].map(([short, full]) => ({ short, full })),
  subjectKey: [
    ['AP', 'Android Programming'], ['DSP', 'Data Science using Python'], ['IoT', 'Internet of Things'], ['BIA', 'Business Intelligence and Analytics'],
    ['PE', 'Prompt Engineering'], ['Seminar', 'Seminar'], ['AP-LAB', 'Android Programming - Practical'], ['DSP-LAB', 'Data Science using Python - Practical'],
    ['IoT-LAB', 'Internet of Things - Practical'], ['BIA-LAB', 'Business Intelligence & Analytics-Practical'], ['IC', 'Indian Constituion'], ['PE-T', 'Prompt Engineering -Tutorial'],
  ].map(([code, name]) => ({ code, name })),
};
const L = (day, start, end, subjectCode, faculty, kind = 'lecture') => ({ day, start, end, subjectCode, subject: subjectCode, kind, faculty });

test('rule checks catch what the first SCET reading got wrong, and nothing else', () => {
  const r = P.cleanResult({
    ...SCET_KEYS,
    lectures: [
      L('Mon', '9:00', '10:00', 'AP', 'AP'), // subject code read as faculty
      L('Mon', '10:00', '11:00', 'IoT', 'VP'),
      L('Mon', '11:15', '1:15', 'AP-LAB', 'MJ/SB', 'lab'),
      L('Mon', '2:00', '3:00', 'IC', 'IC'), // subject code read as faculty
      L('Mon', '3:00', '4:00', 'PE-T', 'SB/BP'),
      L('Tue', '11:15', '1:15', 'DSP-LAB', 'KP/SM', 'lab'),
      L('Wed', '11:15', '1:15', 'BIA-LAB', 'KNP/KB', 'lab'),
      L('Thu', '2:00', '3:00', 'IoT-LAB', 'ZV/KB', 'lab'), // 2-hour lab cut to 1 hour
      L('Fri', '9:00', '10:00', 'AP', 'MJ'),
      L('Fri', '11:15', '1:15', 'IoT-LAB', 'VP/KB', 'lab'),
    ],
  });
  const { doubts, missing } = K.findProblems(r.lectures, r.facultyKey, r.subjectKey);
  assert.deepEqual(doubts.map((d) => `${d.day} ${d.start}-${d.end}`), ['1 09:00-10:00', '1 14:00-15:00', '4 14:00-16:00']);
  // "AP" on Monday 9:00: the only real Android Programming faculty seen that week is offered, or no name
  assert.deepEqual(doubts[0].options.map((o) => o.faculty), ['Dr. Mayank Jain', '']);
  // the short lab: 2 hours or as read
  assert.deepEqual(doubts[2].options.map((o) => o.end), ['16:00', '15:00']);
  // subjects on the list that never appeared
  assert.ok(missing.includes('Prompt Engineering'));
  assert.ok(missing.includes('Seminar'));
  // answering fixes the slot and nothing else
  const fixed = K.applyAnswer(r.lectures, doubts[2], doubts[2].options[0]);
  assert.equal(fixed.find((l) => l.day === 4).end, '16:00');
  assert.equal(fixed.length, r.lectures.length);
});

test('a clean timetable gets no questions', () => {
  const r = P.cleanResult({
    ...SCET_KEYS,
    lectures: [
      L('Mon', '9:00', '10:00', 'AP', 'SB'), L('Mon', '11:15', '1:15', 'AP-LAB', 'MJ/SB', 'lab'),
      L('Tue', '11:15', '1:15', 'DSP-LAB', 'KP/SM', 'lab'), L('Tue', '2:00', '4:00', 'AP-LAB', 'MJ/SB', 'lab'),
      L('Wed', '2:00', '3:00', 'PE', 'SB'), L('Fri', '3:00', '4:00', 'DSP', 'SM'),
    ],
  });
  assert.deepEqual(K.findProblems(r.lectures, r.facultyKey, r.subjectKey).doubts, []);
  assert.deepEqual(r.lectures.map((l) => l.faculty), ['Mr. Smit Bhathgara', '', '', '', 'Mr. Smit Bhathgara', 'Saloni Aakash Mevawala']);
});

test('two periods at the same time become one question; "no class" removes the slot', () => {
  // (exactly the same slot twice is already dropped while cleaning; a partly overlapping one is a question)
  const r = P.cleanResult({ lectures: [L('Tue', '10:00', '11:00', 'PE', ''), L('Tue', '10:00', '12:00', 'DSP', '')] });
  const { doubts } = K.findProblems(r.lectures, [], []);
  assert.equal(doubts.length, 1);
  assert.equal(K.applyAnswer(r.lectures, doubts[0], doubts[0].options[0]).length, 1);
  assert.equal(K.applyAnswer(r.lectures, doubts[0], null).length, 0);
  // different batches at the same time are not a clash
  const b = P.cleanResult({ lectures: [{ ...L('Mon', '11:15', '1:15', 'AP-LAB', '', 'lab'), batch: 'B1' }, { ...L('Mon', '11:15', '1:15', 'DSP-LAB', '', 'lab'), batch: 'B2' }] });
  assert.equal(K.findProblems(b.lectures, [], []).doubts.length, 0);
});

test('a re-cleaned server answer keeps names and codes (app cleans the server answer again)', () => {
  const once = W.cleanResult({ ...SCET_KEYS, lectures: [L('Fri', '3:00', '4:00', 'DSP', 'SM'), L('Mon', '2:00', '3:00', 'IC', 'IC')] });
  const twice = P.cleanResult(once);
  assert.deepEqual(twice.lectures, once.lectures);
  assert.equal(twice.lectures[1].faculty, 'Saloni Aakash Mevawala');
  assert.equal(twice.lectures[0].facultyCode, 'IC');
});
