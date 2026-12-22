import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { cleanResult, extractJson, toMinutes } from '../worker.js';

const IMG = 'A'.repeat(2000);
const env = { GEMINI_API_KEY: 'secret-key', APP_KEY: 'app-key-123' };
let ipCounter = 0;
function req(body, { key = 'app-key-123', method = 'POST', path = '/read', ip } = {}) {
  return new Request('https://x.workers.dev' + path, {
    method,
    headers: { 'content-type': 'application/json', 'x-app-key': key, 'cf-connecting-ip': ip || `10.0.0.${++ipCounter}` },
    body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}
function mockGemini(text, status = 200) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (status !== 200) return new Response('{}', { status });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
  };
  return calls;
}

test('good photo returns cleaned lectures and key stays server-side', async () => {
  const calls = mockGemini('```json\n{"isTimetable":true,"lectures":[{"day":"Monday","start":"9:00","end":"10:00","subject":"Java"},{"day":"Mon","start":"1:30","end":"3:30","subject":"DBMS Lab"},{"day":"Tue","start":"11:00","end":"11:15","subject":"Break"},{"day":"Sun","start":"10:00","end":"11:00","subject":"X"}]}\n```');
  const res = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env);
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.deepEqual(out.lectures, [
    { day: 1, start: '09:00', end: '10:00', subject: 'Java', faculty: '' },
    { day: 1, start: '13:30', end: '15:30', subject: 'DBMS Lab', faculty: '' },
  ]);
  assert.equal(calls[0].init.headers['x-goog-api-key'], 'secret-key');
  assert.ok(!JSON.stringify(out).includes('secret-key'));
});

test('wrong app key, wrong method, wrong path', async () => {
  mockGemini('{}');
  assert.equal((await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }, { key: 'nope' }), env)).status, 401);
  assert.equal((await worker.fetch(req(null, { method: 'GET' }), env)).status, 405);
  assert.equal((await worker.fetch(req({}, { path: '/other' }), env)).status, 404);
});

test('bad bodies are rejected before calling Gemini', async () => {
  const calls = mockGemini('{}');
  assert.equal((await worker.fetch(req('not json'), env)).status, 400);
  assert.equal((await worker.fetch(req({ image: IMG, mime: 'image/gif' }), env)).status, 400);
  assert.equal((await worker.fetch(req({ image: 'abc', mime: 'image/jpeg' }), env)).status, 400);
  assert.equal((await worker.fetch(req({ image: IMG + '<script>', mime: 'image/jpeg' }), env)).status, 400);
  assert.equal((await worker.fetch(req({ image: 'A'.repeat(6_000_001), mime: 'image/jpeg' }), env)).status, 413);
  assert.equal(calls.length, 0);
});

test('missing key on server', async () => {
  assert.equal((await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), {})).status, 500);
});

test('Gemini errors become friendly messages', async () => {
  mockGemini('', 503);
  const r1 = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env);
  assert.equal(r1.status, 503);
  assert.match((await r1.json()).error, /busy/);
  mockGemini('', 500);
  const r2 = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env);
  assert.equal(r2.status, 502);
  assert.ok(!(await r2.text()).includes('secret'));
});

test('junk from the AI gives an empty result, not a crash', async () => {
  mockGemini('I cannot read this, sorry');
  const r = await (await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env)).json();
  assert.deepEqual(r, { isTimetable: false, lectures: [] });
});

test('rate limit per IP', async () => {
  mockGemini('{"lectures":[]}');
  let last;
  for (let i = 0; i < 7; i++) last = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }, { ip: '9.9.9.9' }), env);
  assert.equal(last.status, 429);
});

test('cleaning rules', () => {
  assert.equal(toMinutes('9.30'), 570);
  assert.equal(toMinutes('2:00'), 840);
  assert.equal(toMinutes('2:00 pm'), 840);
  assert.equal(toMinutes('25:00'), null);
  assert.equal(extractJson('x {"a":1} y').a, 1);
  const r = cleanResult({ lectures: [
    { day: 'Wed', start: '10:00', end: '09:00', subject: 'Backwards' },
    { day: 'Wed', start: '10:00', end: '11:00', subject: '  Cloud\u202E  Computing\n ' },
    { day: 'Wed', start: '10:00', end: '11:00', subject: 'Duplicate slot' },
    { day: 'Thu', start: '10:00', end: '11:00', subject: 'x'.repeat(200) },
    { day: 'Fri', start: '10:00', end: '11:00', subject: { evil: true } },
    { day: 'Fri', start: '10:00', end: '11:00', subject: 'LUNCH' },
    '__proto__',
  ] });
  assert.deepEqual(r.lectures.map((l) => l.subject.length), [15, 60]);
  assert.equal(r.lectures[0].subject, 'Cloud Computing');
});

test('busy model falls back to the next one', async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (calls.length === 1) return new Response('{"error":"busy"}', { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"lectures":[{"day":"Mon","start":"9:00","end":"10:00","subject":"Java"}]}' }] } }] }), { status: 200 });
  };
  const r = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).lectures.length, 1);
  assert.match(calls[0], /gemini-3\.5-flash/);
  assert.match(calls[1], /gemini-3\.1-flash-lite/);
});

test('bad key stops without trying other models', async () => {
  const calls = mockGemini('', 400);
  const r = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env);
  assert.equal(r.status, 502);
  assert.equal(calls.length, 1);
});
