// The one thing the page may ask Windows for: match the title bar to light or dark.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fieldbookShell', {
  setTheme: (pref) => ipcRenderer.send('fieldbook:theme', pref),
});
