/**
 * Where he is standing, as a street and a house number. Pure: the phone's
 * location comes in, nothing is kept. It works from his own streets first
 * (every house he has knocked has its own pin, so the numbers on that street
 * line up with where he is), and only if he taps "Find the street online" does
 * the map get asked, with just where he is: no names, numbers or phones.
 */
import { tidyAddress } from './sheet/clean';
import { normalizeAddress } from './duplicates';
import { haversineKm, type LatLng } from './route';
import type { Door, Place } from './schema';

export interface Spot {
  place: Place;
  /** A best guess from the pins on this street. Null when there are none to go by, so he types it. */
  number: number | null;
  /** How far the nearest pin is, in meters. Null when the street is only known by its middle. */
  meters: number | null;
}

/** Closer than this to a house he knocked and we call it that side of that house. */
const NEAR_HOUSE_KM = 0.12;
/** A street he has, with no house pin near: the street is still right if its middle is this close. */
const NEAR_STREET_KM = 0.8;

const asNumber = (unit: string): number | null => {
  const n = /^\d+/.exec(unit.trim());
  return n ? Number(n[0]) : null;
};
const at = (r: { lat: number | null; lng: number | null }): LatLng | null => (r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : null);

/** The street name without its town, in words, so "Laurel Ln, Mobile County" is "laurel ln". */
export const streetWords = (name: string): string => (normalizeAddress(name.split(',')[0]!) ?? '').trim();

/** The nearest of his streets to where he stands, and a house number to start from. Null if none is near. */
export function locateHere(here: LatLng, places: readonly Place[], doors: readonly Pick<Door, 'place_id' | 'unit' | 'lat' | 'lng' | 'removed_at'>[]): Spot | null {
  const streets = places.filter((p) => p.kind === 'street' && !p.archived_at);
  let best: { place: Place; km: number } | null = null;
  const pinned: { place: Place; n: number; p: LatLng; km: number }[] = [];
  for (const place of streets) {
    const middle = at(place);
    for (const d of doors) {
      if (d.place_id !== place.id || d.removed_at) continue;
      const p = at(d);
      const n = asNumber(d.unit);
      // A house that only has the street's own pin tells us nothing about where on the street it is.
      if (!p || n === null || (middle && p.lat === middle.lat && p.lng === middle.lng)) continue;
      pinned.push({ place, n, p, km: haversineKm(here, p) });
    }
    if (middle) {
      const km = haversineKm(here, middle);
      if (km <= NEAR_STREET_KM && (!best || km < best.km)) best = { place, km };
    }
  }
  pinned.sort((a, b) => a.km - b.km);
  const near = pinned[0];
  if (near && near.km <= NEAR_HOUSE_KM) {
    // Two pinned houses on the same street give the direction the numbers run.
    const other = pinned.find((x) => x.place.id === near.place.id && x.n !== near.n && x.km <= 0.4);
    let n = near.n;
    if (other) {
      const dx = other.p.lng - near.p.lng;
      const dy = other.p.lat - near.p.lat;
      const len = dx * dx + dy * dy;
      if (len > 0) {
        const t = ((here.lng - near.p.lng) * dx + (here.lat - near.p.lat) * dy) / len;
        const guess = Math.round(near.n + Math.max(-0.5, Math.min(1.5, t)) * (other.n - near.n));
        // The side of the street is the side of the house he is nearest to.
        n = guess % 2 === near.n % 2 ? guess : guess + (guess < near.n ? 1 : -1);
      }
    }
    return { place: near.place, number: Math.max(1, n), meters: Math.round(near.km * 1000) };
  }
  return best ? { place: best.place, number: null, meters: null } : null;
}

// ------------------------------------------------------------------ asking the map, only when he taps

/** Photon's own reverse lookup. Coordinates go out to 5 places (about a meter), nothing else. */
export function reverseUrl(here: LatLng): string {
  const q = new URLSearchParams({ lat: here.lat.toFixed(5), lon: here.lng.toFixed(5), lang: 'en', limit: '5', radius: '0.1' });
  return `https://photon.komoot.io/reverse?${q}`;
}

export interface FoundStreet {
  /** The street as the map writes it, tidied, with the town after a comma the way Look online saves it. */
  name: string;
  number: number | null;
  at: LatLng;
  town: string | null;
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** The first result with a street on it. Null if the map has nothing here. */
export function readReverse(json: unknown): FoundStreet | null {
  const features = (json as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) throw new Error('Not a map answer');
  for (const f of features as { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } }[]) {
    const p = f?.properties ?? {};
    const c = f?.geometry?.coordinates;
    const street = str(p.street) ?? (str(p.osm_key) === 'highway' ? str(p.name) : null);
    if (!street || !Array.isArray(c) || typeof c[0] !== 'number' || typeof c[1] !== 'number') continue;
    const county = str(p.county);
    const town = str(p.city) ?? (county ? `${county.replace(/ county$/i, '')} County` : null);
    const short = tidyAddress(street);
    const number = str(p.housenumber) ? asNumber(str(p.housenumber)!) : null;
    return { name: town ? `${short}, ${town}` : short, number, at: { lat: c[1], lng: c[0] }, town };
  }
  return null;
}

/** The saved street the map's answer is the same as, if he has it. */
export function savedStreet(found: Pick<FoundStreet, 'name'>, places: readonly Place[]): Place | undefined {
  const want = streetWords(found.name);
  return places.find((p) => p.kind === 'street' && !p.archived_at && streetWords(p.name) === want);
}

/** House numbers run odd on one side and even on the other. Steps of two stay on a side; this goes to the other. */
export const otherSide = (n: number): number => (n % 2 === 0 ? n + 1 : Math.max(1, n - 1));
