/**
 * The iPhone side of the widgets and the live card (ios/App/App/FieldbookLivePlugin.swift).
 * The app writes one small JSON file into a folder it shares with the widgets;
 * the widgets only read it. Nothing here goes over the network.
 */
import { registerPlugin } from '@capacitor/core';
import type { ThemePref } from '@fieldbook/ui/theme';
import { useSyncExternalStore } from 'react';

/** Times are milliseconds since 1970. */
export interface NextStop {
  name: string;
  street: string;
  startsAt: number;
  leaveAt: number;
  driveMin: number;
  stopsAfter: number;
}

export interface LiveStatus {
  /** False when the install lost the shared folder: the widget then stays blank. */
  sharedFolder: boolean;
  /** iOS Settings > Fieldbook > Live Activities. */
  allowed: boolean;
  running: boolean;
}

export interface FieldbookLivePlugin {
  /** Colors the iPhone's own parts (status bar, the ground behind the page) and the widgets. */
  setTheme(options: { theme: ThemePref }): Promise<void>;
  /** A PIN is on: the widgets, the card and the app switcher picture hold no client at all. */
  setPrivate(options: { on: boolean }): Promise<void>;
  /** Saves what the widgets show and redraws them. Leaving out `next` empties them. */
  save(options: { next?: NextStop; hideNames: boolean }): Promise<LiveStatus>;
  startCard(options: { next: NextStop; hideNames: boolean }): Promise<LiveStatus>;
  endCard(): Promise<LiveStatus>;
  status(): Promise<LiveStatus>;
}

/** Native only. In a browser every call rejects with "not implemented". */
export const FieldbookLive = registerPlugin<FieldbookLivePlugin>('FieldbookLive');

export interface LiveSettings {
  /** The live card and the Dynamic Island. iPhone turns the two on and off together. */
  on: boolean;
  route: boolean;
  knocking: boolean;
  virtual: boolean;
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

let settings = read();
const listeners = new Set<() => void>();

export function changeLive(patch: Partial<LiveSettings>) {
  settings = { ...settings, ...patch };
  localStorage.setItem(KEY, JSON.stringify(settings));
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
/** The settings now, for code that isn't a screen. */
export const liveSettings = () => settings;
export const useLiveSettings = () => useSyncExternalStore(subscribe, () => settings);
