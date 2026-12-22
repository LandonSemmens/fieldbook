/**
 * Light, Dark, or match the device. Saved on this device only (not synced):
 * the phone in the sun and the PC at night can differ. Light is the default.
 * public/theme.js applies the saved choice before the first paint.
 */
import { useSyncExternalStore } from 'react';

export type ThemePref = 'light' | 'dark' | 'system';

const KEY = 'fieldbook.theme';
const isPref = (v: unknown): v is ThemePref => v === 'light' || v === 'dark' || v === 'system';
const deviceDark = matchMedia('(prefers-color-scheme: dark)');

function read(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return isPref(v) ? v : 'light';
  } catch {
    return 'light';
  }
}

let pref = read();
const listeners = new Set<() => void>();
let tellShell: ((pref: ThemePref) => void) | null = null;

function paint() {
  const dark = pref === 'dark' || (pref === 'system' && deviceDark.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

deviceDark.addEventListener('change', paint);

export function setTheme(next: ThemePref) {
  pref = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* storage blocked: the choice lasts until the app closes */
  }
  paint();
  tellShell?.(next);
  for (const l of listeners) l();
}

/** The iPhone and Windows shells color their own frame (status bar, title bar) and the widgets to match. */
export function connectShell(fn: (pref: ThemePref) => void) {
  tellShell = fn;
  fn(pref);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useTheme = (): ThemePref => useSyncExternalStore(subscribe, () => pref);
