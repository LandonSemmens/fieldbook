/**
 * The phone's location, asked for only when he taps for it. It works without
 * it: he can always type the street and number. Nothing here is saved; the
 * point is used for the one door he is at (its pin) and then let go.
 */
import type { LatLng } from '@fieldbook/core/route';
import { useCallback, useRef, useState } from 'react';

export type HereState = { state: 'idle' } | { state: 'asking' } | { state: 'denied' } | { state: 'failed' };

export function useHere(): { here: HereState; ask: () => Promise<LatLng | null> } {
  const [here, setHere] = useState<HereState>({ state: 'idle' });
  const turn = useRef(0);
  const ask = useCallback(async (): Promise<LatLng | null> => {
    const mine = ++turn.current;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setHere({ state: 'failed' });
      return null;
    }
    setHere({ state: 'asking' });
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (p) => {
          if (mine === turn.current) setHere({ state: 'idle' });
          resolve({ lat: p.coords.latitude, lng: p.coords.longitude });
        },
        (e) => {
          if (mine === turn.current) setHere({ state: e.code === 1 ? 'denied' : 'failed' });
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 12_000, maximumAge: 20_000 },
      );
    });
  }, []);
  return { here, ask };
}

/** Rounded to about a meter, so a pin never holds more than a door needs. */
export const pinOf = (p: LatLng): LatLng => ({ lat: Math.round(p.lat * 1e5) / 1e5, lng: Math.round(p.lng * 1e5) / 1e5 });

export const HERE_WORDS: Record<Exclude<HereState['state'], 'idle' | 'asking'>, string> = {
  denied: 'Location is off for Fieldbook. Type the street and number, or turn it on in Settings.',
  failed: 'Couldn’t get your location. Type the street and number.',
};
