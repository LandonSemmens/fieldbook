// Call Review inside the Windows app: the glue between the page and callreview-core.cjs.
// The page never sees the secret or the port. It asks here, and here adds the secret.
'use strict';
const { app, dialog, ipcMain, protocol, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCallReview } = require('./callreview-core.cjs');

// The audio player asks for fieldbook-audio://call/<id>; this has to be declared before the app is ready.
// fieldbook-audio is registered in main.cjs with the page's own scheme: Electron takes only one such call.

const pairingFile = () => process.env.CALLREVIEW_BRIDGE_FILE || path.join(os.homedir(), '.fieldbook', 'callreview-bridge.json');
const settingsFile = () => path.join(app.getPath('userData'), 'callreview.json');
const readSettings = () => {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    return {};
  }
};

const cr = createCallReview({
  platform: process.platform,
  env: process.env,
  pairingFile,
  readFile: (p) => fs.promises.readFile(p, 'utf8'),
  exists: (p) => fs.promises.access(p).then(() => true, () => false),
  fetch: (...a) => fetch(...a),
  spawn: (exe, args, o) => {
    // No window, no console, and it keeps running if Fieldbook closes (it stops itself when idle).
    const c = spawn(exe, args, { ...o, detached: true, stdio: 'ignore', windowsHide: true });
    c.unref();
    return c;
  },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => Date.now(),
  saved: () => readSettings().appDir,
  save: (dir) => fs.writeFileSync(settingsFile(), JSON.stringify({ ...readSettings(), appDir: dir })),
  log: (...a) => console.log('[callreview]', ...a),
});

/** Digits only, so a phone number can never carry anything else into the link Windows opens. */
const telLink = (phone) => {
  const digits = String(phone ?? '').replace(/[^\d+]/g, '');
  const n = digits.replace(/^\+?1?/, '');
  return /^\d{10}$/.test(n) ? `tel:+1${n}` : null;
};

function listen(getWindow) {
  // The audio, streamed from the server with the browser's Range header so the playhead can jump.
  protocol.handle('fieldbook-audio', async (req) => {
    const id = decodeURIComponent(new URL(req.url).pathname.replace(/^\//, ''));
    const r = cr.audioRequest(id, req.headers.get('range'));
    if (!r) return new Response('Call Review is not ready', { status: 503 });
    try {
      return await fetch(r.url, { headers: r.headers });
    } catch {
      return new Response('Call Review stopped', { status: 503 });
    }
  });

  ipcMain.handle('callreview:snapshot', () => cr.snapshot());
  ipcMain.handle('callreview:ensure', async () => (await cr.ensure(), cr.snapshot()));
  ipcMain.handle('callreview:call', (_e, method, p, body) => {
    if (method !== 'GET' && method !== 'POST') return { ok: false, status: 400, json: null };
    return cr.call(method, String(p), body);
  });
  ipcMain.handle('callreview:choose-folder', async () => {
    const win = getWindow();
    const r = await dialog.showOpenDialog(win, { title: 'Choose the Call Review folder', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, why: '' };
    const used = await cr.useFolder(r.filePaths[0]);
    if (used.ok) await cr.ensure();
    return used;
  });
  // Where a second copy of his recordings goes (a USB drive). Windows' own folder window picks it; Call Review checks it.
  ipcMain.handle('callreview:pick-copy', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { title: 'Pick a USB drive or a folder on it', buttonLabel: 'Copy my calls here', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return cr.call('POST', '/api/fb/copy', { dir: r.filePaths[0] });
  });
  // Opens whatever handles phone links (Phone Link, once he has set it as the default).
  ipcMain.handle('callreview:dial', async (_e, phone) => {
    const url = telLink(phone);
    if (!url) return false;
    await shell.openExternal(url);
    return true;
  });
  ipcMain.handle('callreview:audio-url', (_e, id) => (/^[\w-]{6,60}$/.test(String(id)) ? `fieldbook-audio://call/${id}` : null));
}

/** Look for Call Review as the app opens, and start it if it isn't running. Nothing waits on this. */
function startInBackground() {
  cr.ensure().catch(() => {});
}

module.exports = { listen, startInBackground, telLink, cr };
