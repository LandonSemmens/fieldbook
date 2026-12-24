/**
 * Putting an address on the map with the US Census geocoder: free, no key, no
 * account, no stated limit. Pure: this builds the question and reads the
 * answer. The shells do the asking, because the Census site doesn't let a web
 * page ask it directly.
 *
 * Only a street address is ever sent. Never a name, a phone number or a note.
 * His sheet has no city or ZIP, so the town and state come from his starting
 * address (Settings, Driving). When the answer isn't clearly the right house,
 * it says so and he drags the pin.
 */
import { type ChangeSet, type Ctx, emptyChanges } from './booking';
import { atHome } from './day-plan';
import { normalizeAddress } from './duplicates';
import { haversineKm, type LatLng } from './route';
import type { Appointment, Lead } from './schema';

export const GEOCODER = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress';

export interface Area {
  city: string | null;
  state: string | null;
  near: LatLng | null;
}

const STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
const TAIL = /,?\s+([A-Za-z]{2})\.?(?:\s+(\d{5})(?:-\d{4})?)?\s*$/;
const NAMED = /,?\s+(alabama|florida|mississippi|georgia|louisiana|tennessee)(?:\s+(\d{5})(?:-\d{4})?)?\s*$/i;
const FULL: Record<string, string> = { alabama: 'AL', florida: 'FL', mississippi: 'MS', georgia: 'GA', louisiana: 'LA', tennessee: 'TN' };

/** "205 Government St, Mobile, AL 36602" -> its town and state. */
export function townOf(address: string): { street: string; city: string | null; state: string | null } {
  const text = address.trim().replace(/,?\s*(?:USA|United States)\.?$/i, '');
  const named = NAMED.exec(text);
  const short = named ? null : TAIL.exec(text);
  // "908 Magnolia Ct" is a court, not Connecticut: without a comma or a ZIP it has to look like a state.
  const looksIt = short && (short[2] || short[0].startsWith(',') || (short[1] === short[1]!.toUpperCase() && short[1] !== 'CT'));
  const state = named ? FULL[named[1]!.toLowerCase()]! : looksIt && STATES.includes(short[1]!.toUpperCase()) ? short[1]!.toUpperCase() : null;
  if (!state) return { street: text, city: null, state: null };
  const rest = text.slice(0, (named ?? short)!.index).replace(/,\s*$/, '');
  const comma = rest.lastIndexOf(',');
  return comma < 0 ? { street: rest, city: null, state } : { street: rest.slice(0, comma).trim(), city: rest.slice(comma + 1).trim() || null, state };
}

/** The team works out of Mobile (lookup.ts starts there too), so near it an address with no state is in Alabama. */
const MOBILE: LatLng = { lat: 30.7, lng: -88.1 };
const TEAM_KM = 120;

/** Where his addresses are when they don't say: his starting address, and the spot it is at. */
export function areaFrom(driving: { startAddress: string; startLat: number | null; startLng: number | null }, middle: LatLng | null): Area {
  const { city, state } = townOf(driving.startAddress);
  const near = driving.startLat !== null && driving.startLng !== null ? { lat: driving.startLat, lng: driving.startLng } : middle;
  return { city, state: state ?? (near && haversineKm(near, MOBILE) <= TEAM_KM ? 'AL' : null), near };
}

