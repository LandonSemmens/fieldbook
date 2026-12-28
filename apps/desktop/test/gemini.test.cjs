// The AI line: what leaves this PC, what is shown, and what happens when Google says no. No network, made-up people.
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../electron/gemini-core.cjs');
const { make } = require('../electron/gemini.cjs');

const KEY = 'not-a-real-key-just-for-this-test';
const GOOD = 'I hear you, everybody’s busy. It’s quick, and I’ll work around you. Would {day} at {time1} or {time2} be better?';
const answer = (text, status = 200) => ({ status, ok: status < 400, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }) });
const no = (status, reason) => ({ status, ok: false, json: async () => ({ error: { code: status, message: `about ${KEY}`, details: reason ? [{ reason }] : [] } }) });

function pc(replies = []) {
  const p = { file: '', sent: [], t: 1000, replies };
  p.g = make({
    read: () => p.file,
    write: (s) => (p.file = s),
    remove: () => (p.file = ''),
    canLock: () => p.lockable !== false,
    lock: (s) => Buffer.from([...s].reverse().join('')).toString('base64'),
    unlock: (s) => [...Buffer.from(s, 'base64').toString()].reverse().join(''),
    fetch: async (url, o) => {
      p.sent.push({ url, o, body: JSON.parse(o.body) });
      const r = p.replies.shift() ?? answer(GOOD);
      if (r instanceof Error) throw r;
      return typeof r === 'function' ? r(o) : r;
    },
    now: () => p.t,
  });
  return p;
}
const ready = async (replies = []) => {
  const p = pc();
  assert.deepEqual(await p.g.saveKey(KEY), { ok: true });
  p.sent.length = 0;
  p.replies = replies;
  return p;
};

test('names, numbers and addresses are taken out before anything is sent', () => {
  const c = (said, names) => core.clean('time', said, names);
  assert.equal(c('Riley, I don’t have time.', ['Riley Park']), '[name], I don’t have time.');
  assert.equal(c('My wife Teresa’s busy and so am I.', ['Dana Whitfield']), 'My wife [name] busy and so am I.');
  assert.equal(c('Marcus never told me about this.'), '[name] never told me about this.');
  assert.equal(c('Call me at 251-555-0142, I’m busy.'), 'Call me at [number], I’m busy.');
  assert.equal(c('It’s two five one five five five oh one four two, I’m busy.'), 'It’s [number], I’m busy.');
  assert.equal(c('I’m at 114 Maple Street and I’m busy.'), 'I’m at [number] [name] and I’m busy.');
  assert.equal(c('Email dana at example dot com, no time.'), '[email], no time.');
  assert.equal(c('Email me at dana@example.com, no time.'), 'Email me at [email], no time.');
  assert.equal(c('Thursday won’t work, I’m busy.'), 'Thursday won’t work, I’m busy.');
  assert.equal(c('dana is busy', ['Dana Whitfield']), '[name] is busy');
});

test('health, a death, and being asked to stop never leave this PC', () => {
  for (const kind of ['stop', 'hardtime', 'health', 'made up', 'constructor']) assert.equal(core.clean(kind, 'I don’t have time.'), null, kind);
  for (const said of ['I’m diabetic, I don’t have time.', 'I’m at the hospital a lot.', 'My husband died so I’m busy.', 'I had a stroke.', 'I take a lot of medicine.']) assert.equal(core.clean('time', said), null, said);
  assert.equal(core.clean('time', 'Dana 555'), null);
});

test('an answer he should not say is thrown away', () => {
  assert.equal(core.check(GOOD), GOOD);
  assert.equal(core.check(`"${GOOD}"`), GOOD);
  for (const bad of [
    'It’s only $20 a month, so {day} works?', 'I guarantee you will love it. Is {day} good?', 'You’ll be approved, I promise. Does {day} work?', 'This isn’t a sales call, I just want to visit {day}.',
    'The coverage pays out right away. Is {day} good?', 'Would Thursday work better for you?', 'Would {day} at 5:30 work for you?', 'Hi {name}, would {day} work for you?', 'If you love your family you’ll meet me {day}.',
    'This offer expires soon, so is {day} good?', 'It won’t cost you anything. Would {day} work?', 'Ok.', '**Say this:** would {day} work?', 'word '.repeat(60), 'Would {day at {time1} work for you?',
  ]) assert.equal(core.check(bad), null, bad);
});

