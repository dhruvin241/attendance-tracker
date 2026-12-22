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
    { day: 1, start: '09:00', end: '10:00', subject: 'Java', subjectCode: '', faculty: '', facultyCode: '', kind: 'lecture', batch: '' },
    { day: 1, start: '13:30', end: '15:30', subject: 'DBMS Lab', subjectCode: '', faculty: '', facultyCode: '', kind: 'lab', batch: '' },
  ]);
  assert.ok(out.model);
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
  assert.equal((await worker.fetch(req({ image: IMG, mime: 'application/pdf' }, { path: '/check' }), env)).status, 400); // no day
  assert.equal((await worker.fetch(req({ image: 'abc', mime: 'image/jpeg' }), env)).status, 400);
  assert.equal((await worker.fetch(req({ image: IMG + '<script>', mime: 'image/jpeg' }), env)).status, 400);
  assert.equal((await worker.fetch(req({ image: 'A'.repeat(8_000_001), mime: 'image/jpeg' }), env)).status, 413);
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
  mockGemini('', 403);
  const r2 = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env);
  assert.equal(r2.status, 502);
  assert.ok(!(await r2.text()).includes('secret'));
});

test('junk from the AI gives an empty result, not a crash', async () => {
  mockGemini('I cannot read this, sorry');
  const r = await (await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env)).json();
  assert.equal(r.isTimetable, false);
  assert.deepEqual(r.lectures, []);
});

test('rate limit per IP', async () => {
  mockGemini('{"lectures":[]}');
  let last;
  for (let i = 0; i < 31; i++) last = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }, { ip: '9.9.9.9' }), env);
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






test('faculty initials become full names from the key; codes are kept; labs and batches', () => {
  const r = cleanResult({
    facultyKey: [{ short: 'RS', full: 'Prof. Riya Shah' }, { short: 'K.P.', full: 'Dr. Kunal Patel' }],
    subjectKey: [{ code: 'AJ', name: 'Advanced Java' }],
    lectures: [
      { day: 'Mon', start: '09:00', end: '10:00', subjectCode: 'AJ', subject: 'AJ', kind: 'lecture', faculty: 'RS', batch: '' },
      { day: 'Mon', start: '10:00', end: '11:00', subject: 'Advanced Java', kind: 'lecture', faculty: 'kp', batch: '' },
      { day: 'Mon', start: '11:00', end: '13:00', subject: 'Advanced Java', kind: 'lab', faculty: 'RS/KP', batch: 'B1' },
      { day: 'Mon', start: '11:00', end: '13:00', subject: 'UNIX Practical', kind: 'lecture', faculty: 'MJ', batch: 'B2' },
      { day: 'Tue', start: '09:00', end: '10:00', subject: 'Cloud', kind: 'lecture', faculty: 'XY', batch: 'All' },
    ],
  });
  assert.deepEqual(r.lectures.map((l) => [l.subject, l.faculty, l.facultyCode, l.kind, l.batch]), [
    ['Advanced Java', 'Prof. Riya Shah', 'RS', 'lecture', ''],
    ['Advanced Java', 'Dr. Kunal Patel', 'kp', 'lecture', ''],
    ['Advanced Java Lab', '', '', 'lab', 'B1'],
    ['UNIX Practical', '', '', 'lab', 'B2'],
    ['Cloud', 'XY', 'XY', 'lecture', ''],
  ]);
});

