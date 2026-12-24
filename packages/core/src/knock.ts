/**
 * Knocking. A door with a name on it is still only a door: it becomes a lead
 * when they book, ask him to come back on a day, or he sits down with them.
 * "Don't knock" follows the address, not the row, so adding the street or the
 * complex again can't bring it back.
 */
import {
  addBooking,
  addCallback,
  assertLeadRule,
  type BookAction,
  type ChangeSet,
  type Ctx,
  DEFAULT_VISIT_MINUTES,
  emptyChanges,
  type Existing,
  RuleError,
  stamp,
} from './booking';
import { addDays, clockOf, endOfWeek, type HHMM, type ISODate, parseTimestamp, startOfWeek, toISODate } from './dates';
import { normalizeAddress } from './duplicates';
import { haversineKm, type LatLng } from './route';
import type { Appointment, Door, Lead, NewDoor, Place } from './schema';

type AddressedDoor = Pick<Door, 'id' | 'address' | 'status'>;

// ------------------------------------------------------------------ the knock log

/** What happened at a knock. Booking and sitting down both count as booked. */
export type KnockResult = 'not_home' | 'come_back' | 'not_interested' | 'dont_knock' | 'booked';
export interface Knock {
  at: string;
  result: KnockResult;
}

const RESULT_OF: Partial<Record<Door['status'], KnockResult>> = {
  not_home: 'not_home',
  come_back: 'come_back',
  not_interested: 'not_interested',
  dont_knock: 'dont_knock',
  booked: 'booked',
  closed: 'booked',
};

/** The kind of knock a door's status says it had, or none if it was never knocked. */
export const knockResultOf = (status: Door['status']): KnockResult | null => RESULT_OF[status] ?? null;

/**
 * Every knock at a door, oldest first. A door from before the log was kept has
 * only its last knock, so that one is used.
 */
export function readKnocks(d: Pick<Door, 'knocks' | 'last_knock_at' | 'status'>): Knock[] {
  if (d.knocks) {
    try {
      const rows = JSON.parse(d.knocks) as unknown;
      if (Array.isArray(rows)) return rows.filter((r): r is [string, KnockResult] => Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'string').map(([at, result]) => ({ at, result }));
    } catch {
      /* a damaged log is treated as no log */
    }
  }
  const result = RESULT_OF[d.status];
  return d.last_knock_at && result ? [{ at: d.last_knock_at, result }] : [];
}

/** The log with one more knock on the end, as it is stored. */
export function withKnock(d: Pick<Door, 'knocks' | 'last_knock_at' | 'status'>, at: string, result: KnockResult): string {
  return JSON.stringify([...readKnocks(d), { at, result }].map((k) => [k.at, k.result]));
}

/** Doors he has not taken off the list. */
export const liveDoors = <T extends { removed_at?: string | null }>(doors: readonly T[]): T[] => doors.filter((d) => !d.removed_at);

