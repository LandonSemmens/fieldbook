// What the page may ask Windows for: match the title bar to light or dark, and take a day sheet to Claude or Gemini.
const { contextBridge, ipcRenderer } = require('electron');

// The same block is in lab-preload.cjs: a sandboxed preload can't load another file.
const sheets = {
  copyText: (text) => ipcRenderer.invoke('sheets:copy-text', text),
  copyPhoto: (png) => ipcRenderer.invoke('sheets:copy-photo', png),
  savePhoto: (jpeg) => ipcRenderer.invoke('sheets:save-photo', jpeg),
  open: (app, question) => ipcRenderer.invoke('sheets:open', app, question),
  paste: () => ipcRenderer.invoke('sheets:paste'),
};

contextBridge.exposeInMainWorld('fieldbookShell', {
  setTheme: (pref) => ipcRenderer.send('fieldbook:theme', pref),
  sheets,
});
