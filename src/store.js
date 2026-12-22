// App state: loads everything from the phone's database once, keeps it in
// memory, and saves every change back. Screens use `useStore()`.

import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import * as DB from './db/db';
import { lecturesForDate } from './lib/attendance';
import { todayStr } from './lib/dates';

const StoreContext = createContext(null);

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function StoreProvider({ children }) {
  const db = useSQLiteContext();
  const [state, setState] = useState(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let alive = true;
    DB.loadAll(db).then((s) => alive && setState(s));
    return () => { alive = false; };
  }, [db]);

  // Refresh "now" every minute so lectures move from upcoming to markable.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);

  const update = useCallback((fn) => setState((s) => fn(s)), []);

  const actions = useMemo(() => ({
    refreshNow: () => setNow(new Date()),

    async saveSettings(partial) {
      await DB.saveSettings(db, partial);
      update((s) => ({ ...s, settings: { ...s.settings, ...partial } }));
    },

    async addSubject(name, faculty = '') {
      const sub = { id: newId(), name, faculty };
      await DB.upsertSubject(db, sub);
      update((s) => ({ ...s, subjects: [...s.subjects, sub] }));
      return sub;
    },

    async renameSubject(id, name, faculty = '') {
      await DB.upsertSubject(db, { id, name, faculty });
      update((s) => ({ ...s, subjects: s.subjects.map((x) => (x.id === id ? { ...x, name, faculty } : x)) }));
    },

    /** Deletes a subject only if nothing uses it. Returns false if it is in use. */
    async deleteSubject(id, current) {
      const used = current.slots.some((x) => x.subjectId === id) ||
        current.dayLectures.some((x) => x.subjectId === id) ||
        current.marks.some((x) => x.taughtAs === id);
      if (used) return false;
      await DB.deleteSubject(db, id);
      update((s) => ({ ...s, subjects: s.subjects.filter((x) => x.id !== id) }));
      return true;
    },

    /**
     * Saves an edited timetable as a version.
     * Permanent: applies from `from`. If the current permanent version starts on
     * the same date, it is replaced instead of stacking a new one.
     * Temporary: applies from `from` to `to`, then the normal one comes back.
     */
    async saveTimetable({ draft, kind, from, to }, current) {
      let version;
      const samePerm = kind === 'permanent' && current.versions.find((v) => v.kind === 'permanent' && v.from === from);
      if (samePerm) version = { ...samePerm, createdAt: Date.now() };
      else version = { id: newId(), kind, from, to: kind === 'temporary' ? to : null, createdAt: Date.now() };
      const slots = draft.map((d) => ({ id: newId(), versionId: version.id, weekday: d.weekday, start: d.start, end: d.end, subjectId: d.subjectId, hours: d.hours }));
      await DB.saveVersion(db, version, slots);
      update((s) => ({
        ...s,
        versions: [...s.versions.filter((v) => v.id !== version.id), version],
        slots: [...s.slots.filter((x) => x.versionId !== version.id), ...slots],
      }));
    },

    async deleteVersion(id) {
      await DB.deleteVersion(db, id);
      update((s) => ({ ...s, versions: s.versions.filter((v) => v.id !== id), slots: s.slots.filter((x) => x.versionId !== id) }));
    },

    /** Present / Absent. Tapping the same choice again clears it. */
    async toggleMark(date, key, status, current) {
      const old = current.marks.find((m) => m.date === date && m.key === key);
      const next = { date, key, status: old && old.status === status ? null : status, taughtAs: old ? old.taughtAs : null };
      await DB.setMark(db, next);
      update((s) => ({ ...s, marks: putMark(s.marks, next) }));
    },

    async setTaughtAs(date, key, subjectId, current) {
      const old = current.marks.find((m) => m.date === date && m.key === key);
      const next = { date, key, status: old ? old.status : null, taughtAs: subjectId || null };
      await DB.setMark(db, next);
      update((s) => ({ ...s, marks: putMark(s.marks, next) }));
    },

    async markAllPresent(date, keys, current) {
      const list = keys.map((key) => {
        const old = current.marks.find((m) => m.date === date && m.key === key);
        return { date, key, status: 'present', taughtAs: old ? old.taughtAs : null };
      });
      await DB.setMarks(db, list);
      update((s) => {
        let marks = s.marks;
        for (const m of list) marks = putMark(marks, m);
        return { ...s, marks };
      });
    },

    /**
     * Sets what kind of day a date is:
     * null = back to normal, {type:'holiday'}, {type:'follow', followWeekday},
     * {type:'custom'} with lectures. Marks for lectures that disappear are removed.
     */
    async setDay(date, day, lectures, current) {
      const dl = (lectures || []).map((l) => ({ ...l, id: l.id || newId(), date }));
      const next = {
        ...current,
        days: [...current.days.filter((d) => d.date !== date), ...(day ? [{ date, type: day.type, followWeekday: day.followWeekday || null }] : [])],
        dayLectures: [...current.dayLectures.filter((l) => l.date !== date), ...dl],
      };
      const keep = new Set(lecturesForDate(next, date).map((l) => l.key));
      await DB.setDay(db, date, day ? { type: day.type, followWeekday: day.followWeekday || null } : null, dl, keep);
      update((s) => ({
        ...s,
        days: next.days,
        dayLectures: next.dayLectures,
        marks: s.marks.filter((m) => m.date !== date || keep.has(m.key)),
      }));
    },

    async eraseEverything() {
      const empty = { settings: { ...DB.DEFAULT_SETTINGS }, subjects: [], versions: [], slots: [], days: [], dayLectures: [], marks: [] };
      await DB.replaceAll(db, empty);
      setState(await DB.loadAll(db));
    },
  }), [db, update]);

  const value = useMemo(() => ({ state, now, today: todayStr(now), ...actions }), [state, now, actions]);
  return createElement(StoreContext.Provider, { value }, children);
}

function putMark(marks, m) {
  const rest = marks.filter((x) => !(x.date === m.date && x.key === m.key));
  return !m.status && !m.taughtAs ? rest : [...rest, m];
}

export function useStore() {
  const v = useContext(StoreContext);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}
