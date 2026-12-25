// Print, with a preview. Windows' own print window can't show one for an app like this, so the page is turned
// into a PDF (in memory, never a file) and shown in a small window with the printer already picked.
'use strict';
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pickPrinter, printOptions, PAGE } = require('./printers.cjs');

const lastFile = () => path.join(app.getPath('userData'), 'printer.json');
const last = () => {
  try {
    return JSON.parse(fs.readFileSync(lastFile(), 'utf8')).name;
  } catch {
    return null;
  }
};
const remember = (name) => {
  try {
    fs.writeFileSync(lastFile(), JSON.stringify({ name }));
  } catch {
    // it only picks the printer for him next time
  }
};

let open = null; // { view, page, pdf, printers }

function listen(getWindow) {
  ipcMain.handle('print:preview', async (e) => {
    const win = getWindow();
    if (!win || e.sender !== win.webContents) return;
    if (open) return open.view.focus();
    const page = win.webContents;
    const [pdf, printers] = await Promise.all([page.printToPDF({ preferCSSPageSize: true, printBackground: true, landscape: true, pageSize: 'Letter' }), page.getPrintersAsync()]);
    const [w, h] = win.getContentSize();
    const view = new BrowserWindow({
      parent: win,
      modal: true,
      show: false,
      width: Math.min(1120, Math.max(820, w - 80)),
      height: Math.min(900, Math.max(600, h - 40)),
      minimizable: false,
      title: 'Print',
      icon: path.join(__dirname, '..', 'assets', 'icon.ico'),
      autoHideMenuBar: true,
      backgroundColor: nativeTheme.shouldUseDarkColors ? '#16181d' : '#f7f5f0',
      // plugins: the built-in PDF viewer.
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, plugins: true, preload: path.join(__dirname, 'print-preload.cjs') },
    });
    view.removeMenu();
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    view.once('ready-to-show', () => view.show());
    open = { view, page, pdf, printers };
    const closed = new Promise((r) => view.once('closed', r));
    view.loadFile(path.join(__dirname, 'print.html'));
    await closed;
    open = null;
  });

  const mine = (e) => open && e.sender === open.view.webContents;
  ipcMain.handle('print:what', (e) =>
    mine(e) ? { pdf: open.pdf, picked: pickPrinter(open.printers, last()), printers: open.printers.map((p) => ({ name: p.name, label: p.displayName || p.name })) } : null,
  );
  const send = (options) => new Promise((r) => open.page.print(options, (ok, why) => r({ ok, why: why || '' })));
  ipcMain.handle('print:go', async (e, name, copies) => {
    if (!mine(e)) return { ok: false, why: '' };
    const options = printOptions(open.printers, name, copies);
    if (!options) return { ok: false, why: 'no printer' };
    const done = await send(options);
    if (done.ok) {
      remember(name);
      open?.view.close();
    }
    return done;
  });
  // Two-sided, color and the rest: Windows' own window, already turned the right way.
  ipcMain.handle('print:windows', async (e) => {
    if (!mine(e)) return { ok: false, why: '' };
    const done = await send({ ...PAGE, silent: false });
    if (done.ok) open?.view.close();
    return done;
  });
  ipcMain.handle('print:close', (e) => void (mine(e) && open.view.close()));
}

module.exports = { listen };
