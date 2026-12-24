/**
 * The order of a day, worked out on the device (PLAN.md "Maps"). It always
 * works, with or without a signal:
 *  - a booked time is never moved: stops keep the order of their times, and one
 *    he can't reach in time is marked late, not shuffled;
 *  - people booked in the same slot with no exact time, and stops with no time
 *    at all (a form to sign), go wherever they add the least driving;
 *  - a stop he holds in place stays there;
 *  - a stop with no spot on the map keeps its place if timed, else goes last.
 *
 * Driving times are straight-line guesses (rough) until `legs` brings the real
 * ones, which openrouteservice worked out while there was a signal (roads.ts).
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
  /** Held here by him: 1 is first. The rest is planned around it. */
  place?: number | null;
}

/** One drive. `rough` is a straight-line guess, not a road. */
export interface Leg {
  km: number;
  min: number;
  rough: boolean;
}
export type LegFn = (from: LatLng, to: LatLng) => Leg;

export interface RoutedStop {
  id: string;
  order: number;
  arrival: HHMM;
  legKm: number | null;
  legMin: number | null;
  waitMin: number;
  late: boolean;
  /** Minutes past the booked time, or past the end of the slot. */
  lateMin: number;
  /** No location: placed by time only (or at the end), distance unknown. */
  unplaced: boolean;
}

export interface Route {
  /** True unless every drive in it is a real road time (roads.ts). */
  rough: boolean;
  stops: RoutedStop[];
  totalKm: number;
  driveMin: number;
  lateCount: number;
}

/** Roads wander; straight lines don't. */
export const ROAD_FACTOR = 1.3;
/** Mixed town and county roads around Mobile. */
export const AVERAGE_KMH = 55;
const DEFAULT_START = '09:00';
const LAST_MINUTE = 24 * 60 - 1;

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

const startOf = (s: RouteInput) => s.fixedTime ?? s.windowStart ?? null;
const endOf = (s: RouteInput) => s.fixedTime ?? s.windowEnd ?? s.windowStart ?? null;

/** The guess: a straight line, stretched because roads wander. */
export const roughLeg: LegFn = (from, to) => {
  const km = haversineKm(from, to);
  return { km: km * ROAD_FACTOR, min: driveMinutes(km), rough: true };
};

/** A stop with its times as minutes, so trying hundreds of orders stays quick. */
interface Prepared {
  s: RouteInput;
  at: LatLng | null;
  start: number | null;
  end: number | null;
}

interface Sim {
  stops: RoutedStop[];
  totalKm: number;
  driveMin: number;
  /** Not rounded, for telling two orders apart. */
  cost: number;
  lateCount: number;
  lateMin: number;
  rough: boolean;
  end: number;
}

interface Plan {
  start: LatLng | null;
  startTime: number | null;
  extra: number;
  legs: LegFn;
}

function simulate(seq: readonly Prepared[], { start, startTime, extra, legs }: Plan): Sim {
  let pos = start;
  let t = startTime;
  const out: Sim = { stops: [], totalKm: 0, driveMin: 0, cost: 0, lateCount: 0, lateMin: 0, rough: false, end: 0 };
  seq.forEach(({ s, at, start: target, end }, i) => {
    const leg = pos && at ? legs(pos, at) : null;
    // `extra`: his own time between stops (parking, walking up, a slower car), on every drive.
    const legMin = leg ? leg.min + extra : null;
    if (leg) {
      out.totalKm += leg.km;
      out.driveMin += legMin!;
      out.cost += leg.rough ? (leg.km / AVERAGE_KMH) * 60 : leg.min;
      out.rough ||= leg.rough;
    }
    let arrive = t === null ? (target ?? toMinutes(DEFAULT_START)) : t + (legMin ?? 0);
    let waitMin = 0;
    if (target !== null && arrive < target) {
      waitMin = target - arrive;
      arrive = target;
    }
    const lateMin = end === null ? 0 : Math.max(0, arrive - end);
    if (lateMin) out.lateCount++;
    out.lateMin += lateMin;
    t = arrive + s.lengthMin;
    if (at) pos = at;
    out.stops.push({
      id: s.id,
      order: i + 1,
      arrival: fromMinutes(Math.min(arrive, LAST_MINUTE)),
      legKm: leg ? Math.round(leg.km * 10) / 10 : null,
      legMin,
      waitMin,
      late: lateMin > 0,
      lateMin,
      unplaced: !at && !s.noDriving,
    });
  });
  out.end = t ?? 0;
  return out;
}

