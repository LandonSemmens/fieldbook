/**
 * What the Field screens need from outside the app, and what each shell gives
 * them: finding an address (US Census), real driving times (the team's own
 * route service), and the iPhone's widget and live card. Anything a shell
 * can't do is null, and the screens say so.
 */
import { type AskRoads, type NoRoads, RoadsError } from '@fieldbook/core/sync/roads';
import { type Area, canFind, type Found, findAddress, type Match } from '@fieldbook/core/geocode';
import { createContext, useSyncExternalStore } from 'react';

/** The same shape as the iPhone's live card (apps/ios/src/live.ts). Times are milliseconds since 1970. */
export interface NextStopCard {
  name: string;
  street: string;
  startsAt: number;
  leaveAt: number;
  driveMin: number;
  stopsAfter: number;
}

export interface FieldServices {
  /** Puts one address line to the US Census and gives back its JSON. */
  find: ((line: string) => Promise<unknown>) | null;
  roads: AskRoads | null;
  live: {
    /** The next stop changed. Null when there is none. */
    next(stop: NextStopCard | null): void;
    /** He tapped Start route. */
    start(stop: NextStopCard): void;
  } | null;
}

export const NO_SERVICES: FieldServices = { find: null, roads: null, live: null };
export const FieldContext = createContext<FieldServices>(NO_SERVICES);

// ---------------------------------------------------------------- what is known so far

export type Look =
  | { state: 'looking' }
  | { state: 'sure'; at: Match }
  | { state: 'unsure'; at: Match; others: Match[] }
  | { state: 'none' }
  | { state: 'offline' };

/** Asked once per address while the app is open. An address that wasn't reached is asked again a minute later. */
const looks = new Map<string, { look: Look; asked: number }>();
let roadsProblem: NoRoads | null = null;
const roadTries = new Map<string, number>();
const RETRY_MS = 60_000;

let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
/** Draws the screen again when an address is found or the route service answers. */
export const useFieldNews = (): number => useSyncExternalStore(subscribe, () => version, () => version);

const plain = (address: string) => address.trim().toLowerCase().replace(/\s+/g, ' ');
export const lookOf = (address: string | null | undefined): Look | null => (address ? (looks.get(plain(address))?.look ?? null) : null);
export const roadsTrouble = (): NoRoads | null => roadsProblem;

let queue: Promise<unknown> = Promise.resolve();
/** One at a time, so a full day isn't twenty questions at once. */
export function lookUp(address: string, area: Area, find: NonNullable<FieldServices['find']>): Promise<Look | null> {
  const key = plain(address);
  const had = looks.get(key);
  if (!canFind(address)) return Promise.resolve(null);
  if (had && (had.look.state !== 'offline' || Date.now() - had.asked < RETRY_MS)) return Promise.resolve(had.look);
  looks.set(key, { look: { state: 'looking' }, asked: Date.now() });
  const work = queue.then(async () => {
    let look: Look;
    try {
      const found: Found = await findAddress(address, area, find);
      look = found.how === 'none' ? { state: 'none' } : { state: found.how, at: found.at, others: found.how === 'unsure' ? found.others : [] };
    } catch {
      look = { state: 'offline' };
    }
    looks.set(key, { look, asked: Date.now() });
    changed();
    return look;
  });
  queue = work;
  changed();
  return work;
}

export const isLooking = (): boolean => [...looks.values()].some((l) => l.look.state === 'looking');

/** One question to the route service. Null when it can't answer now; `roadsTrouble` then says why. */
export async function askRoads<T>(key: string, ask: () => Promise<T>): Promise<T | null> {
  const last = roadTries.get(key);
  if (last !== undefined && Date.now() - last < RETRY_MS) return null;
  roadTries.set(key, Date.now());
  try {
    const answer = await ask();
    if (roadsProblem) {
      roadsProblem = null;
      changed();
    }
    return answer;
  } catch (e) {
    roadsProblem = e instanceof RoadsError ? e.why : 'offline';
    changed();
    return null;
  }
}

/** Why the drive times are only rough, in his words. */
export function roughWords(services: FieldServices, plan: { unplaced: readonly unknown[] }): string {
  if (!services.roads) return 'Rough drive times, worked out from the distance.';
  if (roadsProblem === 'offline') return 'Rough drive times. Real ones come with a signal.';
  if (roadsProblem === 'signed-out') return 'Rough drive times. Sign in for real ones.';
  if (roadsProblem === 'not-set-up') return 'Rough drive times. The route service isn’t set up yet.';
  if (roadsProblem === 'too-many') return 'Rough drive times. The route service has had enough for now.';
  return plan.unplaced.length ? 'Rough drive times until every stop is on the map.' : 'Rough drive times.';
}
