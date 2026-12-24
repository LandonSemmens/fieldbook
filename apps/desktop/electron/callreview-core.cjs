// Finds Call Review (his call recorder, a Python program), starts it in the background when it isn't running, and
// talks to it. No Electron in here, so tests can run it with a fake server and a fake "start the program".
//
// The rules (Phase 7):
//   - one server only: we look first, and a start in progress is shared, never repeated;
//   - the secret never leaves this file: the page asks us and we add it;
//   - nothing is named for any one person or PC: the folder is found from the pairing file Call Review writes, a folder
//     he picked, or FIELDBOOK_CALLREVIEW_DIR.
'use strict';
const path = require('node:path');

const DEFAULT_PORT = 8765; // Call Review's own default; only used to notice an older copy that has no Fieldbook door.
const KEY_HEADER = 'X-Fieldbook-Key';
const START_WAIT_MS = 45_000;

/** @param {object} d  the outside world, so a test can stand in for it */
function createCallReview(d) {
  const log = d.log ?? (() => {});
  let link = { kind: 'checking' };
  let starting = null; // the one start in progress
  let child = null;
  let pairing = null;

  const setLink = (l) => (link = l);

  async function readPairing() {
    try {
      const o = JSON.parse(await d.readFile(d.pairingFile()));
      if (Number.isInteger(o.port) && typeof o.secret === 'string' && o.secret.length >= 16) return o;
    } catch {
      // not there yet
    }
    return null;
  }

  async function http(port, p, { method = 'GET', body, secret, timeout = 4000, headers = {} } = {}) {
    const h = { ...headers };
    if (secret) h[KEY_HEADER] = secret;
    if (body !== undefined) {
      h['Content-Type'] = 'application/json';
      h['X-CallReview'] = '1';
    } else if (method !== 'GET') h['X-CallReview'] = '1';
    const res = await d.fetch(`http://127.0.0.1:${port}${p}`, {
      method,
      headers: h,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    let json = null;
    const type = res.headers.get('content-type') ?? '';
    if (type.includes('json')) json = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, json };
  }

  const alive = async (port) => {
    try {
      return (await http(port, '/api/ping', { timeout: 1500 })).ok;
    } catch {
      return false;
    }
  };

  /** Is Call Review up, and does it speak to Fieldbook? 'ready' | 'down' | 'older'. */
  async function probe() {
    pairing = await readPairing();
    if (pairing) {
      try {
        const r = await http(pairing.port, '/api/fb/hello', { secret: pairing.secret, timeout: 2500 });
        if (r.ok) return 'ready';
        // Something answers but isn't ours (or a copy without the door).
        return (await alive(pairing.port)) ? 'older' : 'down';
      } catch {
        // fall through: nobody there
      }
    }
    // No (working) pairing: an old copy may be running on the usual port.
    if (!pairing && (await alive(d.defaultPort ?? DEFAULT_PORT))) return 'older';
    return 'down';
  }

  async function findDir() {
    const candidates = [d.saved?.(), d.env?.FIELDBOOK_CALLREVIEW_DIR, pairing?.appDir].filter(Boolean);
    for (const dir of candidates) if (await d.exists(path.join(dir, 'app.py'))) return dir;
    return null;
  }

  async function pythonFor(dir) {
    const w = (p) => p.replace(/python\.exe$/i, 'pythonw.exe');
    const options = [d.env?.FIELDBOOK_CALLREVIEW_PYTHON, path.join(dir, '.venv', 'Scripts', 'pythonw.exe'), pairing?.python ? w(pairing.python) : null].filter(Boolean);
    for (const p of options) if (await d.exists(p)) return p;
    return 'pythonw'; // whatever Windows finds on its path
  }

  async function startIt() {
    const dir = await findDir();
    if (!dir) return setLink({ kind: 'not-installed' });
    if (!(await d.exists(path.join(dir, 'bridge.py')))) {
      return setLink({ kind: 'failed', why: 'That Call Review folder is an older copy that doesn’t know about Fieldbook yet. Update it, or choose another folder.' });
    }
    setLink({ kind: 'starting' });
    const exe = await pythonFor(dir);
    let exited = null;
    try {
      child = d.spawn(exe, ['app.py', '--no-window'], { cwd: dir });
      child.on?.('exit', (code) => (exited = code ?? 0));
      child.on?.('error', (e) => (exited = e.message || 'error'));
    } catch (e) {
      return setLink({ kind: 'failed', why: `Windows would not run it (${e.message}). Check that Python is installed for Call Review.` });
    }
    const t0 = d.now();
    while (d.now() - t0 < (d.startWait ?? START_WAIT_MS)) {
      await d.sleep(500);
      if ((await probe()) === 'ready') return setLink({ kind: 'ready' });
      // It ended at once, and nothing else came up: report that straight away.
      if (exited !== null && exited !== 0) return setLink({ kind: 'failed', why: 'Call Review stopped as soon as it started. Open its own window once from the Start menu to see why.' });
    }
    return setLink({ kind: 'failed', why: 'Call Review did not answer in time. Try again, or open it from the Start menu once.' });
  }

  /** Look; start only if it really isn't there. Safe to call from anywhere, any number of times. */
  function ensure({ start = true } = {}) {
    if (d.platform !== 'win32') return Promise.resolve(setLink({ kind: 'not-windows' }));
    if (starting) return starting;
    starting = (async () => {
      try {
        const p = await probe();
        if (p === 'ready') return setLink({ kind: 'ready' });
        if (p === 'older') return setLink({ kind: 'older-copy' });
        if (!start) return setLink(link.kind === 'ready' ? { kind: 'stopped' } : link);
        return await startIt();
      } finally {
        starting = null;
      }
    })();
    return starting;
  }

  /** A call to the new routes. Adds the secret; refuses anything outside /api/fb/. */
  async function call(method, p, body) {
    if (!/^\/api\/fb\/[\w\-/.?=&%]*$/.test(p) || p.includes('..')) return { ok: false, status: 400, json: { error: 'not allowed' } };
    if (link.kind !== 'ready' || !pairing) return { ok: false, status: 0, json: null, down: true };
    try {
      const r = await http(pairing.port, p, { method, body, secret: pairing.secret, timeout: method === 'GET' ? 8000 : 30_000 });
      if (r.status === 401) setLink({ kind: 'older-copy' });
      return r;
    } catch (e) {
      log('call failed', p, e.message);
      setLink({ kind: 'stopped' });
      return { ok: false, status: 0, json: null, down: true };
    }
  }

  /** The streaming request for the audio (the glue passes the browser's Range header on). */
  function audioRequest(id, range) {
    if (link.kind !== 'ready' || !pairing || !/^[\w-]{6,60}$/.test(id)) return null;
    return {
      url: `http://127.0.0.1:${pairing.port}/api/fb/calls/${id}/audio`,
      headers: { [KEY_HEADER]: pairing.secret, ...(range ? { Range: range } : {}) },
    };
  }

  /** What the page polls: the link, and (when ready) the live state. One call, so the page stays simple. */
  async function snapshot() {
    if (link.kind === 'ready') {
      const r = await call('GET', '/api/fb/state');
      if (r.ok) return { link, state: r.json };
    }
    if (link.kind === 'stopped') await ensure({ start: false }).catch(() => {});
    return { link, state: null };
  }

  return {
    ensure,
    call,
    snapshot,
    audioRequest,
    link: () => link,
    /** He picked a folder: it must hold Call Review. */
    async useFolder(dir) {
      if (!(await d.exists(path.join(dir, 'app.py')))) return { ok: false, why: 'That folder doesn’t have Call Review in it (no app.py).' };
      d.save?.(dir);
      setLink({ kind: 'checking' });
      return { ok: true };
    },
  };
}

module.exports = { createCallReview, KEY_HEADER, DEFAULT_PORT };