test('/check looks at one day again and returns corrections and doubts', async () => {
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push(init.body);
    const text = JSON.stringify({
      lectures: [
        { start: '09:00', end: '10:00', subjectCode: 'AP', subject: 'Android Programming', kind: 'lecture', faculty: 'SB' },
        { start: '10:00', end: '11:00', subjectCode: 'PE', subject: 'Prompt Engineering', kind: 'lecture', faculty: 'VP' },
        { day: 'Fri', start: '14:00', end: '16:00', subjectCode: 'AP-LAB', kind: 'lab', faculty: 'MJ/SB' },
      ],
      doubts: [
        { start: '16:00', end: '17:00', note: 'smudged', options: [{ subjectCode: 'IC', faculty: 'SB' }, { free: true }] },
        { start: '17:00', end: '18:00', note: 'only one option', options: [{ subjectCode: 'IC' }] },
      ],
    });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
  };
  const body = {
    image: IMG, mime: 'application/pdf', day: 2,
    lectures: [{ day: 2, start: '10:00', end: '11:00', subject: 'Data Science using Python', faculty: 'VP' }],
    subjectKey: [{ code: 'AP', name: 'Android Programming' }, { code: 'PE', name: 'Prompt Engineering' }, { code: 'AP-LAB', name: 'Android Programming - Practical' }, { code: 'IC', name: 'Indian Constitution' }],
    facultyKey: [{ short: 'SB', full: 'Mr. Smit Bhathgara' }, { short: 'VP', full: 'Mr. Veer Pachchigar' }, { short: 'MJ', full: 'Dr. Mayank Jain' }],
  };
  const r = await worker.fetch(req(body, { path: '/check' }), env);
  assert.equal(r.status, 200);
  const out = await r.json();
  // every item is for Tuesday, whatever the AI wrote; names come from the timetable's lists
  assert.deepEqual(out.lectures.map((l) => [l.day, l.start, l.subject, l.faculty]), [
    [2, '09:00', 'Android Programming', 'Mr. Smit Bhathgara'],
    [2, '10:00', 'Prompt Engineering', 'Mr. Veer Pachchigar'],
    [2, '14:00', 'Android Programming - Practical', ''],
  ]);
  assert.equal(out.doubts.length, 1); // a "doubt" with one option is not a question
  assert.equal(out.doubts[0].options[0].subject, 'Indian Constitution');
  assert.equal(out.doubts[0].options[1], null);
  // the prompt names the day and carries the first reading; the PDF goes to Gemini as a PDF
  assert.match(sent[0], /Look ONLY at the Tuesday row/);
  assert.match(sent[0], /Data Science using Python/);
  assert.match(sent[0], /"mime_type":"application\/pdf"/);
});

test('/check asks the model that did the first reading first', async () => {
  const calls = mockGemini('{"lectures":[{"start":"9:00","end":"10:00","subject":"Java"}],"doubts":[]}');
  await worker.fetch(req({ image: IMG, mime: 'image/jpeg', day: 'Mon', model: 'gemini-3.6-flash', lectures: [] }, { path: '/check' }), env);
  assert.match(calls[0].url, /gemini-3\.6-flash:/); // first in the full group
  const calls2 = mockGemini('{"lectures":[]}');
  await worker.fetch(req({ image: IMG, mime: 'image/jpeg', day: 'Mon', model: 'gemini-3.1-flash-lite', lectures: [] }, { path: '/check' }), env);
  assert.ok(calls2.slice(0, 2).some((c) => /gemini-3\.1-flash-lite:/.test(c.url))); // first in the lite group
  const calls3 = mockGemini('{"lectures":[]}');
  await worker.fetch(req({ image: IMG, mime: 'image/jpeg', day: 'Mon', model: 'evil-model', lectures: [] }, { path: '/check' }), env);
  assert.ok(!calls3.some((c) => /evil/.test(c.url))); // unknown model names are ignored
});

test('the request body to Gemini is valid JSON', async () => {
  const calls = mockGemini('{"lectures":[]}');
  await worker.fetch(req({ image: IMG, mime: 'image/png' }), env);
  const b = JSON.parse(calls[0].init.body);
  assert.equal(b.contents[0].parts[1].inline_data.data, IMG);
  assert.match(b.contents[0].parts[0].text, /cell by cell/);
});

// Answers per model: by name, a status, 'hang' (throws like a timeout), or text to return.
function mockModels(plan) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const model = url.match(/models\/([^:]+):/)[1];
    calls.push({ model, body: JSON.parse(init.body) });
    const p = plan[model] ?? 503;
    if (p === 'hang') throw new Error('TimeoutError');
    if (typeof p === 'number') return new Response('{"error":"x"}', { status: p });
    if (typeof p === 'function') return p(calls.filter((c) => c.model === model).length);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: p }] } }] }), { status: 200 });
  };
  return calls;
}
const ONE = '{"lectures":[{"day":"Mon","start":"9:00","end":"10:00","subject":"Java"}]}';

test('full and lite models start together; a full answer wins', async () => {
  const calls = mockModels({ 'gemini-3.8-flash': ONE.replace('Java', 'Full'), 'gemini-3.5-flash-lite': ONE.replace('Java', 'Lite') });
  const out = await (await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env)).json();
  assert.equal(out.lectures[0].subject, 'Full');
  assert.equal(out.model, 'gemini-3.8-flash');
  assert.deepEqual(calls.map((c) => c.model).slice(0, 2).sort(), ['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
});

test('when every full model is busy, the lite answer is used at once', async () => {
  const calls = mockModels({ 'gemini-3.5-flash-lite': ONE });
  const t = Date.now();
  const r = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).model, 'gemini-3.5-flash-lite');
  assert.ok(Date.now() - t < 5000);
  assert.ok(calls.some((c) => c.model === 'gemini-3.7-flash'));
});

