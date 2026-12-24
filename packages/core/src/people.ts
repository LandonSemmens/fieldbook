/**
 * The Leads list: finding people, putting them in order, who sent whom, and
 * joining two cards that are the same person. Pure, like the other rules: the
 * change sets go through applyChanges() and Undo takes them out again.
 */
import { type ChangeSet, type Ctx, emptyChanges, RuleError } from './booking';
import { findDuplicatePairs, normalizeAddress, normalizePhone, pairKey } from './duplicates';
import type { Appointment, CallAttempt, Callback, Door, Fact, Lead, RouteStop, Sale, Visit } from './schema';

type Findable = Pick<Lead, 'id' | 'name' | 'phone' | 'address' | 'sponsor_text' | 'sponsor_lead_id' | 'spot_it'>;

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const digits = (s: string) => s.replace(/\D/g, '');

/** Who sent this person: the card he linked, or what he wrote down. Null if nobody. */
export function sentBy(lead: Pick<Lead, 'sponsor_lead_id' | 'sponsor_text'>, byId: ReadonlyMap<string, Pick<Lead, 'id' | 'name'>>): { name: string; leadId: string | null } | null {
  const sponsor = lead.sponsor_lead_id ? byId.get(lead.sponsor_lead_id) : undefined;
  if (sponsor) return { name: sponsor.name, leadId: sponsor.id };
  const text = lead.sponsor_text?.trim();
  return text ? { name: text, leadId: null } : null;
}

/** The people this person sent, A to Z. A list, never a score. */
export function sentPeople<T extends Pick<Lead, 'id' | 'name' | 'sponsor_lead_id' | 'archived_at'>>(leadId: string, leads: readonly T[]): T[] {
  return leads.filter((l) => l.sponsor_lead_id === leadId && !l.archived_at).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Every word he types has to start a word in the name, street, who sent them
 * or the thing to spot ("laur" finds Laurel Ln; "5550" finds a phone). Digits of 4 or more also
 * match anywhere in the phone number.
 */
export function leadMatches(lead: Findable, query: string, sponsor?: { name: string } | null): boolean {
  const parts = words(query).split(' ').filter(Boolean);
  if (!parts.length) return true;
  const phone = /^[\d\s().+-]+$/.test(query.trim()) && digits(query).length >= 4 ? digits(query) : null;
  if (phone && digits(lead.phone ?? '').includes(phone)) return true;
  const have = words(`${lead.name} ${lead.address ?? ''} ${lead.sponsor_text ?? ''} ${sponsor?.name ?? ''} ${lead.spot_it ?? ''}`).split(' ');
  return parts.every((p) => have.some((h) => h.startsWith(p)));
}

export type LeadSort = 'name' | 'met' | 'added';

/** A to Z, or the people he met most recently first, or the newest cards first. Ties go A to Z. */
export function sortLeads<T extends Pick<Lead, 'name' | 'last_met_at' | 'created_at'>>(rows: readonly T[], by: LeadSort): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  const sorted = [...rows];
  if (by === 'name') return sorted.sort(byName);
  if (by === 'met') return sorted.sort((a, b) => (a.last_met_at && b.last_met_at ? b.last_met_at.localeCompare(a.last_met_at) : a.last_met_at ? -1 : b.last_met_at ? 1 : 0) || byName(a, b));
  return sorted.sort((a, b) => b.created_at.localeCompare(a.created_at) || byName(a, b));
}

/** The "not the same person" pairs on his cards, as the set the duplicate finder skips. */
export function notSamePairs(leads: readonly Pick<Lead, 'id' | 'not_same_as'>[]): Set<string> {
  const out = new Set<string>();
  for (const l of leads) for (const other of (l.not_same_as ?? '').split(',').filter(Boolean)) out.add(pairKey(l.id, other));
  return out;
}

export interface DuplicatePair {
  a: Lead;
  b: Lead;
  level: 'same' | 'likely' | 'maybe';
  /** One short sentence for why. */
  why: string;
}

const WHY: Record<string, string> = { phone: 'the same phone', name: 'the same name', 'similar-name': 'a very close name', address: 'the same address', 'last-name': 'the same last name' };

/** Cards that look like the same person, strongest first. People he hid or said are different are left out. */
export function duplicatePairs(leads: readonly Lead[]): DuplicatePair[] {
  const open = leads.filter((l) => !l.archived_at);
  return findDuplicatePairs(open, 'likely', notSamePairs(open)).map(({ a, b, level, reasons }) => ({
    a,
    b,
    level,
    why: `Both have ${[...new Set(reasons.filter((r) => r !== 'last-name'))].map((r) => WHY[r]).join(' and ')}`,
  }));
}