test('an answer that was cut off or blocked is nothing', () => {
  assert.equal(core.wordsOf({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'Would you' }] } }] }), '');
  assert.equal(core.wordsOf({ promptFeedback: { blockReason: 'SAFETY' } }), '');
  assert.equal(core.wordsOf(null), '');
});

test('nothing is sent until there is a key, or while it is off', async () => {
  const p = pc();
  assert.deepEqual(await p.g.line({ kind: 'time', said: 'I’m busy.' }), { line: null, why: 'off' });
  await p.g.saveKey(KEY);
  p.sent.length = 0;
  assert.equal(p.g.turn(false).on, false);
  assert.equal((await p.g.line({ kind: 'time', said: 'I’m busy.' })).line, null);
  assert.equal(p.sent.length, 0);
  p.g.turn(true);
  assert.equal((await p.g.line({ kind: 'time', said: 'I’m busy.' })).line, GOOD);
  assert.equal(p.sent.length, 1);
});

test('the key is locked on the disk, goes only in the header, and never comes back to the page', async () => {
  const p = pc([no(400, 'API_KEY_INVALID')]);
  const said = await p.g.saveKey(KEY);
  assert.equal(said.ok, false);
  assert.ok(!JSON.stringify(said).includes(KEY));
  assert.equal(p.file, '');
  await p.g.saveKey(` ${KEY} `);
  assert.ok(p.file && !p.file.includes(KEY));
  assert.ok(!JSON.stringify(p.g.status()).includes(KEY));
  for (const s of p.sent) {
    assert.ok(!s.url.includes(KEY) && !s.o.body.includes(KEY));
    assert.equal(s.o.headers['x-goog-api-key'], KEY);
    assert.ok(s.url.startsWith('https://generativelanguage.googleapis.com/'));
  }
  assert.equal(p.g.remove().hasKey, false);
  assert.equal(p.file, '');
});

test('a key is not kept when Windows can’t lock it, or when it is not a key', async () => {
  const p = pc();
  p.lockable = false;
  assert.equal((await p.g.saveKey(KEY)).ok, false);
  p.lockable = true;
  assert.equal((await p.g.saveKey('hello there')).ok, false);
  assert.equal(p.file, '');
  assert.equal(p.sent.length, 0);
});

test('it goes to the next model when the first can’t be used for free', async () => {
  const p = pc([no(404), no(429), answer(GOOD)]);
  assert.equal((await p.g.saveKey(KEY)).ok, true);
  await p.g.line({ kind: 'time', said: 'I’m busy.' });
  assert.ok(p.sent.at(-1).url.includes(core.MODELS[2]));
});

test('over the limit: it rests, says so, and comes back by itself', async () => {
  const p = await ready([no(429)]);
  const ask = () => p.g.line({ kind: 'time', said: 'I’m busy.' });
  assert.equal((await ask()).why, 'limit');
  assert.equal(p.g.status().problem, 'limit');
  assert.equal((await ask()).why, 'limit');
  assert.equal(p.sent.length, 1);
  p.t += 61_000;
  assert.equal(p.g.status().problem, '');
  assert.equal((await ask()).line, GOOD);
});

test('a key that stops working is said once and not tried over and over', async () => {
  const p = await ready([no(403)]);
  await p.g.line({ kind: 'time', said: 'I’m busy.' });
  assert.equal(p.g.status().problem, 'key');
  await p.g.line({ kind: 'time', said: 'I’m busy.' });
  assert.equal(p.sent.length, 1);
});

test('no internet, a slow answer or a bad one is just no AI line', async () => {
  const p = await ready([new Error('offline'), no(503), answer('It’s only $9 a month.')]);
  for (const why of ['later', 'later', 'unfit']) assert.deepEqual(await p.g.line({ kind: 'time', said: 'I’m busy.' }), { line: null, why });
});

test('a newer pushback drops the older question', async () => {
  const waits = (o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('stopped'))));
  const p = await ready([waits, answer(GOOD)]);
  const first = p.g.line({ kind: 'time', said: 'I’m busy.' });
  const second = p.g.line({ kind: 'money', said: 'I’m broke.' });
  assert.equal((await first).line, null);
  assert.equal((await second).line, GOOD);
});
