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
// Nightly copies of his own data (backup.cjs). `practice` is the made-up data's own folder.
const backups = {
  where: (practice) => ipcRenderer.invoke('backup:where', practice),
  choose: (practice) => ipcRenderer.invoke('backup:choose', practice),
  list: (practice) => ipcRenderer.invoke('backup:list', practice),
  save: (practice, name, text) => ipcRenderer.invoke('backup:save', practice, name, text),
  read: (practice, name) => ipcRenderer.invoke('backup:read', practice, name),
  drop: (practice, names) => ipcRenderer.invoke('backup:drop', practice, names),
};

// A new page, after signing out for one, starts with Claude Code shut out until its rows are there.
ipcRenderer.send('connector:ready', false);
// Call Review (callreview.cjs): the page asks, the app adds the secret. The page never sees the secret or the port.
const callReview = {
  snapshot: () => ipcRenderer.invoke('callreview:snapshot'),
  ensure: () => ipcRenderer.invoke('callreview:ensure'),
  call: (method, path, body) => ipcRenderer.invoke('callreview:call', method, path, body),
  chooseFolder: () => ipcRenderer.invoke('callreview:choose-folder'),
  pickCopy: () => ipcRenderer.invoke('callreview:pick-copy'),
  dial: (phone) => ipcRenderer.invoke('callreview:dial', phone),
  audioUrl: (id) => ipcRenderer.invoke('callreview:audio-url', id),
};

// The AI line under a rebuttal (gemini.cjs). The key goes in and never comes back out.
const gemini = {
  status: () => ipcRenderer.invoke('gemini:status'),
  saveKey: (key) => ipcRenderer.invoke('gemini:save-key', key),
  turn: (on) => ipcRenderer.invoke('gemini:turn', on),
  remove: () => ipcRenderer.invoke('gemini:remove'),
  line: (ask) => ipcRenderer.invoke('gemini:line', ask),
};

// The Windows app's own options (main.cjs): a tray icon and starting with Windows, both off until he turns them on.
const prefs = {
  get: () => ipcRenderer.invoke('shell:prefs'),
  set: (key, value) => ipcRenderer.invoke('shell:set-pref', key, value),
};

// The day sheet, shown the way it will print (print.cjs). Answers when he has printed or closed it.
const print = () => ipcRenderer.invoke('print:preview');

contextBridge.exposeInMainWorld('fieldbookShell', {
  setTheme: (pref) => ipcRenderer.send('fieldbook:theme', pref),
  sheets,
  connector,
  find,
  backups,
  callReview,
  gemini,
  prefs,
  print,
});
