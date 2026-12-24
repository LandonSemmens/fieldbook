// Fieldbook for Windows: a minimal Electron shell (Phase 2).
// Phase 7 adds the Call Review sidecar (the Python server) and its screens.
//
//   npm run start -w @fieldbook/desktop            -> loads dist/index.html (run the build first)
//   FIELDBOOK_DEV_URL=http://localhost:5174 ...    -> loads the Vite dev server
//   ... --snapshot [path.png]                      -> saves a screenshot after load, then quits (used for checks)
const { app, BrowserWindow, ipcMain, nativeTheme, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const backup = require('./backup.cjs');
const connector = require('./connector.cjs');
const consent = require('./consent.cjs');
const sheets = require('./sheets.cjs');

const devUrl = process.env.FIELDBOOK_DEV_URL;
const snapIdx = process.argv.indexOf('--snapshot');
const snapshotPath =
  snapIdx === -1 ? null : process.argv[snapIdx + 1] && !process.argv[snapIdx + 1].startsWith('-') ? process.argv[snapIdx + 1] : 'fieldbook-snapshot.png';

// One copy at a time.
if (!snapshotPath && !app.requestSingleInstanceLock()) {
  app.quit();
}

let win = null;

// Light or dark, kept here too so the window opens in the right color before the page loads.
// Same grounds as --fb-paper in packages/ui/src/fieldbook.css.
const GROUND = { light: '#F7F5F0', dark: '#1B1916' };
const THEMES = ['light', 'dark', 'system'];
const themeFile = () => path.join(app.getPath('userData'), 'theme.json');
const ground = () => (nativeTheme.shouldUseDarkColors ? GROUND.dark : GROUND.light);

function loadTheme() {
  let pref = 'light';
  try {
    const saved = JSON.parse(fs.readFileSync(themeFile(), 'utf8')).theme;
    if (THEMES.includes(saved)) pref = saved;
  } catch {
    // First run: light.
  }
  nativeTheme.themeSource = pref;
}

ipcMain.on('fieldbook:theme', (_e, pref) => {
  if (!THEMES.includes(pref) || pref === nativeTheme.themeSource) return;
  nativeTheme.themeSource = pref;
  win?.setBackgroundColor(ground());
  fs.writeFileSync(themeFile(), JSON.stringify({ theme: pref }));
});

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: ground(),
    title: 'Fieldbook',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  if (!snapshotPath) win.once('ready-to-show', () => win.show());

  // Links open in the real browser; the app window never navigates away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (devUrl && url.startsWith(devUrl)) return;
    e.preventDefault();
  });

  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  if (snapshotPath) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const image = await win.webContents.capturePage();
        fs.writeFileSync(path.resolve(snapshotPath), image.toPNG());
        console.log(`snapshot saved: ${path.resolve(snapshotPath)}`);
        app.quit();
      }, 1500);
    });
    win.webContents.on('did-fail-load', (_e, code, desc) => {
      console.error(`load failed: ${code} ${desc}`);
      app.exit(1);
    });
  }
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(() => {
  sheets.listen();
  if (!snapshotPath) {
    connector.listen(() => win);
    consent.listen();
    backup.listen(() => win, path.join(app.getPath('userData'), 'backups.json'));
  }
  loadTheme();
  createWindow();
});
app.on('window-all-closed', () => app.quit());
