/**
 * Finding a street or an apartment complex he has never saved, on the map.
 * Photon (photon.komoot.io) searches OpenStreetMap: free, no key, no account.
 * Pure: this builds the address to fetch and reads the answer; the screens do
 * the fetching, and only when he taps "Look online".
 *
 * A house number never leaves the device. The map has few of them here, and
 * the street is enough: the number he typed goes back on afterwards.
 */
import { type ChangeSet, type Ctx, emptyChanges, RuleError, stamp } from './booking';
import { normalizeAddress } from './duplicates';
import { newDoor } from './knock';
import { haversineKm, type LatLng } from './route';
import type { Door, NewDoor, NewPlace, Place } from './schema';
import { tidyAddress } from './sheet/clean';

/** Where to look when nothing he has is on the map yet: Mobile, Alabama. */
const HOME: LatLng = { lat: 30.7, lng: -88.1 };
/** About 55 miles each way, enough for the counties he works. */
const REACH = 0.8;
/** The same name closer than this is the same place, whether or not a town was saved with it. */
const SAME_KM = 5;

export interface OnlinePlace {
  id: string;
  kind: Place['kind'];
  name: string;
  /** For a complex, what its apartments' addresses start with. Empty for a street. */
  address: string | null;
  sub: string;
  at: LatLng | null;
  /** The house number he typed. */
  unit: string | null;
}

/** "412 laurel ln" -> the number stays here, "laurel ln" is looked up. */
export function splitNumber(text: string): { unit: string | null; name: string } {
  const m = /^\s*(\d+[a-z]?)\s+(\S.*)$/i.exec(text);
  return m ? { unit: m[1]!.toLowerCase(), name: m[2]!.trim() } : { unit: null, name: text.trim() };
}

/** A phone number or a lone house number isn't a place, so it is never sent. */
export const canLookUp = (text: string): boolean => (splitNumber(text).name.match(/[a-z]/gi) ?? []).length >= 3;

/** The middle of what he has, to one decimal (about 7 miles), so nobody's address is given away. */
export function lookNear(points: readonly { lat: number | null; lng: number | null }[]): LatLng {
  const on = points.filter((p): p is LatLng => p.lat !== null && p.lng !== null);
  if (!on.length) return HOME;
  const mid = (list: number[]) => Math.round(list.sort((a, b) => a - b)[Math.floor(list.length / 2)]! * 10) / 10;
  return { lat: mid(on.map((p) => p.lat)), lng: mid(on.map((p) => p.lng)) };
}

export function lookupUrl(text: string, near: LatLng): string {
  const box = [near.lng - REACH, near.lat - REACH, near.lng + REACH, near.lat + REACH].map((n) => n.toFixed(1)).join(',');
  const q = new URLSearchParams({ q: splitNumber(text).name, limit: '20', lang: 'en', lat: String(near.lat), lon: String(near.lng), bbox: box });
  return `https://photon.komoot.io/api/?${q}`;
}

const ROADS = new Set(['residential', 'primary', 'secondary', 'tertiary', 'unclassified', 'living_street', 'trunk', 'service', 'road']);
const COMPLEX_WORD = /\b(?:apartments?|apts?|condo(?:minium)?s?|townhom\w*|townhous\w*|villas?|lofts?|flats|manor|towers?|village|mobile home|trailer park|rv park)\b/i;
/** An apartment house, not a church or a shop with "Village" in its name. */
const HOME_KEYS = new Set(['landuse', 'building', 'place', 'residential']);

const words = (s: string) => (normalizeAddress(s) ?? '').split(' ').filter(Boolean);
const same = (a: string, b: string) => words(a).join(' ') === words(b).join(' ');
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

function isSaved(p: OnlinePlace, saved: readonly Place[]): boolean {
  const bareName = p.kind === 'street' ? p.name.split(',')[0]! : p.name;
  return saved.some((s) => {
    if (s.archived_at || s.kind !== p.kind) return false;
    if (same(s.name, p.name)) return s.kind === 'street' || !s.address || !p.address || same(s.address, p.address) || near(s, p);
    return same(s.name, bareName) && near(s, p);
  });
}
const near = (s: Pick<Place, 'lat' | 'lng'>, p: OnlinePlace) =>
  s.lat !== null && s.lng !== null && p.at !== null && haversineKm({ lat: s.lat, lng: s.lng }, p.at) <= SAME_KM;

