// The Windows app's own small choices: where its window was, and the two options that start OFF
// (a tray icon, and starting with Windows). Kept as a small file in the app's own data folder.
'use strict';

const DEFAULTS = { tray: false, startWithWindows: false };
const MIN = { width: 1024, height: 700 };

/** The window box to open with: the saved one if it is still on a screen that exists, else the default. */
function fitBounds(saved, displays, fallback = { width: 1440, height: 960 }) {
  const ok = (n) => Number.isFinite(n);
  if (!saved || ![saved.x, saved.y, saved.width, saved.height].every(ok)) return fallback;
  const w = Math.max(MIN.width, Math.round(saved.width));
  const h = Math.max(MIN.height, Math.round(saved.height));
  const centre = { x: saved.x + w / 2, y: saved.y + 40 };
  // The window must be visible somewhere: its top middle on a screen.
  const on = displays.find((d) => centre.x >= d.x && centre.x < d.x + d.width && centre.y >= d.y && centre.y < d.y + d.height);
  if (!on) return fallback;
  return { x: Math.round(saved.x), y: Math.round(saved.y), width: Math.min(w, on.width), height: Math.min(h, on.height) };
}

/** Prefs from a file's text. Anything wrong or missing is "off". */
function readPrefs(text) {
  let o = {};
  try {
    o = JSON.parse(text);
  } catch {
    // first run
  }
  return { tray: o?.tray === true, startWithWindows: o?.startWithWindows === true };
}

function readWindow(text) {
  try {
    const o = JSON.parse(text);
    return { bounds: o.bounds ?? null, maximized: o.maximized === true };
  } catch {
    return { bounds: null, maximized: false };
  }
}

module.exports = { DEFAULTS, fitBounds, readPrefs, readWindow };
