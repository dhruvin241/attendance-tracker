// Sends a timetable photo to your timetable reader server and returns lectures.
// This is the only part of the app that uses the internet. Only the photo is
// sent. No attendance, names or other data leave the phone.

import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import Constants from 'expo-constants';
import { cleanResult } from './timetablePhoto';

// Timetables have small text, so the photo is kept sharp: longest side up to 2400 px.
const MAX_SIDE = 2400;
const QUALITY = 0.85;
const TIMEOUT_MS = 150_000; // the server may try a few AI models before answering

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

/** Opens the camera or the gallery. Returns the picked photo, or null if cancelled. */
export async function pickPhoto(source) {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { error: 'Camera permission was not given. You can choose a photo from the gallery instead.' };
    const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
    return res.canceled ? null : res.assets?.[0] || null;
  }
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  return res.canceled ? null : res.assets?.[0] || null;
}

/** Shrinks the photo and asks the server to read it. Returns { ok, lectures } or { ok: false, error }. */
export async function readPhoto(asset) {
  const { url, appKey } = config();
  if (!url) return { ok: false, error: 'Photo reading is not set up in this app yet.' };

  let base64;
  try {
    const ctx = ImageManipulator.manipulate(asset.uri);
    const w = asset.width || 0;
    const h = asset.height || 0;
    if (w > MAX_SIDE && w >= h) ctx.resize({ width: MAX_SIDE });
    else if (h > MAX_SIDE) ctx.resize({ height: MAX_SIDE });
    const image = await ctx.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: QUALITY, base64: true });
    base64 = saved.base64;
  } catch {
    return { ok: false, error: 'Could not open this photo. Try another one.' };
  }
  if (!base64) return { ok: false, error: 'Could not open this photo. Try another one.' };

  // One automatic retry when the AI is busy or the connection drops.
  let answer = await send(url, appKey, base64);
  if (!answer.ok && answer.retry) answer = await send(url, appKey, base64);
  if (!answer.ok) return { ok: false, error: answer.error };
  const data = answer.data;
  const clean = cleanResult(data);
  if (!clean.lectures.length) {
    return { ok: false, error: "Couldn't find a timetable in this photo. Try a clear, straight photo of the whole timetable." };
  }
  return { ok: true, lectures: clean.lectures };
}

async function send(url, appKey, base64) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/read`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-app-key': appKey },
      body: JSON.stringify({ image: base64, mime: 'image/jpeg' }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return { ok: true, data };
    const msg = typeof data?.error === 'string' ? data.error.slice(0, 120) : '';
    return { ok: false, retry: res.status >= 500, error: msg || 'Could not read the photo. Try again.' };
  } catch {
    return { ok: false, retry: true, error: 'No internet, or the server took too long. Check your connection and try again.' };
  } finally {
    clearTimeout(timer);
  }
}