/** "1200 Cedar Ave, apt B102" -> "1200 Cedar Ave". The Census has houses, not apartments. */
const withoutUnit = (street: string) => street.replace(/[,\s]+(?:apt|apartment|unit|ste|suite|lot|bldg|building|#)\.?\s*[\w-]+\s*$/i, '').trim();

/** A house number and a street. "Eastside Diner" and "Virtual" are never sent. */
export const canFind = (address: string | null | undefined): boolean => /^\s*\d+\w*\s+[a-z0-9]/i.test(address ?? '') && ((address ?? '').match(/[a-z]/gi) ?? []).length >= 3;

/** The lines to try, best first. Empty when it isn't a street address or nobody knows which state. */
export function linesToTry(address: string, area: Area): string[] {
  if (!canFind(address)) return [];
  const own = townOf(address);
  const state = own.state ?? area.state;
  if (!state) return [];
  const street = withoutUnit(own.street);
  if (own.city) return [`${street}, ${own.city}, ${state}`];
  // His own town first. A street in the next town over only turns up when the whole state is searched.
  return [...(area.city ? [`${street}, ${area.city}, ${state}`] : []), `${street}, ${state}`];
}

export const geocodeUrl = (line: string): string => `${GEOCODER}?${new URLSearchParams({ address: line, benchmark: 'Public_AR_Current', format: 'json' })}`;

export interface Match extends LatLng {
  /** As the Census writes it: "205 GOVERNMENT ST, MOBILE, AL, 36602". */
  address: string;
}
export type Found =
  /** One house, the right number, near where he works. */
  | { how: 'sure'; at: Match }
  /** Something, but he should look: more than one, or not quite what he typed, or far off. Best guess first. */
  | { how: 'unsure'; at: Match; others: Match[] }
  | { how: 'none' };

/** The Census answer as plain matches. Throws when it isn't one. */
export function readMatches(json: unknown): Match[] {
  const list = (json as { result?: { addressMatches?: unknown } } | null)?.result?.addressMatches;
  if (!Array.isArray(list)) throw new Error('Not an address answer');
  return list.flatMap((m: { coordinates?: { x?: unknown; y?: unknown }; matchedAddress?: unknown }) => {
    const { x, y } = m?.coordinates ?? {};
    return typeof x === 'number' && typeof y === 'number' && typeof m.matchedAddress === 'string' ? [{ lat: Math.round(y * 1e5) / 1e5, lng: Math.round(x * 1e5) / 1e5, address: m.matchedAddress }] : [];
  });
}

/** Farther than this from where he works, he should look before he drives. */
const FAR_KM = 80;
const SAME_SPOT_KM = 0.15;

export function judge(address: string, matches: readonly Match[], area: Area): Found {
  if (!matches.length) return { how: 'none' };
  const away = (m: Match) => (area.near ? haversineKm(area.near, m) : 0);
  const sorted = [...matches].sort((a, b) => away(a) - away(b));
  const best = sorted[0]!;
  const others = sorted.slice(1).filter((m) => haversineKm(best, m) > SAME_SPOT_KM);
  const typed = (normalizeAddress(withoutUnit(townOf(address).street)) ?? '').split(' ');
  const got = (normalizeAddress(best.address.split(',')[0]!) ?? '').split(' ');
  const sameHouse = typed[0] === got[0] && typed.slice(1).every((w) => got.includes(w));
  // Another match far away doesn't matter when this one is close by.
  const rivals = area.near ? others.filter((m) => away(m) <= FAR_KM) : others;
  return sameHouse && !rivals.length && away(best) <= FAR_KM ? { how: 'sure', at: best } : { how: 'unsure', at: best, others };
}

/** Asks for one address, his town first. `ask` puts one line to the Census (geocodeUrl) and gives back its JSON. */
export async function findAddress(address: string, area: Area, ask: (line: string) => Promise<unknown>): Promise<Found> {
  let maybe: Found = { how: 'none' };
  for (const line of linesToTry(address, area)) {
    const found = judge(address, readMatches(await ask(line)), area);
    if (found.how === 'sure') return found;
    if (maybe.how === 'none') maybe = found;
  }
  return maybe;
}

/** Saves where a stop is. It goes with the person when the visit is at their address, else with the visit. */
export function placeStop(a: Appointment, lead: Lead, at: LatLng, source: 'census' | 'pin', ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  const spot = { lat: Math.round(at.lat * 1e5) / 1e5, lng: Math.round(at.lng * 1e5) / 1e5, updated_at: ctx.now.toISOString() };
  if (atHome(a, lead)) changes.update.leads.push({ id: lead.id, patch: { ...spot, geo_source: source } });
  else changes.update.appointments.push({ id: a.id, patch: spot });
  return changes;
}
