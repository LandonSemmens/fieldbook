// Claude Code's way in. Claude Code starts apps/desktop/connector/fieldbook-connector.mjs, which
// talks to this app over a private pipe on this PC. Nothing listens on the network. The pipe's name
// and a one-time password change every time Fieldbook opens, and only this Windows account can read them.
// The tools themselves run in the page, on the same live rows he is looking at.
const { ipcMain } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

/** Not under AppData: Claude's own apps can see an old private copy of files there. */
const NOTE = process.env.FIELDBOOK_CONNECTOR_FILE || path.join(os.homedir(), '.fieldbook', 'connector.json');
const MOST = 1024 * 1024;
const WAIT_MS = 60_000;

const waiting = new Map();
let ready = false;

/** Asks the page to run a tool, and gives back its answer. */
function ask(win, tool, args) {
  return new Promise((done, fail) => {
    const id = crypto.randomUUID();
    const timer = setTimeout(() => (waiting.delete(id), fail(new Error('slow'))), WAIT_MS);
    waiting.set(id, (answer) => {
      clearTimeout(timer);
      waiting.delete(id);
      done(answer);
    });
    win.webContents.send('connector:call', { id, tool, args });
  });
}

function sameSecret(a, b) {
  const [x, y] = [a, b].map((s) => crypto.createHash('sha256').update(String(s)).digest());
  return crypto.timingSafeEqual(x, y);
}

function listen(getWindow) {
  const fromPage = (e) => e.sender === getWindow()?.webContents;
  ipcMain.on('connector:ready', (e, on) => {
    if (fromPage(e)) ready = Boolean(on);
  });
  ipcMain.on('connector:answer', (e, { id, answer }) => {
    if (fromPage(e)) waiting.get(id)?.(answer);
  });

  const pipe = `\\\\.\\pipe\\fieldbook-${crypto.randomUUID()}`;
  const secret = crypto.randomBytes(32).toString('base64url');
  const server = net.createServer((socket) => {
    let text = '';
    socket.setEncoding('utf8');
    socket.on('error', () => {});
    socket.on('data', async (part) => {
      text += part;
      if (text.length > MOST) return socket.destroy();
      const end = text.indexOf('\n');
      if (end === -1) return;
      const line = text.slice(0, end);
      text = '';
      socket.pause();
      let reply;
      try {
        const { secret: given, tool, args } = JSON.parse(line);
        if (!sameSecret(given, secret) || typeof tool !== 'string') return socket.destroy();
        const win = getWindow();
        reply = win && ready ? { answer: await ask(win, tool, args ?? {}) } : { problem: 'starting' };
      } catch {
        reply = { problem: 'failed' };
      }
      socket.end(`${JSON.stringify(reply)}\n`);
    });
  });
  server.on('error', (e) => console.error('Claude Code connector:', e.code));
  server.listen(pipe, () => {
    fs.mkdirSync(path.dirname(NOTE), { recursive: true });
    fs.writeFileSync(NOTE, JSON.stringify({ pipe, secret }), { mode: 0o600 });
  });
}

module.exports = { listen };
