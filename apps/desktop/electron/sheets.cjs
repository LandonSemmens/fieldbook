// Taking a day sheet to Claude, Gemini or ChatGPT on Windows: the clipboard, the save box,
// and three fixed links. The page can't pass an address of its own.
const { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const PAGES = { claude: 'https://claude.ai/new', gemini: 'https://gemini.google.com/app', chatgpt: 'https://chatgpt.com/' };

function listen() {
  ipcMain.handle('sheets:copy-text', (_e, text) => clipboard.writeText(String(text)));
  ipcMain.handle('sheets:copy-photo', (_e, png) => clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]));
  ipcMain.handle('sheets:save-photo', async (e, jpeg) => {
    const { canceled, filePath } = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
      title: 'Save the day sheet photo',
      defaultPath: path.join(app.getPath('pictures'), 'day-sheet.jpg'),
      filters: [{ name: 'Photo', extensions: ['jpg'] }],
    });
    if (!canceled && filePath) await fs.writeFile(filePath, Buffer.from(jpeg));
  });
  ipcMain.handle('sheets:open', (_e, name, question) => {
    // Claude's own Windows app takes the question in its link (support.claude.com/en/articles/14729294).
    if (name === 'claude-app') return shell.openExternal(`claude://claude.ai/new?q=${encodeURIComponent(String(question))}`);
    if (!Object.hasOwn(PAGES, name)) throw new Error('Unknown page.');
    return shell.openExternal(PAGES[name]);
  });
  ipcMain.handle('sheets:paste', () => clipboard.readText());
}

module.exports = { listen };
