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

// Claude Code's calls (connector.cjs). The page runs each one and sends back the answer.
const connector = {
  answer: (run) => {
    const on = async (_e, { id, tool, args }) => {
      let answer;
      try {
        answer = await run(tool, args);
      } catch {
        answer = undefined;
      }
      ipcRenderer.send('connector:answer', { id, answer });
    };
    ipcRenderer.on('connector:call', on);
    ipcRenderer.send('connector:ready', true);
    return () => {
      ipcRenderer.removeListener('connector:call', on);
      ipcRenderer.send('connector:ready', false);
    };
  },
};

// Where an address is on the map (find.cjs).
const find = { address: (line) => ipcRenderer.invoke('find:address', line) };

contextBridge.exposeInMainWorld('fieldbookShell', {
  setTheme: (pref) => ipcRenderer.send('fieldbook:theme', pref),
  sheets,
  connector,
  find,
});
