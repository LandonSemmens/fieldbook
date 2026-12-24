/**
 * Who's calling, on the iPhone (ios/App/App/FieldbookCallersPlugin.swift). The
 * list stays on the phone: the app writes it to the folder it shares with its
 * caller part, and iPhone reads it from there. Who is on it, and when it is
 * sent, are worked out and tested in @fieldbook/core/callers and
 * @fieldbook/ui/callers. NOT proven from the PC: it needs a real iPhone.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { type CallerChoices, callerFeed, type CallerList, type CallerPort, type CallerService, type CallerStatus, NO_CALLERS } from '@fieldbook/ui/callers/feed';
import { useSyncExternalStore } from 'react';

interface FieldbookCallersPlugin extends CallerPort {
  save(list: CallerList): Promise<CallerStatus>;
  /** iPhone Settings, at its list of apps that may name callers. */
  openSettings(): Promise<void>;
}
/** Native only. In a browser every call rejects with "not implemented". */
const plugin = registerPlugin<FieldbookCallersPlugin>('FieldbookCallers');
const native = Capacitor.isNativePlatform();

/** Off again after a sign-out: the whole of the app's storage goes then, this too. */
const KEY = 'fieldbook.callers';
function read(): CallerChoices {
  try {
    return { ...NO_CALLERS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<CallerChoices>) };
  } catch {
    return NO_CALLERS;
  }
}

interface State {
  choices: CallerChoices;
  status: CallerStatus | null;
  /** How many numbers the list has. */
  count: number;
}
let state: State = { choices: read(), status: null, count: 0 };
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
function put(patch: Partial<State>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

const feed = callerFeed(plugin, (status) => put({ status }));

export function changeCallers(patch: Partial<CallerChoices>) {
  put({ choices: { ...state.choices, ...patch } });
  try {
    localStorage.setItem(KEY, JSON.stringify(state.choices));
  } catch {
    /* storage blocked: the choice lasts until the app closes */
  }
}
export const useCallers = () => useSyncExternalStore(subscribe, () => state);

export const phoneCallers: CallerService = {
  choices: () => state.choices,
  subscribe,
  show(list) {
    put({ count: list ? Number(list.stamp.split('-')[0]) : 0 });
    if (native) feed.show(list);
  },
};

/** Nobody's name comes up any more. `forGood`: this device is being emptied. */
export const clearCallers = (forGood = false): Promise<void> => (native ? feed.clear(forGood) : Promise.resolve());

export const openCallerSettings = () => plugin.openSettings();

if (native)
  document.addEventListener('visibilitychange', () => {
    // Coming back: he may have been in iPhone Settings. Leaving: a change that was settling goes now.
    if (document.visibilityState === 'visible' || feed.waiting()) void feed.flush();
  });