/** Photon's answer -> streets and complexes he can add, best first. What he already has is left out. */
export function readLookup(json: unknown, text: string, saved: readonly Place[]): OnlinePlace[] {
  const features = (json as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) throw new Error('Not a map answer');
  const { unit, name: asked } = splitNumber(text);
  const askedWords = words(asked);
  const out: OnlinePlace[] = [];
  for (const f of features as { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } }[]) {
    const p = f?.properties ?? {};
    const name = str(p.name);
    const c = f?.geometry?.coordinates;
    if (!name || !Array.isArray(c) || typeof c[0] !== 'number' || typeof c[1] !== 'number') continue;
    const at = { lat: c[1], lng: c[0] };
    const county = str(p.county);
    const town = str(p.city) ?? (county ? `${county.replace(/ county$/i, '')} County` : null);
    const key = str(p.osm_key) ?? '';
    const value = str(p.osm_value) ?? '';
    let hit: OnlinePlace;
    if (key === 'highway' && ROADS.has(value)) {
      // The map guesses: "laurel ln" also brings back every lane in the town of Laurel.
      const have = words(name);
      const rest = askedWords.filter((w) => !have.some((h) => h.startsWith(w)));
      const inTown = words(town ?? '');
      if (askedWords.length === rest.length || !rest.every((w) => inTown.some((h) => h.startsWith(w)))) continue;
      if (!have.some((h) => h.startsWith(askedWords[0]!))) continue;
      const short = tidyAddress(name);
      // The town is part of the name, so "Don't knock" at 412 Laurel Ln in one town can't block the one in another.
      hit = { id: '', kind: 'street', name: town ? `${short}, ${town}` : short, address: null, sub: town ? `Street in ${town}` : 'Street', at, unit };
    } else if (HOME_KEYS.has(key) && (COMPLEX_WORD.test(name) || value === 'apartments' || (key === 'landuse' && value === 'residential'))) {
      if (unit && !COMPLEX_WORD.test(asked)) continue; // He typed a house on a street.
      const street = str(p.street);
      const line = street ? tidyAddress([str(p.housenumber), street].filter(Boolean).join(' ')) : null;
      // Without a street, the complex's own name keeps its apartments' addresses apart from every other complex's.
      hit = {
        id: '', kind: 'complex', name, at, unit: null,
        address: [line ?? name, town].filter(Boolean).join(', '),
        sub: `${COMPLEX_WORD.test(name) || value === 'apartments' ? 'Complex' : 'Neighborhood or complex'}${line ? `, ${line}` : ''}${town ? `, ${town}` : ''}`,
      };
    } else continue;
    // A long street comes back once per stretch of road.
    if (out.some((o) => o.kind === hit.kind && same(o.name, hit.name) && (o.kind === 'street' || o.address === hit.address)) || isSaved(hit, saved)) continue;
    out.push({ ...hit, id: `${hit.kind}:${hit.name}:${hit.address ?? ''}` });
  }
  return out.slice(0, 8);
}

/** For a place the map doesn't have: what he typed, saved as it is. */
export function placeByHand(text: string, kind: Place['kind']): OnlinePlace {
  const { unit, name } = splitNumber(text);
  const tidy = tidyAddress(name);
  return kind === 'street'
    ? { id: 'hand', kind, name: tidy, address: null, sub: 'Street', at: null, unit }
    : { id: 'hand', kind, name: tidy, address: null, sub: 'Complex', at: null, unit: null };
}

/** Saves the place, or finds it if he already has it. */
export function addPlace(p: OnlinePlace, saved: readonly Place[], ctx: Ctx): { placeId: string; changes: ChangeSet } {
  if (!p.name.trim()) throw new RuleError('Add a name first.');
  const changes = emptyChanges();
  const have = saved.find((s) => !s.archived_at && s.kind === p.kind && same(s.name, p.name) && (s.address ?? '') === (p.address ?? ''));
  if (have) return { placeId: have.id, changes };
  const row: NewPlace = {
    id: ctx.newId(),
    ...stamp(ctx),
    kind: p.kind,
    name: p.name,
    address: p.address,
    lat: p.at?.lat ?? null,
    lng: p.at?.lng ?? null,
  };
  changes.insert.places.push(row);
  return { placeId: row.id, changes };
}

const MOST_UNITS = 60;

/** "12", "101, 102" or "101-112" -> apartments to add, and the one to open. Ones he has are not added twice. */
export function addApartments(
  place: Pick<Place, 'id' | 'kind' | 'name' | 'address'>,
  text: string,
  building: string | null,
  doors: readonly Door[],
  ctx: Ctx,
): { openId: string; changes: ChangeSet } {
  const units: string[] = [];
  for (const part of text.toUpperCase().split(/[,\s]+(?!-)/).map((s) => s.trim()).filter(Boolean)) {
    const range = /^(\d+)-(\d+)$/.exec(part);
    if (!range) units.push(part);
    else {
      const [from, to] = [Number(range[1]), Number(range[2])];
      if (to < from || to - from >= MOST_UNITS) throw new RuleError(`Add up to ${MOST_UNITS} at a time, lowest number first.`);
      for (let n = from; n <= to; n++) units.push(String(n));
    }
  }
  if (!units.length || units.some((u) => !/^[A-Z0-9-]{1,8}$/.test(u))) throw new RuleError('Add an apartment number, like 12 or 101-112.');
  if (units.length > MOST_UNITS) throw new RuleError(`Add up to ${MOST_UNITS} at a time.`);

  const changes = emptyChanges();
  const mine = doors.filter((d) => d.place_id === place.id && d.building === building);
  let openId: string | null = null;
  for (const unit of new Set(units)) {
    let id = mine.find((d) => d.unit.toUpperCase() === unit)?.id;
    if (!id) {
      const row: NewDoor = newDoor(place, { unit, building }, doors, ctx);
      changes.insert.doors.push(row);
      id = row.id!;
    }
    openId ??= id;
  }
  return { openId: openId!, changes };
}
