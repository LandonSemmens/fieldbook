/**
 * The built-in rough planner for when there is no signal (PLAN.md "Maps").
 * Straight-line distance times a road factor, a flat average speed, and:
 *  - appointments keep their time order (exact time, else slot start);
 *  - door knocks are slotted in where they add the fewest miles without
 *    making an appointment late; if nowhere fits, they go at the end;
 *  - stops without a location keep their place if timed, else go last, flagged.
 * Always labeled rough. openrouteservice (/optimization) replaces it when online.
 */
import { fromMinutes, type HHMM, toMinutes } from './dates';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface RouteInput {
  id: string;
  at?: LatLng | null;
  /** Exact appointment time. */
  fixedTime?: HHMM | null;
  /** Slot window, used when there is no exact time. */
  windowStart?: HHMM | null;
  windowEnd?: HHMM | null;
  lengthMin: number;
  /** A virtual: takes its time but no driving, so the next leg starts from the stop before it. */
  noDriving?: boolean;
}

export interface RoutedStop {
  id: string;
  order: number;
  arrival: HHMM;
  legKm: number | null;
  legMin: number | null;
  waitMin: number;
  late: boolean;
  /** No location: placed by time only (or at the end), distance unknown. */
  unplaced: boolean;
}

export interface RoughRoute {
  rough: true;
  stops: RoutedStop[];
  totalKm: number;
  lateCount: number;
}

/** Roads wander; straight lines don't. */
export const ROAD_FACTOR = 1.3;
/** Mixed town and county roads around Mobile. */
export const AVERAGE_KMH = 55;
const DEFAULT_START = '09:00';

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function driveMinutes(km: number): number {
  return Math.max(2, Math.round(((km * ROAD_FACTOR) / AVERAGE_KMH) * 60));
}

const targetOf = (s: RouteInput) => s.fixedTime ?? s.windowStart ?? null;

interface Sim {
  stops: RoutedStop[];
  totalKm: number;
  lateCount: number;
}

function simulate(seq: readonly RouteInput[], start: LatLng | null, startTime: HHMM | null, extra = 0): Sim {
  let pos = start;
  let t: number | null = startTime ? toMinutes(startTime) : null;
  let totalKm = 0;
  let lateCount = 0;
  const stops = seq.map((s, i) => {
    const at = s.noDriving ? null : s.at;
    const km = pos && at ? haversineKm(pos, at) * ROAD_FACTOR : null;
    // `extra`: his own time between stops (parking, walking up, a slower car), on every drive.
    const legMin = km !== null ? driveMinutes(km / ROAD_FACTOR) + extra : null;
    if (km !== null) totalKm += km;
    const target = targetOf(s);
    let arrive = t === null ? (target ? toMinutes(target) : toMinutes(DEFAULT_START)) : t + (legMin ?? 0);
    let waitMin = 0;
    if (target && arrive < toMinutes(target)) {
      waitMin = toMinutes(target) - arrive;
      arrive = toMinutes(target);
    }
    const deadline = s.fixedTime ? toMinutes(s.fixedTime) : s.windowEnd ? toMinutes(s.windowEnd) : null;
    const late = deadline !== null && arrive > deadline;
    if (late) lateCount++;
    t = arrive + s.lengthMin;
    if (at) pos = at;
    return {
      id: s.id,
      order: i + 1,
      arrival: fromMinutes(arrive),
      legKm: km === null ? null : Math.round(km * 10) / 10,
      legMin,
      waitMin,
      late,
      unplaced: !at && !s.noDriving,
    };
  });
  return { stops, totalKm, lateCount };
}

export function roughRoute(input: {
  start?: LatLng | null;
  startTime?: HHMM | null;
  /** Minutes added to every drive. Left out: none. */
  extraMinutes?: number;
  stops: readonly RouteInput[];
}): RoughRoute {
  const extra = input.extraMinutes ?? 0;
  const start = input.start ?? null;
  const startTime = input.startTime ?? null;
  const timed = input.stops
    .filter((s) => targetOf(s) !== null)
    .sort((a, b) => toMinutes(targetOf(a)!) - toMinutes(targetOf(b)!));
  const knocks = input.stops.filter((s) => targetOf(s) === null && s.at);
  const nowhere = input.stops.filter((s) => targetOf(s) === null && !s.at);

  let seq: RouteInput[] = [...timed];
  let base = simulate(seq, start, startTime, extra);
  const leftover: RouteInput[] = [];
  const pending = [...knocks];

  // Greedy cheapest insertion: each round, place the door knock that adds the fewest km.
  while (pending.length) {
    let best: { k: number; pos: number; sim: Sim } | null = null;
    for (let k = 0; k < pending.length; k++) {
      for (let pos = 0; pos <= seq.length; pos++) {
        const trial = [...seq.slice(0, pos), pending[k]!, ...seq.slice(pos)];
        const sim = simulate(trial, start, startTime, extra);
        if (sim.lateCount > base.lateCount) continue;
        if (!best || sim.totalKm < best.sim.totalKm) best = { k, pos, sim };
      }
    }
    if (!best) {
      leftover.push(...pending);
      break;
    }
    seq = [...seq.slice(0, best.pos), pending[best.k]!, ...seq.slice(best.pos)];
    base = best.sim;
    pending.splice(best.k, 1);
  }

  const final = simulate([...seq, ...leftover, ...nowhere], start, startTime, extra);
  return { rough: true, stops: final.stops, totalKm: Math.round(final.totalKm * 10) / 10, lateCount: final.lateCount };
}