/** Puts the held stops back at their places among the rest. */
function weave(free: readonly Prepared[], held: readonly Prepared[]): Prepared[] {
  const out = [...free];
  for (const h of held) out.splice(Math.min(Math.max(h.s.place! - 1, 0), out.length), 0, h);
  return out;
}

/** Someone booked for later never goes before someone booked for earlier. */
function inTimeOrder(seq: readonly Prepared[]): boolean {
  let latestStart = -1;
  for (const p of seq) {
    if (p.start === null) continue;
    if (p.end! < latestStart || (p.end! === latestStart && p.start < latestStart)) return false;
    latestStart = Math.max(latestStart, p.start);
  }
  return true;
}

const better = (a: Sim, b: Sim) =>
  a.lateCount !== b.lateCount ? a.lateCount < b.lateCount
  : a.lateMin !== b.lateMin ? a.lateMin < b.lateMin
  : Math.abs(a.cost - b.cost) > 1e-6 ? a.cost < b.cost
  : a.end < b.end;

export interface RouteRequest {
  start?: LatLng | null;
  startTime?: HHMM | null;
  /** Minutes added to every drive. Left out: none. */
  extraMinutes?: number;
  /** Real driving times, where there are any. Left out: straight-line guesses. */
  legs?: LegFn;
  stops: readonly RouteInput[];
}

export function planRoute(input: RouteRequest): Route {
  const plan: Plan = {
    start: input.start ?? null,
    startTime: input.startTime ? toMinutes(input.startTime) : null,
    extra: input.extraMinutes ?? 0,
    legs: input.legs ?? roughLeg,
  };
  const all = input.stops.map((s): Prepared => {
    const [start, end] = [startOf(s), endOf(s)];
    return { s, at: s.noDriving ? null : (s.at ?? null), start: start ? toMinutes(start) : null, end: end ? toMinutes(end) : null };
  });
  const held = all.filter((p) => p.s.place).sort((a, b) => a.s.place! - b.s.place!);
  const rest = all.filter((p) => !p.s.place);
  const nowhere = rest.filter((p) => p.start === null && !p.at);
  const pending = rest.filter((p) => p.start === null && p.at);
  let free = rest.filter((p) => p.start !== null).sort((a, b) => a.start! - b.start! || a.end! - b.end!);
  const run = (seq: readonly Prepared[]) => simulate(weave(seq, held), plan);
  let best = run(free);

  // Each round, the stop with no time that adds the least goes in where it adds the least.
  const leftover: Prepared[] = [];
  while (pending.length) {
    let pick: { k: number; seq: Prepared[]; sim: Sim } | null = null;
    for (let k = 0; k < pending.length; k++)
      for (let pos = 0; pos <= free.length; pos++) {
        const seq = [...free.slice(0, pos), pending[k]!, ...free.slice(pos)];
        const sim = run(seq);
        if (sim.lateCount > best.lateCount || sim.lateMin > best.lateMin) continue;
        if (!pick || better(sim, pick.sim)) pick = { k, seq, sim };
      }
    // Fitting any of them in would make a booked visit late, so they go at the end.
    if (!pick) {
      leftover.push(...pending);
      break;
    }
    free = pick.seq;
    best = pick.sim;
    pending.splice(pick.k, 1);
  }

  // Then every stop is tried in every other place, until nothing gets better.
  for (let round = 0, moved = true; moved && round < 12; round++) {
    moved = false;
    for (let i = 0; i < free.length; i++)
      for (let j = 0; j < free.length; j++) {
        if (i === j) continue;
        const seq = [...free];
        seq.splice(j, 0, ...seq.splice(i, 1));
        if (!inTimeOrder(seq)) continue;
        const sim = run(seq);
        if (!better(sim, best)) continue;
        [free, best, moved] = [seq, sim, true];
      }
  }

  const final = run([...free, ...leftover, ...nowhere]);
  return { rough: !input.legs || final.rough, stops: final.stops, totalKm: Math.round(final.totalKm * 10) / 10, driveMin: final.driveMin, lateCount: final.lateCount };
}

/** The same planner with straight-line guesses only. */
export const roughRoute = (input: Omit<RouteRequest, 'legs'>): Route => planRoute(input);
