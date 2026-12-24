/** What he tapped that the live card needs to know and the records don't show. Kept while the app is open. */
import { useSyncExternalStore } from 'react';
import { type CardSigns, NO_SIGNS } from './card';

export interface Signs extends CardSigns {
  /** Goes up with every tap that should bring the card back, even one he swiped away. */
  taps: number;
}
let signs: Signs = { ...NO_SIGNS, taps: 0 };
const listeners = new Set<() => void>();
const set = (patch: Partial<CardSigns>) => {
  signs = { ...signs, ...patch, taps: signs.taps + 1 };
  for (const l of listeners) l();
};

/** Start route, or Directions to the next stop. */
export const droveOff = (at = Date.now()) => set({ droveAt: at });
/** Start knocking, from Control Center or the widget. */
export const startedKnocking = (at = Date.now()) => set({ knockFrom: at });

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useSigns = (): Signs => useSyncExternalStore(subscribe, () => signs, () => signs);
