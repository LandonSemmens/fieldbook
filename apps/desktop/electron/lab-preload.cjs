const { contextBridge, ipcRenderer } = require('electron');

// The same block is in preload.cjs: a sandboxed preload can't load another file.
const sheets = {
  copyText: (text) => ipcRenderer.invoke('sheets:copy-text', text),
  copyPhoto: (png) => ipcRenderer.invoke('sheets:copy-photo', png),
  savePhoto: (jpeg) => ipcRenderer.invoke('sheets:save-photo', jpeg),
  open: (app, question) => ipcRenderer.invoke('sheets:open', app, question),
  paste: () => ipcRenderer.invoke('sheets:paste'),
};

contextBridge.exposeInMainWorld('lab', {
  sheets,
  scoreOnly: () => ipcRenderer.invoke('lab:score-only'),
  files: () => ipcRenderer.invoke('lab:files'),
  photo: (name) => ipcRenderer.invoke('lab:photo', name),
  load: (name) => ipcRenderer.invoke('lab:load', name),
  save: (name, value) => ipcRenderer.invoke('lab:save', name, value),
  say: (line) => ipcRenderer.send('lab:say', line),
  done: () => ipcRenderer.send('lab:done'),
});
