/**
 * Light, Dark, or match the device. Saved on this device only (not synced):
 * the phone in the sun and the PC at night can differ. Light is the default.
 * public/theme.js applies the saved choice before the first paint.
 */
import { useSyncExternalStore } from 'react';

export type ThemePref = 'light' | 'dark' | 'system';

const KEY = 'fieldbook.theme';
const isPref = (v: unknown): v is ThemePref => v === 'light' || v === 'dark' || v === 'system';
/** Tests have no screen to ask. */
const deviceDark: Pick<MediaQueryList, 'matches' | 'addEventListener'> = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : { matches: false, addEventListener() {} };

function read(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return isPref(v) ? v : 'light';
  } catch {
    return 'light';
  }
}

/** His style (Settings, Look). Navy is dark whatever this device's choice is. Kept here too, so the app opens in it. */
const STYLE_KEY = 'fieldbook.style';
function readStyle(): string {
  try {
    return localStorage.getItem(STYLE_KEY) ?? 'paper';
  } catch {
    return 'paper';
  }
}

let pref = read();
let style = readStyle();
const listeners = new Set<() => void>();
let tellShell: ((pref: ThemePref) => void) | null = null;

function paint() {
  const dark = style === 'navy' || pref === 'dark' || (pref === 'system' && deviceDark.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (style === 'paper') delete document.documentElement.dataset.style;
  else document.documentElement.dataset.style = style;
}
/** What the shells are told: they only know light and dark. */
const shown = (): ThemePref => (style === 'navy' ? 'dark' : pref);

export function setStyle(next: string) {
  if (next === style) return paint();
  style = next;
  try {
    localStorage.setItem(STYLE_KEY, next);
  } catch {
    /* storage blocked: LookEffects puts it back each time */
  }
  paint();
  tellShell?.(shown());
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
  tellShell?.(shown());
  for (const l of listeners) l();
}

/** The iPhone and Windows shells color their own frame (status bar, title bar) and the widgets to match. */
export function connectShell(fn: (pref: ThemePref) => void) {
  tellShell = fn;
  fn(shown());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const useTheme = (): ThemePref => useSyncExternalStore(subscribe, () => pref);
