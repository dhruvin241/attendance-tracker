// Sends a timetable photo to your timetable reader server and returns lectures.
// This is the only part of the app that uses the internet. Only the photo is
// sent. No attendance, names or other data leave the phone.

import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import Constants from 'expo-constants';
import { cleanResult } from './timetablePhoto';

const MAX_WIDTH = 1600;
const TIMEOUT_MS = 60_000;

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
    if (asset.width && asset.width > MAX_WIDTH) ctx.resize({ width: MAX_WIDTH });
    const image = await ctx.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
    base64 = saved.base64;
  } catch {
    return { ok: false, error: 'Could not open this photo. Try another one.' };
  }
  if (!base64) return { ok: false, error: 'Could not open this photo. Try another one.' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res;
  let data = null;
  try {
    res = await fetch(`${url}/read`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-app-key': appKey },
      body: JSON.stringify({ image: base64, mime: 'image/jpeg' }),
      signal: controller.signal,
    });
    data = await res.json().catch(() => null);
  } catch {
    return { ok: false, error: 'No internet, or the server took too long. Check your connection and try again.' };
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const msg = typeof data?.error === 'string' ? data.error.slice(0, 120) : '';
    return { ok: false, error: msg || 'Could not read the photo. Try again.' };
  }
  const clean = cleanResult(data);
  if (!clean.lectures.length) {
    return { ok: false, error: "Couldn't find a timetable in this photo. Try a clear, straight photo of the whole timetable." };
  }
  return { ok: true, lectures: clean.lectures };
}
