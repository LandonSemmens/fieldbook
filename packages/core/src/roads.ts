/**
 * Real driving times for one day. While there is a signal, openrouteservice
 * gives the minutes and distance between every pair of that day's stops
 * (backend/supabase/functions/route). They are kept with the day, so the order
 * can be worked out again later with no signal: a visit that runs long, a stop
 * that is added near the others, a stop he holds in place.
 *
 * Only points on the map are ever sent: no name, phone, address or note.
 * Pure: this builds the question and reads the answer; the shells do the asking.
 */
import type { RouteDay } from './schema';
import { type LatLng, type LegFn, roughLeg } from './route';

/** What the service takes in one go. His days go up to 25 stops, plus where he starts. */
export const MOST_POINTS = 40;

export interface Roads {
  points: LatLng[];
  /** Minutes and km from points[i] to points[j]. null: no road between them. */
  min: (number | null)[][];
  km: (number | null)[][];
  /** The drawn road through `lineOf`, in that order. */
  line?: string | null;
  lineOf?: string | null;
}

export type RoadsAsk = { kind: 'times'; points: [lat: number, lng: number][] } | { kind: 'line'; points: [lat: number, lng: number][] };

/** Five decimals is about a yard. */
const key = (p: LatLng) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
const round = (n: number) => Math.round(n * 1e5) / 1e5;
export const orderKey = (points: readonly LatLng[]): string => points.map(key).join(' ');

export function uniquePoints(points: readonly (LatLng | null | undefined)[]): LatLng[] {
  const out = new Map<string, LatLng>();
  for (const p of points) if (p) out.set(key(p), { lat: round(p.lat), lng: round(p.lng) });
  return [...out.values()].slice(0, MOST_POINTS);
}

export const askTimes = (points: readonly LatLng[]): RoadsAsk => ({ kind: 'times', points: uniquePoints(points).map((p) => [p.lat, p.lng]) });
export const askLine = (inOrder: readonly LatLng[]): RoadsAsk => ({ kind: 'line', points: inOrder.slice(0, MOST_POINTS).map((p) => [round(p.lat), round(p.lng)]) });

const isGrid = (g: unknown, n: number): g is (number | null)[][] =>
  Array.isArray(g) && g.length === n && g.every((row) => Array.isArray(row) && row.length === n && row.every((v) => v === null || (typeof v === 'number' && Number.isFinite(v) && v >= 0)));

/** The service's answer to `askTimes`. Throws when it isn't one, so a bad answer never becomes a plan. */
export function readTimes(points: readonly LatLng[], answer: unknown): Roads {
  const { min, km } = (answer ?? {}) as { min?: unknown; km?: unknown };
  if (!isGrid(min, points.length) || !isGrid(km, points.length)) throw new Error('Not a route answer');
  return { points: [...points], min, km };
}
export function readLine(answer: unknown): string {
  const line = (answer as { line?: unknown } | null)?.line;
  if (typeof line !== 'string' || !line) throw new Error('Not a route answer');
  return line;
}

/** What was kept with the day. Anything damaged reads as nothing, and the rough plan takes over. */
export function roadsOf(day: Pick<RouteDay, 'plan'> | null | undefined): Roads | null {
  if (!day?.plan) return null;
  try {
    const r = JSON.parse(day.plan) as Roads;
    const ok = Array.isArray(r.points) && r.points.every((p) => typeof p?.lat === 'number' && typeof p?.lng === 'number') && isGrid(r.min, r.points.length) && isGrid(r.km, r.points.length);
    return ok ? r : null;
  } catch {
    return null;
  }
}

/** The real time where it is known, else the guess. */
export function legsFrom(roads: Roads | null): LegFn | undefined {
  if (!roads) return undefined;
  const at = new Map(roads.points.map((p, i) => [key(p), i]));
  return (from, to) => {
    const [i, j] = [at.get(key(from)), at.get(key(to))];
    const min = i === undefined || j === undefined ? null : roads.min[i]![j]!;
    if (min === null) return roughLeg(from, to);
    // Two apartments in one building: still a couple of minutes to walk over.
    return { min: Math.max(2, Math.round(min)), km: roads.km[i!]![j!] ?? 0, rough: false };
  };
}

/** True when these stops aren't all in what is kept, so it is worth asking again. */
export function needsRoads(roads: Roads | null, points: readonly LatLng[]): boolean {
  if (points.length < 2) return false;
  const have = new Set(roads?.points.map(key));
  return points.some((p) => !have.has(key(p)));
}

/** openrouteservice's drawn road: an encoded polyline, five decimals. */
export function decodeLine(line: string): LatLng[] {
  const out: LatLng[] = [];
  let [i, lat, lng] = [0, 0, 0];
  const next = () => {
    let [shift, value, byte] = [0, 0, 0];
    do {
      byte = line.charCodeAt(i++) - 63;
      if (Number.isNaN(byte)) return NaN;
      value |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return value & 1 ? ~(value >> 1) : value >> 1;
  };
  while (i < line.length) {
    lat += next();
    lng += next();
    if (Number.isNaN(lat) || Number.isNaN(lng)) return [];
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

export function encodeLine(points: readonly LatLng[]): string {
  let out = '';
  let [lat, lng] = [0, 0];
  const put = (n: number) => {
    let v = n < 0 ? ~(n << 1) : n << 1;
    while (v >= 32) {
      out += String.fromCharCode((32 | (v & 31)) + 63);
      v >>= 5;
    }
    out += String.fromCharCode(v + 63);
  };
  for (const p of points) {
    const [a, b] = [Math.round(p.lat * 1e5), Math.round(p.lng * 1e5)];
    put(a - lat);
    put(b - lng);
    [lat, lng] = [a, b];
  }
  return out;
}
