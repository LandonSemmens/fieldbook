// The accuracy test for day sheet photos. Only for this PC. Build first (npm run build:desktop).
//
//   npm run lab -w @fieldbook/desktop              -> the window: check the answers, get the readings, see the scores
//   npm run lab -w @fieldbook/desktop -- --score   -> scores every saved reading in the terminal, then quits
//
// Real sheets, answers, readings and scores stay in ~/FieldbookData/test-sheets.
// The terminal only ever shows numbers: no names, addresses or phone numbers.
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sheets = require('./sheets.cjs');

const root = process.env.FIELDBOOK_SHEETS || path.join(os.homedir(), 'FieldbookData', 'test-sheets');
const scoreOnly = process.argv.includes('--score');

const safe = (name) => {
  if (!/^[\w.-]+$/.test(name) || name.includes('..')) throw new Error('Bad file name.');
  return path.join(root, name);
};
ipcMain.handle('lab:score-only', () => scoreOnly);
ipcMain.handle('lab:files', () => fs.readdirSync(root));
ipcMain.handle('lab:photo', (_e, name) => fs.readFileSync(safe(name)));
ipcMain.handle('lab:load', (_e, name) => (fs.existsSync(safe(name)) ? JSON.parse(fs.readFileSync(safe(name), 'utf8')) : null));
ipcMain.handle('lab:save', (_e, name, value) => fs.writeFileSync(safe(name), JSON.stringify(value, null, 2)));
ipcMain.on('lab:say', (_e, line) => console.log(line));
ipcMain.on('lab:done', () => app.quit());

app.setPath('userData', path.join(app.getPath('appData'), 'FieldbookLab'));
app.whenReady().then(() => {
  sheets.listen();
  const win = new BrowserWindow({
    width: 1280,
    height: 940,
    show: !scoreOnly,
    title: 'Fieldbook: sheet reading test',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'lab-preload.cjs') },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error') console.error('page error:', e.message.slice(0, 200));
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'lab.html'));
});
app.on('window-all-closed', () => app.quit());
