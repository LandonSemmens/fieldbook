// The preview window's own small script. The page has none: this fills it in.
const { ipcRenderer } = require('electron');

window.addEventListener('DOMContentLoaded', async () => {
  const el = (id) => document.getElementById(id);
  const what = await ipcRenderer.invoke('print:what');
  if (!what) return;
  el('pages').src = `${URL.createObjectURL(new Blob([what.pdf], { type: 'application/pdf' }))}#toolbar=0&navpanes=0&view=FitH`;
  for (const p of what.printers) el('printer').add(new Option(p.label, p.name, false, p.name === what.picked));
  const go = el('go');
  const say = (text) => (el('say').textContent = text);
  if (what.printers.length) go.disabled = false;
  else say('Windows has no printer set up. Add one in Windows Settings, Printers.');
  go.focus();

  const run = async (ask, busy) => {
    if (go.disabled) return;
    go.disabled = true;
    say(busy);
    const r = await ask().catch(() => ({ ok: false, why: '' }));
    go.disabled = false; // it closes by itself when it worked
    say(r.ok || /cancel/i.test(r.why) ? '' : 'It didn’t print. Check that the printer is on, or pick another one.');
  };
  el('bar').addEventListener('submit', (e) => {
    e.preventDefault();
    run(() => ipcRenderer.invoke('print:go', el('printer').value, el('copies').value), 'Sending it to the printer…');
  });
  el('more').addEventListener('click', () => run(() => ipcRenderer.invoke('print:windows'), ''));
  const close = () => ipcRenderer.invoke('print:close');
  el('close').addEventListener('click', close);
  window.addEventListener('keydown', (e) => e.key === 'Escape' && close());
});
