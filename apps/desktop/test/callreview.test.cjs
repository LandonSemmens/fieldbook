// The Call Review finder, with a pretend server and a pretend "start the program". No real Call Review, no real calls.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');
const { createCallReview, KEY_HEADER } = require('../electron/callreview-core.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fieldbook-cr-test-'));
after(() => fs.rmSync(root, { recursive: true, force: true }));
const SECRET = 'a'.repeat(32);

/** A server that looks like Call Review's: /api/ping for everyone, /api/fb/* only with the secret. */
function fakeServer({ bridge = true, port = 0 } = {}) {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push({ url: req.url, key: req.headers[KEY_HEADER.toLowerCase()], range: req.headers.range, method: req.method });
    const json = (code, o) => (res.writeHead(code, { 'Content-Type': 'application/json' }), res.end(JSON.stringify(o)));
    if (req.url === '/api/ping') return json(200, { ok: true });
    if (!bridge || !req.url.startsWith('/api/fb/')) return json(404, { error: 'no' });
    if (req.headers[KEY_HEADER.toLowerCase()] !== SECRET) return json(401, { error: 'key' });
    if (req.url === '/api/fb/hello') return json(200, { app: 'callreview', bridge: 1 });
    if (req.url === '/api/fb/state') return json(200, { recording: null, policy: 'on' });
    return json(200, { path: req.url });
  });
  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () => resolve({ server, seen, port: server.address().port, close: () => new Promise((r) => (server.closeAllConnections(), server.close(r))) })),
  );
}

/** The outside world for createCallReview, in a folder of its own. */
function world(name, over = {}) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  const pairing = path.join(dir, 'pairing.json');
  let saved;
  const spawns = [];
  const w = {
    platform: 'win32',
    env: {},
    pairingFile: () => pairing,
    readFile: (p) => fs.promises.readFile(p, 'utf8'),
    exists: (p) => fs.promises.access(p).then(() => true, () => false),
    fetch: (...a) => fetch(...a),
    spawn: (exe, args, o) => (spawns.push({ exe, args, cwd: o.cwd }), { on() {} }),
    sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 20))),
    now: () => Date.now(),
    saved: () => saved,
    save: (d) => (saved = d),
    defaultPort: 1, // nothing listens there
    startWait: 1500,
    ...over,
  };
  const program = (bridge = true) => {
    const appDir = path.join(dir, 'CallReview');
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, 'app.py'), '');
    if (bridge) fs.writeFileSync(path.join(appDir, 'bridge.py'), '');
    return appDir;
  };
  const pair = (port, extra = {}) => fs.writeFileSync(pairing, JSON.stringify({ bridge: 1, port, secret: SECRET, pid: 1, ...extra }));
  return { w, spawns, program, pair, pairing, setSaved: (d) => (saved = d) };
}

test('a running Call Review is found and used; a second one is never started', async () => {
  const s = await fakeServer();
  const x = world('running');
  x.pair(s.port);
  const cr = createCallReview(x.w);
  assert.deepEqual(await cr.ensure(), { kind: 'ready' });
  assert.deepEqual(x.spawns, []);
  await s.close();
});

test('no folder and nothing running: says it isn’t set up, starts nothing', async () => {
  const x = world('nothing');
  const cr = createCallReview(x.w);
  assert.deepEqual(await cr.ensure(), { kind: 'not-installed' });
  assert.deepEqual(x.spawns, []);
  assert.equal((await cr.useFolder(path.join(root, 'empty'))).ok, false);
});

test('starts it in the background when it isn’t running, once, however many ask at the same time', async () => {
  const x = world('start');
  const appDir = x.program();
  x.setSaved(appDir);
  let s;
  x.w.spawn = (exe, args, o) => {
    x.spawns.push({ exe, args, cwd: o.cwd });
    fakeServer().then((made) => ((s = made), x.pair(made.port)));
    return { on() {} };
  };
  const cr = createCallReview(x.w);
  const [a, b, c] = await Promise.all([cr.ensure(), cr.ensure(), cr.ensure()]);
  assert.deepEqual([a, b, c], [{ kind: 'ready' }, { kind: 'ready' }, { kind: 'ready' }]);
  assert.equal(x.spawns.length, 1);
  assert.deepEqual(x.spawns[0].args, ['app.py', '--no-window']);
  assert.equal(x.spawns[0].cwd, appDir);
  // Asking again while it is up finds it and starts nothing.
  await cr.ensure();
  assert.equal(x.spawns.length, 1);
  await s.close();
});

