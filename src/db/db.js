// Phone storage (SQLite). Every query that uses a value goes through bound
// parameters (the ? marks), never by gluing text into SQL, so no value can
// change what a query does. execAsync is used only for fixed schema text.

export const DB_NAME = 'attendance.db';
const DB_VERSION = 2;

/** Creates or upgrades the tables. Called once when the app opens. */
export async function migrate(db) {
  const row = await db.getFirstAsync('PRAGMA user_version');
  const current = row ? row.user_version : 0;
  if (current >= DB_VERSION) return;
  if (current < 1) {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS subjects (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS versions (id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL, from_date TEXT NOT NULL, to_date TEXT, created_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS slots (id TEXT PRIMARY KEY NOT NULL, version_id TEXT NOT NULL, weekday INTEGER NOT NULL, start TEXT NOT NULL, end_time TEXT NOT NULL, subject_id TEXT NOT NULL, hours REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS days (date TEXT PRIMARY KEY NOT NULL, type TEXT NOT NULL, follow_weekday INTEGER);
      CREATE TABLE IF NOT EXISTS day_lectures (id TEXT PRIMARY KEY NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, end_time TEXT NOT NULL, subject_id TEXT NOT NULL, hours REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS marks (date TEXT NOT NULL, key TEXT NOT NULL, status TEXT, taught_as TEXT, PRIMARY KEY (date, key));
      CREATE INDEX IF NOT EXISTS idx_slots_version ON slots(version_id);
      CREATE INDEX IF NOT EXISTS idx_daylec_date ON day_lectures(date);
    `);
  }
  if (current < 2) {
    // Version 2: a subject can have a faculty name.
    await db.execAsync('ALTER TABLE subjects ADD COLUMN faculty TEXT');
  }
  await db.execAsync(`PRAGMA user_version = ${DB_VERSION}`);
}

export const DEFAULT_SETTINGS = {
  semStart: null,
  semEnd: null,
  minPercent: 75,
  reminderTime: '18:00',
  remindersOn: false,
  setupDone: false,
};

/** Reads everything into memory. The data is small (a few thousand rows). */
export async function loadAll(db) {
  const settings = { ...DEFAULT_SETTINGS };
  for (const r of await db.getAllAsync('SELECT key, value FROM settings')) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, r.key)) {
      try {
        settings[r.key] = JSON.parse(r.value);
      } catch {
        // ignore a damaged value and keep the default
      }
    }
  }
  const subjects = (await db.getAllAsync('SELECT id, name, faculty FROM subjects ORDER BY rowid')).map((x) => ({
    id: x.id, name: x.name, faculty: x.faculty || '',
  }));
  const versions = (await db.getAllAsync('SELECT * FROM versions')).map((v) => ({
    id: v.id, kind: v.kind, from: v.from_date, to: v.to_date, createdAt: v.created_at,
  }));
  const slots = (await db.getAllAsync('SELECT * FROM slots')).map((s) => ({
    id: s.id, versionId: s.version_id, weekday: s.weekday, start: s.start, end: s.end_time, subjectId: s.subject_id, hours: s.hours,
  }));
  const days = (await db.getAllAsync('SELECT * FROM days')).map((d) => ({ date: d.date, type: d.type, followWeekday: d.follow_weekday }));
  const dayLectures = (await db.getAllAsync('SELECT * FROM day_lectures')).map((l) => ({
    id: l.id, date: l.date, start: l.start, end: l.end_time, subjectId: l.subject_id, hours: l.hours,
  }));
  const marks = (await db.getAllAsync('SELECT * FROM marks')).map((m) => ({ date: m.date, key: m.key, status: m.status, taughtAs: m.taught_as }));
  return { settings, subjects, versions, slots, days, dayLectures, marks };
}

export async function saveSettings(db, partial) {
  for (const [k, v] of Object.entries(partial)) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k)) continue;
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [k, JSON.stringify(v)]);
  }
}

export async function upsertSubject(db, s) {
  await db.runAsync('INSERT OR REPLACE INTO subjects (id, name, faculty) VALUES (?, ?, ?)', [s.id, s.name, s.faculty || null]);
}

export async function deleteSubject(db, id) {
  await db.runAsync('DELETE FROM subjects WHERE id = ?', [id]);
}

async function insertSlot(db, s) {
  await db.runAsync(
    'INSERT INTO slots (id, version_id, weekday, start, end_time, subject_id, hours) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [s.id, s.versionId, s.weekday, s.start, s.end, s.subjectId, s.hours],
  );
}

/** Saves a timetable version and its lectures, replacing that version's old lectures. */
export async function saveVersion(db, version, slots) {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT OR REPLACE INTO versions (id, kind, from_date, to_date, created_at) VALUES (?, ?, ?, ?, ?)',
      [version.id, version.kind, version.from, version.to, version.createdAt],
    );
    await db.runAsync('DELETE FROM slots WHERE version_id = ?', [version.id]);
    for (const s of slots) await insertSlot(db, s);
  });
}

export async function deleteVersion(db, id) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM slots WHERE version_id = ?', [id]);
    await db.runAsync('DELETE FROM versions WHERE id = ?', [id]);
  });
}

export async function setMark(db, m) {
  if (!m.status && !m.taughtAs) {
    await db.runAsync('DELETE FROM marks WHERE date = ? AND key = ?', [m.date, m.key]);
  } else {
    await db.runAsync('INSERT OR REPLACE INTO marks (date, key, status, taught_as) VALUES (?, ?, ?, ?)', [m.date, m.key, m.status, m.taughtAs]);
  }
}

/** Saves several marks in one step, so they are all saved or none are. */
export async function setMarks(db, list) {
  await db.withTransactionAsync(async () => {
    for (const m of list) await setMark(db, m);
  });
}

/** Sets or clears a special day. Marks for lectures that no longer exist that day are removed. */
export async function setDay(db, date, day, lectures, keepKeys) {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM days WHERE date = ?', [date]);
    await db.runAsync('DELETE FROM day_lectures WHERE date = ?', [date]);
    if (day) await db.runAsync('INSERT INTO days (date, type, follow_weekday) VALUES (?, ?, ?)', [date, day.type, day.followWeekday]);
    for (const l of lectures) {
      await db.runAsync(
        'INSERT INTO day_lectures (id, date, start, end_time, subject_id, hours) VALUES (?, ?, ?, ?, ?, ?)',
        [l.id, l.date, l.start, l.end, l.subjectId, l.hours],
      );
    }
    const rows = await db.getAllAsync('SELECT key FROM marks WHERE date = ?', [date]);
    for (const r of rows) {
      if (!keepKeys.has(r.key)) await db.runAsync('DELETE FROM marks WHERE date = ? AND key = ?', [date, r.key]);
    }
  });
}

/** Replaces all data (used by "delete all data"). */
export async function replaceAll(db, state) {
  await db.withTransactionAsync(async () => {
    for (const t of ['settings', 'subjects', 'versions', 'slots', 'days', 'day_lectures', 'marks']) {
      await db.runAsync(`DELETE FROM ${t}`); // fixed table names from this list only
    }
    await saveSettings(db, state.settings);
    for (const s of state.subjects) await upsertSubject(db, s);
    for (const v of state.versions) {
      await db.runAsync(
        'INSERT INTO versions (id, kind, from_date, to_date, created_at) VALUES (?, ?, ?, ?, ?)',
        [v.id, v.kind, v.from, v.to, v.createdAt],
      );
    }
    for (const s of state.slots) await insertSlot(db, s);
    for (const d of state.days) await db.runAsync('INSERT INTO days (date, type, follow_weekday) VALUES (?, ?, ?)', [d.date, d.type, d.followWeekday]);
    for (const l of state.dayLectures) {
      await db.runAsync(
        'INSERT INTO day_lectures (id, date, start, end_time, subject_id, hours) VALUES (?, ?, ?, ?, ?, ?)',
        [l.id, l.date, l.start, l.end, l.subjectId, l.hours],
      );
    }
    for (const m of state.marks) {
      await db.runAsync('INSERT INTO marks (date, key, status, taught_as) VALUES (?, ?, ?, ?)', [m.date, m.key, m.status, m.taughtAs]);
    }
  });
}
