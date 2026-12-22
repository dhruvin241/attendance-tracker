// Reads a timetable photo or PDF with your timetable reader server.
// This is the only part of the app that uses the internet. Only the photo or PDF
// is sent. No attendance, names or other data leave the phone.
//
// How a scan works:
//   1. /read   the AI reads the whole timetable (with its subject and faculty lists)
//   2. /check  the AI looks again at each day's row on its own, cell by cell, and corrects it
//   3. rule checks on the phone (timetableChecks.js) find anything still impossible
// Only what is still unclear after all three becomes a question for the student.

import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import Constants from 'expo-constants';
import { cleanResult, cleanDayCheck } from './timetablePhoto';
import { findProblems } from './timetableChecks';

// Timetables have small text, so photos stay sharp. Cropping to just the table helps the most:
// the AI looks at every picture with a fixed amount of detail, so empty space wastes it.
const MAX_SIDE = 2400;
const QUALITY = 0.92;
const MAX_PDF_BYTES = 5_000_000;
const TIMEOUT_MS = 170_000; // the server may try a few AI models before answering
const PARALLEL_CHECKS = 6; // every day is checked at the same time

function config() {
  const c = Constants.expoConfig?.extra?.timetableReader || {};
  // app.json works on Android; the EXPO_PUBLIC_ setting is built into every platform, including web.
  const raw = (typeof c.url === 'string' && c.url) || process.env.EXPO_PUBLIC_TIMETABLE_READER_URL || '';
  const url = raw.trim().replace(/\/+$/, '');
  return { url: /^https:\/\/[^\s/]+/.test(url) ? url : '', appKey: typeof c.appKey === 'string' ? c.appKey : '' };
}

/** True when the app has been given a reader server address. */
export function photoReaderReady() {
  return !!config().url;
}

/**
 * Opens the camera, the gallery or a PDF picker.
 * Returns { kind: 'image' | 'pdf', uri, width?, height?, size? }, null if cancelled, or { error }.
 */
export async function pickSource(source) {
  if (source === 'pdf') {
    const res = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false });
    const a = res.canceled ? null : res.assets?.[0];
    if (!a) return null;
    if (a.size && a.size > MAX_PDF_BYTES) return { error: 'This PDF is too big. Use the timetable PDF itself (one page is enough).' };
    return { kind: 'pdf', uri: a.uri, size: a.size || 0, file: a.file };
  }
  // allowsEditing shows a crop screen: cropping to just the table makes reading much more accurate.
  const options = { mediaTypes: ['images'], quality: 1, allowsEditing: true };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { error: 'Camera permission was not given. You can choose a photo or PDF instead.' };
    const res = await ImagePicker.launchCameraAsync(options);
    const a = res.canceled ? null : res.assets?.[0];
    return a ? { kind: 'image', uri: a.uri, width: a.width, height: a.height } : null;
  }
  const res = await ImagePicker.launchImageLibraryAsync(options);
  const a = res.canceled ? null : res.assets?.[0];
  return a ? { kind: 'image', uri: a.uri, width: a.width, height: a.height } : null;
}

async function base64OfPdf(src) {
  if (Platform.OS === 'web') {
    const blob = src.file || (await (await fetch(src.uri)).blob());
    const url = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
    return url.slice(url.indexOf(',') + 1);
  }
  return new File(src.uri).base64();
}

async function prepare(src) {
  if (src.kind === 'pdf') return { image: await base64OfPdf(src), mime: 'application/pdf' };
  const ctx = ImageManipulator.manipulate(src.uri);
  const w = src.width || 0;
  const h = src.height || 0;
  if (w > MAX_SIDE && w >= h) ctx.resize({ width: MAX_SIDE });
  else if (h > MAX_SIDE) ctx.resize({ height: MAX_SIDE });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: QUALITY, base64: true });
  return { image: saved.base64, mime: 'image/jpeg' };
}

async function post(path, payload) {
  const { url, appKey } = config();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${url}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-app-key': appKey },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return { ok: true, data };
    const msg = typeof data?.error === 'string' ? data.error.slice(0, 120) : '';
    return { ok: false, retry: res.status >= 500, error: msg || 'Could not read the timetable. Try again.' };
  } catch {
    return { ok: false, retry: true, error: 'No internet, or the server took too long. Check your connection and try again.' };
  } finally {
    clearTimeout(timer);
  }
}

/** One automatic retry when the AI is busy or the connection drops. */
async function postWithRetry(path, payload) {
  const first = await post(path, payload);
  return !first.ok && first.retry ? post(path, payload) : first;
}

/**
 * Reads and checks a timetable. onProgress({ step: 'read' | 'check', days: { [day]: 'waiting' | 'checking' | 'done' | 'skipped' } }).
 * Returns { ok, lectures, doubts, missing, unchecked } or { ok: false, error }.
 */
export async function readTimetable(src, onProgress = () => {}) {
  if (!config().url) return { ok: false, error: 'Timetable reading is not set up in this app yet.' };
  let file;
  try {
    file = await prepare(src);
  } catch {
    return { ok: false, error: 'Could not open this file. Try another one.' };
  }
  if (!file.image) return { ok: false, error: 'Could not open this file. Try another one.' };

  onProgress({ step: 'read', days: {} });
  const read = await postWithRetry('/read', file);
  if (!read.ok) return { ok: false, error: read.error };
  const first = cleanResult(read.data);
  if (!first.lectures.length) {
    return { ok: false, error: "Couldn't find a timetable here. Try the timetable PDF, or a clear photo cropped to just the table." };
  }
  const model = typeof read.data?.model === 'string' ? read.data.model : undefined;

  // Check each day on its own: the AI looks only at that day's row and corrects the first reading.
  const days = [...new Set(first.lectures.map((l) => l.day))];
  const state = Object.fromEntries(days.map((d) => [d, 'waiting']));
  const report = () => onProgress({ step: 'check', days: { ...state } });
  report();
  const checked = {};
  const aiDoubts = [];
  const queue = [...days];
  async function worker() {
    while (queue.length) {
      const day = queue.shift();
      state[day] = 'checking';
      report();
      const res = await postWithRetry('/check', {
        ...file,
        day,
        model,
        lectures: first.lectures.filter((l) => l.day === day),
        facultyKey: first.facultyKey,
        subjectKey: first.subjectKey,
      });
      const result = res.ok ? cleanDayCheck(res.data, day, first.facultyKey, first.subjectKey) : null;
      if (result && result.lectures.length) {
        checked[day] = result.lectures;
        aiDoubts.push(...result.doubts);
        state[day] = 'done';
      } else {
        state[day] = 'skipped'; // keep the first reading for this day
      }
      report();
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL_CHECKS, days.length) }, worker));

  const lectures = days.flatMap((d) => checked[d] || first.lectures.filter((l) => l.day === d));
  const rules = findProblems(lectures, first.facultyKey, first.subjectKey);
  // A rule question and an AI question about the same slot: ask once.
  const slot = (d) => `${d.day}|${d.start}`;
  const ruleSlots = new Set(rules.doubts.map(slot));
  const doubts = [...rules.doubts, ...aiDoubts.filter((d) => !ruleSlots.has(slot(d)))];
  return {
    ok: true,
    lectures,
    doubts,
    missing: rules.missing,
    unchecked: days.filter((d) => state[d] === 'skipped'),
  };
}
