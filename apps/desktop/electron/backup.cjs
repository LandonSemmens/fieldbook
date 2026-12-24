// Nightly copies of an agent's own data, as files on this PC. The page decides when and what
// (packages/ui/src/device.ts); this only keeps them, in a folder he picks. The page can't name
// a path of its own, and can only touch files with a backup's name.
const { BrowserWindow, dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const NAME = /^fieldbook-backup-\d{4}-\d{2}-\d{2}\.json$/;
/** Made-up data goes in here, so it never mixes with the real copies. */
const PRACTICE = 'Practice';
const DEFAULT = path.join(os.homedir(), 'Fieldbook Backups');

/** Client data must never end up in a code folder, where it could be sent to GitHub. */
function inRepo(folder) {
  for (let at = path.resolve(folder); ; at = path.dirname(at)) {
    if (existsSync(path.join(at, '.git'))) return true;
    if (at === path.dirname(at)) return false;
  }
}

/** The name of the cloud drive a folder is in, or null. */
function cloud(folder, env = process.env) {
  // Windows paths wherever this runs: the tests also run on the build Mac.
  const full = path.win32.resolve(folder).toLowerCase();
  const under = (root) => root && (full === root.toLowerCase() || full.startsWith(`${root.toLowerCase()}\\`));
  if ([env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].some(under)) return 'OneDrive';
  const parts = full.split(/[\\/]/);
  for (const [word, name] of [['onedrive', 'OneDrive'], ['dropbox', 'Dropbox'], ['google drive', 'Google Drive'], ['my drive', 'Google Drive'], ['iclouddrive', 'iCloud Drive']])
    if (parts.some((p) => p === word || p.startsWith(`${word} -`))) return name;
  return null;
}

const describe = (folder) => {
  const name = cloud(folder);
  return { path: folder, ...(name ? { note: `This folder is in ${name}, so every copy also goes to your ${name} account on the internet. A folder outside it keeps them on this PC only.` } : {}) };
};

/** The place itself, apart from Electron, so it can be tested. */
function keeper(noteFile, fallback = DEFAULT) {
  const folder = () => {
    try {
      const saved = JSON.parse(readFileSync(noteFile, 'utf8')).folder;
      if (typeof saved === 'string' && path.isAbsolute(saved)) return saved;
    } catch {
      // Never picked one.
    }
    return fallback;
  };
  const inside = (practice) => (practice ? path.join(folder(), PRACTICE) : folder());
  const file = (practice, name) => {
    if (!NAME.test(String(name))) throw new Error('Not a backup file.');
    return path.join(inside(practice), name);
  };
  return {
    where: (practice) => describe(inside(practice)),
    use(next) {
      if (inRepo(next)) throw new Error('That folder is part of a code project, so your clients could end up online. Pick another one.');
      writeFileSync(noteFile, JSON.stringify({ folder: next }));
    },
    async list(practice) {
      const names = await fs.readdir(inside(practice)).catch(() => []);
      return names.filter((n) => NAME.test(n));
    },
    async save(practice, name, text) {
      const to = file(practice, name);
      if (inRepo(folder())) throw new Error('The backup folder is part of a code project, so nothing was saved. Pick another folder.');
      await fs.mkdir(path.dirname(to), { recursive: true });
      // Written beside it first: a PC that turns off halfway never leaves a broken copy in place of a good one.
      await fs.writeFile(`${to}.part`, String(text), { mode: 0o600 });
      await fs.rename(`${to}.part`, to);
    },
    read: (practice, name) => fs.readFile(file(practice, name), 'utf8'),
    async drop(practice, names) {
      for (const n of names) await fs.rm(file(practice, n), { force: true });
    },
  };
}

function listen(getWindow, noteFile) {
  const place = keeper(noteFile);
  const on = (channel, work) =>
    ipcMain.handle(`backup:${channel}`, async (e, ...args) => {
      if (e.sender !== getWindow()?.webContents) throw new Error('No.');
      // Electron wraps a thrown message in its own words, so the sentence goes back as a value.
      try {
        return { ok: await work(...args) };
      } catch (err) {
        return { problem: err?.code ? 'Windows wouldn’t let Fieldbook use that folder. Check it’s still there, or pick another.' : err.message };
      }
    });
  on('where', place.where);
  on('list', place.list);
  on('save', place.save);
  on('read', place.read);
  on('drop', place.drop);
  on('choose', async (practice) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(getWindow().webContents), {
      title: 'Where to keep your backups',
      buttonLabel: 'Keep them here',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (canceled || !filePaths[0]) return null;
    place.use(filePaths[0]);
    return place.where(practice);
  });
}

module.exports = { listen, keeper, cloud, inRepo };
