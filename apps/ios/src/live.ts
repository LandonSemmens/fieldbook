/**
 * The iPhone side of the widgets and the live card (ios/App/App/FieldbookLivePlugin.swift).
 * The app writes one small JSON file into a folder it shares with the widgets;
 * the widgets only read it. Nothing here goes over the network. What goes in it
 * is worked out and tested in @fieldbook/ui/widgets.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { LiveService } from '@fieldbook/ui/field/services';
import type { ThemePref } from '@fieldbook/ui/theme';
import type { CardChoices, LiveCard } from '@fieldbook/ui/widgets/card';
import type { WidgetSnapshot } from '@fieldbook/ui/widgets/snapshot';
import { useSyncExternalStore } from 'react';

export interface LiveStatus {
  /** False when the install lost the shared folder: the widgets then stay blank. */
  sharedFolder: boolean;
  /** iPhone Settings, Apps, Fieldbook, Live Activities. */
  allowed: boolean;
  running: boolean;
  /** When this install stops opening, as far as the phone can tell. Milliseconds since 1970. */
  signedUntil?: number;
}

export interface FieldbookLivePlugin {
  /** Colors the iPhone's own parts (status bar, the ground behind the page) and the widgets. */
  setTheme(options: { theme: ThemePref }): Promise<void>;
  /** A PIN is on: the widgets, the card and the app switcher picture hold no client at all. */
  setPrivate(options: { on: boolean }): Promise<void>;
  /** Saves a WidgetSnapshot and redraws the widgets. */
  save(options: { json: string }): Promise<LiveStatus>;
  /** Shows a LiveCard, changes it, or ends it when `json` is empty. `start` brings back one he swiped away. */
  card(options: { json: string; hideNames: boolean; start: boolean }): Promise<LiveStatus>;
  /** Empties the widgets and ends the card. */
  clear(): Promise<LiveStatus>;
  status(): Promise<LiveStatus>;
  /** He refreshed Fieldbook in SideStore just now. */
  refreshed(): Promise<LiveStatus>;
  /** Hands a map or phone link to the phone. */
  openOut(options: { url: string }): Promise<void>;
  /** The Fieldbook button he tapped in Control Center or on a widget, once. */
  takeAction(): Promise<{ action?: string }>;
  addListener(event: 'action', heard: () => void): Promise<{ remove(): Promise<void> }>;
}

/** Native only. In a browser every call rejects with "not implemented". */
export const FieldbookLive = registerPlugin<FieldbookLivePlugin>('FieldbookLive');

export interface LiveSettings extends CardChoices {
  /** Leaves names and places out of everything that can be seen without opening Fieldbook. */
  hideNames: boolean;
}

const KEY = 'fieldbook.live';
const DEFAULTS: LiveSettings = { on: true, route: true, knocking: true, virtual: true, hideNames: true };

function read(): LiveSettings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<LiveSettings>) };
  } catch {
    return DEFAULTS;
  }
}

/** A value that screens can follow. */
function box<T>(value: T) {
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      for (const l of listeners) l();
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}

const settings = box(read());
export function changeLive(patch: Partial<LiveSettings>) {
  settings.set({ ...settings.get(), ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(settings.get()));
  } catch {
    /* storage blocked: the choice lasts until the app closes */
  }
  // Off takes down whatever is up, a made-up one too.
  if (patch.on === false && native) {
    latest = null;
    void tryCard(null).catch(quiet);
  }
}
export const useLiveSettings = () => useSyncExternalStore(settings.subscribe, settings.get);

/** The last thing the widgets were given, for the pictures of them in More. */
const shown = box<WidgetSnapshot | null>(null);
export const useShown = () => useSyncExternalStore(shown.subscribe, shown.get);

const native = Capacitor.isNativePlatform();
const quiet = () => {};
/** A burst of changes, one save. */
const SETTLE = 400;

/** While a made-up card is up from the settings page, the real one waits, but never for long. */
const TRY = 5 * 60_000;
let tryingUntil = 0;
let latest: LiveCard | null = null;
let start = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let sent = '';

function send() {
  timer = undefined;
  const snapshot = shown.get();
  if (!snapshot || !native) return;
  void FieldbookLive.save({ json: JSON.stringify(snapshot) }).catch(quiet);
  if (Date.now() > tryingUntil) sendCard();
}
function sendCard() {
  const next = JSON.stringify([latest, settings.get().hideNames]);
  if (next === sent && !start) return;
  sent = next;
  void FieldbookLive.card({ json: latest ? JSON.stringify(latest) : '', hideNames: settings.get().hideNames, start }).catch(quiet);
  start = false;
}

export const phoneLive: LiveService = {
  choices: settings.get,
  subscribe: settings.subscribe,
  show(snapshot, card, from) {
    shown.set(snapshot);
    latest = card;
    start ||= from;
    clearTimeout(timer);
    timer = setTimeout(send, SETTLE);
  },
  openOut(url) {
    if (native) void FieldbookLive.openOut({ url }).catch(quiet);
    else window.open(url, '_blank', 'noopener');
  },
};

// Leaving the app right after a change: don't wait for the burst to settle.
if (native)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || timer === undefined) return;
    clearTimeout(timer);
    send();
  });

/** A made-up card to look at. Null puts back whatever really belongs there. */
export function tryCard(card: LiveCard | null): Promise<LiveStatus> {
  tryingUntil = card ? Date.now() + TRY : 0;
  sent = '';
  if (card) return FieldbookLive.card({ json: JSON.stringify(card), hideNames: settings.get().hideNames, start: true });
  const { hideNames } = settings.get();
  sent = JSON.stringify([latest, hideNames]);
  return FieldbookLive.card({ json: latest ? JSON.stringify(latest) : '', hideNames, start: latest !== null });
}

/** Nothing of his stays on the widgets or the Lock Screen. */
export async function clearLive(): Promise<void> {
  clearTimeout(timer);
  timer = undefined;
  latest = null;
  shown.set(null);
  if (native) await FieldbookLive.clear();
}
