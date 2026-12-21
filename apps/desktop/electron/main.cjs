// Fieldbook for Windows: a minimal Electron shell (Phase 2).
// Phase 7 adds the Call Review sidecar (the Python server) and its screens.
//
//   npm run start -w @fieldbook/desktop            -> loads dist/index.html (run the build first)
//   FIELDBOOK_DEV_URL=http://localhost:5174 ...    -> loads the Vite dev server
//   ... --snapshot [path.png]                      -> saves a screenshot after load, then quits (used for checks)
const { app, BrowserWindow, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const devUrl = process.env.FIELDBOOK_DEV_URL;
const snapIdx = process.argv.indexOf('--snapshot');
const snapshotPath =
  snapIdx === -1 ? null : process.argv[snapIdx + 1] && !process.argv[snapIdx + 1].startsWith('-') ? process.argv[snapIdx + 1] : 'fieldbook-snapshot.png';

// One copy at a time.
if (!snapshotPath && !app.requestSingleInstanceLock()) {
  app.quit();
}

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1024,
    minHeight: 700,
    show: !snapshotPath,
    backgroundColor: '#F7F5F0',
    title: 'Fieldbook',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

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

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