test('a hanging or broken model is skipped for the next one in its group', async () => {
  mockModels({ 'gemini-3.8-flash': 'hang', 'gemini-3.7-flash': '{"isTimetable":true,"lectures":[', 'gemini-3.6-flash': ONE, 'gemini-3.5-flash-lite': 'hang', 'gemini-3.1-flash-lite': 503 });
  const out = await (await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env)).json();
  assert.equal(out.model, 'gemini-3.6-flash');
});

test('all busy gives a friendly 503; a bad key stops each group at once', async () => {
  mockModels({});
  const r = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env);
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /busy/);
  const calls = mockModels({ 'gemini-3.8-flash': 400, 'gemini-3.5-flash-lite': 400 });
  const r2 = await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env);
  assert.equal(r2.status, 502);
  assert.deepEqual(calls.map((c) => c.model).sort(), ['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.8-flash']);
  assert.ok(!(await r2.text()).includes('secret'));
});

test('"not a timetable" is believed', async () => {
  mockModels({ 'gemini-3.8-flash': '{"isTimetable":false,"lectures":[]}' });
  const out = await (await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env)).json();
  assert.equal(out.isTimetable, false);
});

test('full models think at medium, lite models low; refused setting is retried without it', async () => {
  const calls = mockModels({ 'gemini-3.8-flash': (n) => (n === 1 ? new Response('{}', { status: 400 }) : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: ONE }] } }] }), { status: 200 })), 'gemini-3.5-flash-lite': 'hang' });
  await worker.fetch(req({ image: IMG, mime: 'image/jpeg' }), env);
  const full = calls.filter((c) => c.model === 'gemini-3.8-flash');
  assert.deepEqual(full[0].body.generationConfig.thinkingConfig, { thinkingLevel: 'medium' });
  assert.equal(full[1].body.generationConfig.thinkingConfig, undefined);
  assert.deepEqual(calls.find((c) => c.model === 'gemini-3.5-flash-lite').body.generationConfig.thinkingConfig, { thinkingLevel: 'low' });
});

// ---- CORS: only the iPhone web app (Cloudflare Pages) may call from a browser ----
const corsEnv = { GEMINI_API_KEY: 'x' };
const corsReq = (method, origin, path='/read') => new Request('https://w.dev' + path, { method, headers: origin ? { origin } : {} });
test('preflight from web app is allowed', async () => {
  const r = await worker.fetch(corsReq('OPTIONS', 'https://attendance-web.pages.dev'), corsEnv);
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://attendance-web.pages.dev');
  assert.match(r.headers.get('access-control-allow-headers'), /x-app-key/);
});
test('preview and suffixed project addresses are allowed', async () => {
  for (const o of ['https://abc123.attendance-web.pages.dev', 'https://attendance-web-4x2.pages.dev', 'https://attendr.pages.dev', 'https://f00d.attendr.pages.dev', 'http://localhost:8081']) {
    const r = await worker.fetch(corsReq('OPTIONS', o), corsEnv);
    assert.equal(r.status, 204, o);
  }
});
test('other websites get no CORS', async () => {
  for (const o of ['https://evil.com', 'https://attendance-web.pages.dev.evil.com', 'https://xattendance-web.pages.dev', 'https://notattendr.pages.dev', 'https://attendr.pages.dev.evil.com']) {
    const r = await worker.fetch(corsReq('OPTIONS', o), corsEnv);
    assert.equal(r.status, 403, o);
    assert.equal(r.headers.get('access-control-allow-origin'), null);
  }
});
test('normal responses carry CORS for the web app, none for the Android app', async () => {
  const a = await worker.fetch(corsReq('GET', 'https://attendance-web.pages.dev'), corsEnv);
  assert.equal(a.status, 405);
  assert.equal(a.headers.get('access-control-allow-origin'), 'https://attendance-web.pages.dev');
  const b = await worker.fetch(corsReq('GET', ''), corsEnv);
  assert.equal(b.status, 405);
  assert.equal(b.headers.get('access-control-allow-origin'), null);
});
