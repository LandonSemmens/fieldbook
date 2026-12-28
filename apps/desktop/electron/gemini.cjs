// The AI line under a rebuttal, from Gemini's free version. Off until he puts his own key in, on this PC only.
// The key is locked by Windows (safeStorage), never goes back to the page, and is never written to a log or an error.
// What is sent and which answers are shown is decided in gemini-core.cjs. Any failure means no AI line: the saved
// line is already on the screen.
const core = require('./gemini-core.cjs');

const HOST = 'https://generativelanguage.googleapis.com/v1beta/models';
const WAIT_LINE = 6_000;
const WAIT_KEY = 15_000;
const REST = 60_000;
const REST_MOST = 30 * 60_000;

/** `io` is Windows' part (reading and writing the file, locking, the network, the clock), so tests can stand in for it. */
function make(io) {
  let resting = 0;
  let rest = REST;
  let problem = '';
  let asking = null;

  const read = () => {
    try {
      const v = JSON.parse(io.read() || '{}');
      return { key: typeof v.key === 'string' ? v.key : '', on: v.on !== false, model: core.MODELS.includes(v.model) ? v.model : core.MODELS[0] };
    } catch {
      return { key: '', on: true, model: core.MODELS[0] };
    }
  };
  const write = (v) => io.write(JSON.stringify(v));
  const status = () => {
    const v = read();
    return { hasKey: Boolean(v.key), on: v.on, problem: problem || (io.now() < resting ? 'limit' : '') };
  };

  async function ask(key, model, body, ms, signal) {
    const res = await io.fetch(`${HOST}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      credentials: 'omit',
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms),
    });
    return { status: res.status, ok: res.ok, json: await res.json().catch(() => null) };
  }

  /** Tries the key on a made-up sentence. The fastest model that answers is the one it keeps. */
  async function saveKey(typed) {
    const key = String(typed ?? '').trim();
    if (!/^[\w.-]{20,200}$/.test(key)) return { ok: false, why: 'That doesn’t look like a Gemini key. Copy the whole thing and paste it again.' };
    if (!io.canLock()) return { ok: false, why: 'Windows can’t lock the key on this PC, so it wasn’t saved.' };
    let last = '';
    for (const model of core.MODELS) {
      let r;
      try {
        r = await ask(key, model, core.question(model, 'time', 'I don’t know if I have time.'), WAIT_KEY);
      } catch {
        return { ok: false, why: 'Couldn’t reach Google. Check the internet and try again.' };
      }
      if (r.ok && core.wordsOf(r.json)) {
        write({ key: io.lock(key), on: true, model });
        problem = '';
        resting = 0;
        rest = REST;
        return { ok: true };
      }
      last = r.ok ? 'model' : core.refusal(r.status, r.json);
      if (last === 'key') return { ok: false, why: 'Google said no to that key. A brand new key can take a minute, so wait a bit and try again.' };
    }
    return { ok: false, why: last === 'limit' ? 'The key works, but its free limit is used up for now. Try again later.' : 'Google didn’t answer the way it should. Try again in a minute.' };
  }

  /** One line for what they just said, with its blanks still in it. `line` is null whenever there is nothing good to show. */
  async function line({ kind, said, names } = {}) {
    const none = (why) => ({ line: null, why });
    const v = read();
    if (!v.key || !v.on) return none('off');
    if (problem === 'key') return none('key');
    if (io.now() < resting) return none('limit');
    const words = core.clean(String(kind), said, Array.isArray(names) ? names.filter((n) => typeof n === 'string').slice(0, 40) : []);
    if (!words) return none('private');
    // Only the newest pushback matters.
    asking?.abort();
    const mine = (asking = new AbortController());
    try {
      const r = await ask(io.unlock(v.key), v.model, core.question(v.model, kind, words), WAIT_LINE, mine.signal);
      if (r.ok) {
        rest = REST;
        const good = core.check(core.wordsOf(r.json));
        return good ? { line: good, why: '' } : none('unfit');
      }
      const why = core.refusal(r.status, r.json);
      if (why === 'key') problem = 'key';
      if (why === 'limit') {
        resting = io.now() + rest;
        rest = Math.min(rest * 2, REST_MOST);
      }
      return none(why);
    } catch {
      return none('later');
    } finally {
      if (asking === mine) asking = null;
    }
  }

  return {
    status,
    saveKey,
    line,
    turn: (on) => {
      const v = read();
      if (v.key) write({ ...v, on: on === true });
      return status();
    },
    remove: () => {
      asking?.abort();
      io.remove();
      problem = '';
      resting = 0;
      return status();
    },
  };
}

function listen(file) {
  const { ipcMain, net, safeStorage } = require('electron');
  const fs = require('node:fs');
  const g = make({
    read: () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''),
    write: (text) => fs.writeFileSync(file, text),
    remove: () => fs.rmSync(file, { force: true }),
    canLock: () => safeStorage.isEncryptionAvailable(),
    lock: (s) => safeStorage.encryptString(s).toString('base64'),
    unlock: (s) => safeStorage.decryptString(Buffer.from(s, 'base64')),
    fetch: (url, o) => net.fetch(url, o),
    now: () => Date.now(),
  });
  ipcMain.handle('gemini:status', () => g.status());
  ipcMain.handle('gemini:save-key', (_e, key) => g.saveKey(key));
  ipcMain.handle('gemini:turn', (_e, on) => g.turn(on));
  ipcMain.handle('gemini:remove', () => g.remove());
  ipcMain.handle('gemini:line', (_e, ask) => g.line(ask));
}

module.exports = { make, listen };