/** "Not the same person": the pair is not offered again. */
export function notTheSame(a: Pick<Lead, 'id' | 'not_same_as'>, b: Pick<Lead, 'id' | 'not_same_as'>, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  const add = (from: typeof a, other: string) => {
    const have = (from.not_same_as ?? '').split(',').filter(Boolean);
    if (!have.includes(other)) changes.update.leads.push({ id: from.id, patch: { not_same_as: [...have, other].join(','), updated_at: ctx.now.toISOString() } });
  };
  add(a, b.id);
  return changes;
}

export interface MergeRows {
  leads: readonly Lead[];
  callbacks: readonly Callback[];
  appointments: readonly Appointment[];
  call_attempts: readonly CallAttempt[];
  visits: readonly Visit[];
  sales: readonly Sale[];
  facts: readonly Fact[];
  doors: readonly Door[];
  route_stops: readonly RouteStop[];
}

/**
 * Joins two cards into `keep`. Everything on `drop` (calls, bookings, visits,
 * sales, what is good to know, the door it came from, anyone it sent) moves
 * over; blanks on `keep` are filled from `drop`; a Do not call or Do not
 * contact on either stays on. `drop` is hidden, not deleted. Undo puts it all back.
 */
export function mergeLeads(keep: Lead, drop: Lead, rows: MergeRows, ctx: Ctx): ChangeSet {
  if (keep.id === drop.id) throw new RuleError('That is the same card.');
  const changes = emptyChanges();
  const iso = ctx.now.toISOString();

  const patch: Partial<Lead> = {};
  const fill = (k: 'phone' | 'sponsor_text' | 'sponsor_lead_id' | 'spot_it') => {
    if (!keep[k] && drop[k]) patch[k] = drop[k];
  };
  fill('phone');
  fill('sponsor_text');
  fill('sponsor_lead_id');
  fill('spot_it');
  if (!keep.address && drop.address) Object.assign(patch, { address: drop.address, lat: drop.lat, lng: drop.lng, geo_source: drop.geo_source });
  if (drop.notes && drop.notes !== keep.notes) patch.notes = keep.notes ? `${keep.notes}\n${drop.notes}` : drop.notes;
  if (drop.possible && !keep.possible) patch.possible = 1;
  if (drop.do_not_call && !keep.do_not_call) patch.do_not_call = 1;
  if (drop.do_not_contact && !keep.do_not_contact) patch.do_not_contact = 1;
  if (drop.last_met_at && (!keep.last_met_at || drop.last_met_at > keep.last_met_at)) patch.last_met_at = drop.last_met_at;
  changes.update.leads.push({ id: keep.id, patch: { ...patch, updated_at: iso } });
  changes.update.leads.push({ id: drop.id, patch: { archived_at: iso, updated_at: iso } });

  const move = <T extends { id: string; lead_id: string | null }>(list: readonly T[], into: { id: string; patch: Partial<T> }[]) => {
    for (const r of list) if (r.lead_id === drop.id) into.push({ id: r.id, patch: { lead_id: keep.id, updated_at: iso } as unknown as Partial<T> });
  };
  move(rows.callbacks, changes.update.callbacks);
  move(rows.appointments, changes.update.appointments);
  move(rows.call_attempts, changes.update.call_attempts);
  move(rows.visits, changes.update.visits);
  move(rows.sales, changes.update.sales);
  move(rows.facts, changes.update.facts);
  move(rows.doors, changes.update.doors);
  move(rows.route_stops, changes.update.route_stops);
  // People he drop sent are now sent by keep.
  for (const l of rows.leads) if (l.sponsor_lead_id === drop.id && l.id !== keep.id) changes.update.leads.push({ id: l.id, patch: { sponsor_lead_id: keep.id, updated_at: iso } });
  return changes;
}

/** Sanity for tests and screens: do two cards share a phone or an address in the way the finder sees it. */
export const sharesPhoneOrAddress = (a: Pick<Lead, 'phone' | 'address'>, b: Pick<Lead, 'phone' | 'address'>): boolean =>
  (normalizePhone(a.phone) !== null && normalizePhone(a.phone) === normalizePhone(b.phone)) || (normalizeAddress(a.address) !== null && normalizeAddress(a.address) === normalizeAddress(b.address));