test('the folder comes from the environment too, never from a name in the code', async () => {
  const x = world('env');
  x.w.env = { FIELDBOOK_CALLREVIEW_DIR: x.program() };
  const cr = createCallReview(x.w);
  await cr.ensure();
  assert.equal(x.spawns.length, 1);
  assert.equal(x.spawns[0].cwd, x.w.env.FIELDBOOK_CALLREVIEW_DIR);
});

test('an older Call Review folder is named plainly and not started', async () => {
  const x = world('old-folder');
  x.setSaved(x.program(false));
  const link = await createCallReview(x.w).ensure();
  assert.equal(link.kind, 'failed');
  assert.match(link.why, /older copy/);
  assert.deepEqual(x.spawns, []);
});

test('an old Call Review already running (no Fieldbook door) is reported, and a second is not started', async () => {
  const old = await fakeServer({ bridge: false });
  const x = world('old-running', { defaultPort: old.port });
  x.setSaved(x.program());
  const link = await createCallReview(x.w).ensure();
  assert.deepEqual(link, { kind: 'older-copy' });
  assert.deepEqual(x.spawns, []);
  await old.close();
});

test('a program that stops the moment it starts is reported at once, not after a long wait', async () => {
  const x = world('quits');
  x.setSaved(x.program());
  x.w.spawn = (exe, args, o) => {
    x.spawns.push({ exe });
    return { on: (ev, f) => ev === 'exit' && setTimeout(() => f(1), 10) };
  };
  x.w.startWait = 20_000;
  const t0 = Date.now();
  const link = await createCallReview(x.w).ensure();
  assert.equal(link.kind, 'failed');
  assert.ok(Date.now() - t0 < 5000);
});

test('one that never answers ends as “would not start”, with words he can act on', async () => {
  const x = world('silent');
  x.setSaved(x.program());
  x.w.startWait = 300;
  const link = await createCallReview(x.w).ensure();
  assert.equal(link.kind, 'failed');
  assert.match(link.why, /Try again/);
});

test('the secret is added here, and only the new routes can be asked for', async () => {
  const s = await fakeServer();
  const x = world('secret');
  x.pair(s.port);
  const cr = createCallReview(x.w);
  await cr.ensure();
  const r = await cr.call('GET', '/api/fb/calls?q=dana');
  assert.equal(r.ok, true);
  assert.equal(s.seen.at(-1).key, SECRET);
  for (const bad of ['/api/calls', '/api/fb/../calls', 'http://evil/api/fb/x', '/api/fb/calls\r\nX: y']) assert.equal((await cr.call('GET', bad)).status, 400);
  assert.equal(JSON.stringify(cr.link()).includes(SECRET), false);
  assert.equal(JSON.stringify(await cr.snapshot()).includes(SECRET), false);
  await s.close();
});

test('the server stopping mid-use shows as stopped, and comes back when it is started again', async () => {
  const s = await fakeServer();
  const x = world('stops');
  x.pair(s.port);
  const cr = createCallReview(x.w);
  await cr.ensure();
  await s.close();
  const down = await cr.call('GET', '/api/fb/state');
  assert.equal(down.down, true);
  assert.deepEqual(cr.link(), { kind: 'stopped' });
  assert.deepEqual((await cr.snapshot()).link, { kind: 'stopped' });
  const again = await fakeServer();
  x.pair(again.port);
  assert.deepEqual(await cr.ensure(), { kind: 'ready' });
  assert.equal(x.spawns.length, 0); // it came back by itself: nothing for us to start
  await again.close();
});

test('the audio request carries the key and the browser’s Range, and refuses a bad name', async () => {
  const s = await fakeServer();
  const x = world('audio');
  x.pair(s.port);
  const cr = createCallReview(x.w);
  assert.equal(cr.audioRequest('2026-12-24_160800', null), null); // not ready yet
  await cr.ensure();
  const a = cr.audioRequest('2026-12-24_160800', 'bytes=100-');
  assert.equal(a.url, `http://127.0.0.1:${s.port}/api/fb/calls/2026-12-24_160800/audio`);
  assert.equal(a.headers.Range, 'bytes=100-');
  assert.equal(a.headers[KEY_HEADER], SECRET);
  assert.equal(cr.audioRequest('../../etc', null), null);
  await s.close();
});

test('not on Windows: nothing is started', async () => {
  const x = world('mac', { platform: 'darwin' });
  assert.deepEqual(await createCallReview(x.w).ensure(), { kind: 'not-windows' });
  assert.deepEqual(x.spawns, []);
});