/** The address without "apt", "unit" or punctuation, so two ways of writing one door match. */
export function doorKey(address: string): string {
  return (normalizeAddress(address.replace(/-/g, ' ')) ?? '')
    .replace(/\b(apartment|apt|unit|bldg|building|ste|suite)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function doorAddress(place: Pick<Place, 'kind' | 'name' | 'address'>, unit: string, building?: string | null): string {
  if (place.kind === 'street') return `${unit} ${place.name}`;
  return `${place.address ?? place.name}, apt ${building ?? ''}${unit}`;
}

/** Every address marked Don't knock. */
export function dontKnockKeys(doors: readonly Pick<Door, 'address' | 'status'>[]): Set<string> {
  return new Set(doors.filter((d) => d.status === 'dont_knock').map((d) => doorKey(d.address)));
}

/** A new door on a street or in a complex. An address marked Don't knock comes in already marked. */
export function newDoor(
  place: Pick<Place, 'id' | 'kind' | 'name' | 'address'>,
  input: { unit: string; building?: string | null; name?: string | null; phone?: string | null; at?: LatLng | null },
  doors: readonly AddressedDoor[],
  ctx: Ctx,
): NewDoor {
  const unit = input.unit.trim();
  if (!unit) throw new RuleError('Add a house or apartment number.');
  const address = doorAddress(place, unit, input.building);
  return {
    id: ctx.newId(),
    ...stamp(ctx),
    place_id: place.id,
    building: input.building ?? null,
    unit,
    address,
    lat: input.at?.lat ?? null,
    lng: input.at?.lng ?? null,
    name: input.name?.trim() || null,
    phone: input.phone?.trim() || null,
    status: dontKnockKeys(doors).has(doorKey(address)) ? 'dont_knock' : 'open',
    try_again: 0,
  };
}

export type DoorAction =
  | { kind: 'not_home' }
  | { kind: 'not_interested' }
  | { kind: 'dont_knock' }
  /** With a name and a day it is a callback request, so it makes a lead. Without both, it stays on the door. */
  | { kind: 'come_back'; date?: ISODate | null; time?: HHMM | null }
  | BookAction
  | { kind: 'sit_down' }
  /** He tapped the wrong button. The only way off Don't knock. */
  | { kind: 'clear' };

export type KnockedDoor = Pick<Door, 'id' | 'address' | 'lat' | 'lng' | 'name' | 'phone' | 'status' | 'lead_id' | 'notes'> & Partial<Pick<Door, 'knocks' | 'last_knock_at'>>;

export interface DoorResult {
  leadId: string | null;
  /** Set when he sat down: the visit to open. */
  appointmentId: string | null;
  changes: ChangeSet;
}

/** One tap at a door. `doors` is every door he has, so Don't knock can follow the address. */
export function resolveDoor(
  door: KnockedDoor,
  action: DoorAction,
  doors: readonly AddressedDoor[],
  existing: Existing,
  ctx: Ctx,
): DoorResult {
  const changes = emptyChanges();
  const iso = ctx.now.toISOString();
  const key = doorKey(door.address);
  const sameAddress = doors.filter((d) => d.id !== door.id && doorKey(d.address) === key);
  const mark = (id: string, patch: Partial<Door>) => changes.update.doors.push({ id, patch: { ...patch, updated_at: iso } });
  const doorOnly = (): DoorResult => ({ leadId: door.lead_id, appointmentId: null, changes });
  const knockedAs = (result: KnockResult) => ({
    last_knock_at: iso,
    try_again: 0,
    come_back_date: null,
    knocks: withKnock({ knocks: door.knocks ?? null, last_knock_at: door.last_knock_at ?? null, status: door.status }, iso, result),
  });

  if (action.kind === 'clear') {
    const reset = { status: 'open' as const, try_again: 0, come_back_date: null, last_knock_at: null };
    mark(door.id, reset);
    // Lifts Don't knock from the whole address, and leaves other results alone.
    for (const d of sameAddress) if (d.status === 'dont_knock') mark(d.id, reset);
    return doorOnly();
  }
  if (action.kind === 'dont_knock') {
    mark(door.id, { ...knockedAs('dont_knock'), status: 'dont_knock' });
    for (const d of sameAddress) mark(d.id, { status: 'dont_knock', try_again: 0, come_back_date: null });
    return doorOnly();
  }

  if (door.status === 'dont_knock' || sameAddress.some((d) => d.status === 'dont_knock'))
    throw new RuleError(`${door.address} is marked Don't knock.`);

  if (action.kind === 'not_home' || action.kind === 'not_interested') {
    mark(door.id, { ...knockedAs(action.kind), status: action.kind, try_again: action.kind === 'not_home' ? 1 : 0 });
    return doorOnly();
  }

  const name = door.name?.trim();
  if (action.kind === 'come_back' && (!action.date || !(door.lead_id || name))) {
    mark(door.id, { ...knockedAs('come_back'), status: 'come_back', come_back_date: action.date ?? null });
    return doorOnly();
  }

  // From here on they are a lead, made now unless the door already has one.
  let leadId = door.lead_id;
  if (!leadId) {
    if (!name) throw new RuleError(action.kind === 'sit_down' ? 'Add a name before sitting down.' : 'Add a name before booking.');
    leadId = ctx.newId();
    changes.insert.leads.push({
      id: leadId,
      ...stamp(ctx),
      name,
      phone: door.phone?.trim() || null,
      address: door.address,
      lat: door.lat,
      lng: door.lng,
      geo_source: door.lat === null ? null : 'pin',
      notes: door.notes,
      lead_type: 'door',
      source: 'door',
      do_not_contact: 0,
    });
  }

  let appointmentId: string | null = null;
  if (action.kind === 'come_back') {
    addCallback(leadId, { kind: 'callback', dueDate: action.date!, dueTime: action.time, note: 'Asked at the door' }, existing, ctx, changes);
    mark(door.id, { ...knockedAs('come_back'), status: 'come_back', come_back_date: action.date, lead_id: leadId });
  } else if (action.kind === 'book') {
    addBooking({ id: leadId, address: door.address }, action, existing, ctx, changes);
    mark(door.id, { ...knockedAs('booked'), status: 'booked', lead_id: leadId });
  } else {
    // On the day right now, without a seat. The outcome buttons finish it.
    appointmentId = ctx.newId();
    changes.insert.appointments.push({
      id: appointmentId,
      ...stamp(ctx),
      lead_id: leadId,
      kind: 'visit',
      day: toISODate(ctx.now),
      slot: null,
      seat: null,
      exact_time: clockOf(ctx.now),
      length_min: ctx.schedule?.visitMinutes ?? DEFAULT_VISIT_MINUTES,
      address: door.address,
      status: 'booked',
    });
    mark(door.id, { ...knockedAs('booked'), status: 'booked', lead_id: leadId });
  }
  assertLeadRule(changes);
  return { leadId, appointmentId, changes };
}

export interface PlaceHit {
  id: string;
  kind: 'complex' | 'street' | 'house' | 'apartment';
  placeId: string;
  /** Empty for a whole street or complex, and for a house on a known street he hasn't knocked. */
  doorId: string | null;
  unit: string | null;
  title: string;
  sub: string;
  status: Door['status'] | null;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const digits = (s: string) => s.replace(/\D/g, '');

/**
 * Finds streets, houses, complexes and apartments by name, address, the
 * person's name or their phone. A house number on a street he already has
 * works before anyone has knocked there.
 */
export function searchPlaces(text: string, places: readonly Place[], doors: readonly (Pick<Door, 'id' | 'place_id' | 'unit' | 'building' | 'address' | 'name' | 'phone' | 'status'> & Partial<Pick<Door, 'removed_at'>>)[], limit = 30): PlaceHit[] {
  const parts = words(text).split(' ').filter(Boolean);
  if (!parts.length) return [];
  const phone = /^[\d\s().+-]+$/.test(text) && digits(text).length >= 4 ? digits(text) : null;
  // Every word has to start a word in the place: "laur" finds Laurel, "12" doesn't find 412.
  const fits = (s: string, all = parts) => {
    const have = words(s).split(' ');
    return all.every((p) => have.some((h) => h.startsWith(p)));
  };
  const open = places.filter((p) => !p.archived_at);
  const out: PlaceHit[] = [];
  for (const p of open)
    if (fits(`${p.name} ${p.address ?? ''}`)) out.push({ id: p.id, kind: p.kind, placeId: p.id, doorId: null, unit: null, title: p.name, sub: p.address ?? 'Street', status: null });

  const [number, ...street] = parts;
  if (/^\d+[a-z]?$/.test(number!) && street.length)
    for (const p of open)
      if (p.kind === 'street' && fits(p.name, street) && !doors.some((d) => d.place_id === p.id && !d.removed_at && d.unit.toLowerCase() === number))
        out.push({ id: `${p.id}:${number}`, kind: 'house', placeId: p.id, doorId: null, unit: number!, title: doorAddress(p, number!), sub: 'Not knocked yet', status: null });

  const byId = new Map(open.map((p) => [p.id, p]));
  for (const d of liveDoors(doors)) {
    if (out.length >= limit) break;
    const p = byId.get(d.place_id);
    // Typing a street or complex shows it once, not every door in it.
    if (!p || out.some((h) => h.id === p.id)) continue;
    if (!(phone && d.phone && digits(d.phone).includes(phone)) && !fits(`${d.address} ${d.unit} ${d.name ?? ''} ${p.name}`)) continue;
    const kind = p.kind === 'street' ? 'house' : 'apartment';
    out.push({ id: d.id, kind, placeId: p.id, doorId: d.id, unit: d.unit, title: kind === 'house' ? d.address : `${p.name}, apt ${d.building ?? ''}${d.unit}`, sub: d.name ?? 'No name', status: d.status });
  }
  return out.slice(0, limit);
}

/** The next door to knock after this one, in list order, wrapping around once. */
export function nextOpenDoor<T extends Pick<Door, 'id' | 'status'>>(doors: readonly T[], afterId: string): T | null {
  const i = doors.findIndex((d) => d.id === afterId);
  return [...doors.slice(i + 1), ...doors.slice(0, Math.max(i, 0))].find((d) => d.status === 'open') ?? null;
}

export interface TryAgain {
  id: string;
  from: 'door' | 'no_show' | 'come_back';
  /** A virtual no-show has no door to knock; he calls them. */
  how: 'knock' | 'call';
  name: string | null;
  address: string | null;
  at: LatLng | null;
  /** Local day and time of the knock or the missed appointment. */
  since: string;
  leadId: string | null;
  /** The day they asked him to come back, if they said one. */
  due: ISODate | null;
}

const point = (r: { lat: number | null; lng: number | null }): LatLng | null =>
  r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : null;

/**
 * Not-home doors, come-backs and no-shows in one list, longest waiting first.
 * Left out: Don't knock addresses, Do not contact people, doors he took off the
 * list or that sit in a place he took off, and anyone who has since booked
 * again, asked for a callback, or met him.
 */
export function tryAgainList(input: {
  doors: readonly (Pick<Door, 'id' | 'address' | 'status' | 'try_again' | 'name' | 'lat' | 'lng' | 'last_knock_at' | 'created_at' | 'lead_id'> & Partial<Pick<Door, 'removed_at' | 'place_id' | 'come_back_date'>>)[];
  appointments: readonly Pick<Appointment, 'id' | 'lead_id' | 'kind' | 'day' | 'status' | 'exact_time' | 'slot'>[];
  callbacks: Existing['callbacks'];
  leads: readonly (Pick<Lead, 'id' | 'name' | 'address' | 'lat' | 'lng' | 'do_not_contact' | 'archived_at' | 'last_met_at'> & Partial<Pick<Lead, 'do_not_call'>>)[];
  /** Left out: no place counts as taken off. */
  places?: readonly Pick<Place, 'id' | 'archived_at'>[];
}): TryAgain[] {
  const blocked = dontKnockKeys(input.doors);
  const offList = new Set((input.places ?? []).filter((p) => p.archived_at).map((p) => p.id));
  const leads = new Map(input.leads.map((l) => [l.id, l]));
  const settled = new Set<string>();
  for (const a of input.appointments) if (a.status === 'booked') settled.add(a.lead_id);
  for (const c of input.callbacks) if (c.status === 'open') settled.add(c.lead_id);

  const out: TryAgain[] = [];
  const listed = new Set<string>();
  // The latest no-show per person.
  const noShows = input.appointments.filter((a) => a.status === 'no_show').sort((a, b) => b.day.localeCompare(a.day));
  for (const a of noShows) {
    const lead = leads.get(a.lead_id);
    if (!lead || listed.has(lead.id) || settled.has(lead.id) || lead.do_not_contact || lead.archived_at) continue;
    if (lead.last_met_at && toISODate(parseTimestamp(lead.last_met_at)) >= a.day) continue;
    const how = a.kind === 'virtual' ? 'call' : 'knock';
    if (how === 'call' && lead.do_not_call) continue;
    if (how === 'knock' && lead.address && blocked.has(doorKey(lead.address))) continue;
    listed.add(lead.id);
    out.push({
      id: a.id,
      from: 'no_show',
      how,
      name: lead.name,
      address: lead.address,
      at: point(lead),
      since: `${a.day}T${a.exact_time ?? a.slot ?? '00:00'}`,
      leadId: lead.id,
      due: null,
    });
  }
  for (const d of input.doors) {
    const notHome = d.status === 'not_home' && d.try_again;
    // A come-back with a lead is already a callback on his list, so only the door's own are here.
    const comeBack = d.status === 'come_back' && !d.lead_id;
    if (!(notHome || comeBack) || d.removed_at || blocked.has(doorKey(d.address)) || (d.place_id && offList.has(d.place_id))) continue;
    const lead = d.lead_id ? leads.get(d.lead_id) : undefined;
    if (lead && (listed.has(lead.id) || settled.has(lead.id) || lead.do_not_contact)) continue;
    const since = parseTimestamp(d.last_knock_at ?? d.created_at);
    out.push({
      id: d.id,
      from: comeBack ? 'come_back' : 'door',
      how: 'knock',
      name: d.name,
      address: d.address,
      at: point(d),
      since: `${toISODate(since)}T${clockOf(since)}`,
      leadId: d.lead_id,
      due: comeBack ? (d.come_back_date ?? null) : null,
    });
  }
  return out.sort((a, b) => a.since.localeCompare(b.since));
}

/** The try-again doors near a point (his next stop), closest first. Fills gaps on the day. */
export function tryAgainNear(list: readonly TryAgain[], near: LatLng, withinKm = 3): (TryAgain & { km: number })[] {
  return list
    .flatMap((t) => {
      if (t.how !== 'knock' || !t.at) return [];
      const km = haversineKm(near, t.at);
      return km <= withinKm ? [{ ...t, km }] : [];
    })
    .sort((a, b) => a.km - b.km);
}

export type TryDue = 'overdue' | 'today' | 'soon' | 'none';
export interface TryRow extends TryAgain {
  /** How far from `near`, when he gave a place and the door has a pin. */
  km: number | null;
  dueState: TryDue;
}

/**
 * The one try-again list, in the order he should work it. Doors with a day on
 * them that has come come first (overdue, then today), then everything else
 * nearest the next stop first, then the longest waiting. A day still ahead goes
 * last, since it is not time yet. With no next stop it is simply the order of waiting.
 */
export function tryAgainOrder(list: readonly TryAgain[], today: ISODate, near?: LatLng | null): TryRow[] {
  const rows = list.map((t): TryRow => {
    const dueState: TryDue = !t.due ? 'none' : t.due < today ? 'overdue' : t.due === today ? 'today' : 'soon';
    return { ...t, dueState, km: near && t.at ? haversineKm(near, t.at) : null };
  });
  const rank: Record<TryDue, number> = { overdue: 0, today: 1, none: 2, soon: 3 };
  return rows.sort((a, b) => {
    if (rank[a.dueState] !== rank[b.dueState]) return rank[a.dueState] - rank[b.dueState];
    if (a.km !== null && b.km !== null && Math.abs(a.km - b.km) > 0.05) return a.km - b.km;
    if ((a.km === null) !== (b.km === null)) return a.km === null ? 1 : -1;
    return a.since.localeCompare(b.since);
  });
}

export interface KnockStats {
  doors: number;
  talked: number;
  booked: number;
}

type Knocked = Pick<Door, 'last_knock_at' | 'status'> & Partial<Pick<Door, 'knocks'>>;

/** Doors knocked from one day to another (both included), from the log of knocks. A door knocked twice that stretch counts once. */
export function knockStatsBetween(doors: readonly Knocked[], from: ISODate, to: ISODate): KnockStats {
  const stats: KnockStats = { doors: 0, talked: 0, booked: 0 };
  for (const d of doors) {
    const here = readKnocks({ knocks: d.knocks ?? null, last_knock_at: d.last_knock_at, status: d.status }).filter((k) => {
      const day = toISODate(parseTimestamp(k.at));
      return day >= from && day <= to;
    });
    if (!here.length) continue;
    stats.doors++;
    if (here.some((k) => k.result !== 'not_home')) stats.talked++;
    if (here.some((k) => k.result === 'booked')) stats.booked++;
  }
  return stats;
}

/** The Knock header: doors knocked that day, how many answered, how many booked or sat down. */
export const knockStats = (doors: readonly Knocked[], day: ISODate): KnockStats => knockStatsBetween(doors, day, day);

/** Monday to Sunday around `day`, each day and the week as a whole. */
export function knockWeek(doors: readonly Knocked[], day: ISODate): { days: { day: ISODate; stats: KnockStats }[]; total: KnockStats } {
  const from = startOfWeek(day);
  return {
    days: Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => ({ day: d, stats: knockStats(doors, d) })),
    total: knockStatsBetween(doors, from, endOfWeek(day)),
  };
}

/** "14 of 36 knocked", "All 12 knocked" */
export function progressText(p: { total: number; knocked: number }): string {
  if (!p.total) return 'No doors yet';
  return p.knocked === p.total ? `All ${p.total} knocked` : `${p.knocked} of ${p.total} knocked`;
}

/** The numbers behind "14 of 36 knocked, 3 booked". Doors taken off the list are not counted. */
export function placeProgress(doors: readonly (Pick<Door, 'status'> & { removed_at?: string | null })[]) {
  let total = 0;
  let knocked = 0;
  let booked = 0;
  for (const d of doors) {
    if (d.removed_at) continue;
    total++;
    if (d.status !== 'open') knocked++;
    if (d.status === 'booked' || d.status === 'closed') booked++;
  }
  return { total, knocked, booked };
}

/** Is this address marked Don't knock on any door he has (taken off the list or not)? */
export const isDontKnock = (address: string, doors: readonly Pick<Door, 'address' | 'status'>[]): boolean => dontKnockKeys(doors).has(doorKey(address));

/** Stop trying a door: it leaves the try-again list but keeps what happened there. */
export function stopTrying(door: Pick<Door, 'id' | 'status'>, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  const iso = ctx.now.toISOString();
  changes.update.doors.push({ id: door.id, patch: door.status === 'come_back' ? { status: 'not_home', try_again: 0, come_back_date: null, updated_at: iso } : { try_again: 0, updated_at: iso } });
  return changes;
}

/** A door in the order he walks it: building, then number (101 before 1010, A4 before A12). */
export function byDoorOrder<T extends Pick<Door, 'building' | 'unit'>>(a: T, b: T): number {
  return (a.building ?? '').localeCompare(b.building ?? '', undefined, { numeric: true }) || a.unit.localeCompare(b.unit, undefined, { numeric: true });
}
