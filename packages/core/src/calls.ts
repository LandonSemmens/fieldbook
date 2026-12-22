/**
 * Call Clinic actions that are not a whole call: adding, finishing and moving
 * a callback, starting a virtual on the spot, and the helpers the two-day
 * board needs (which days to show, which seats are close to a stop).
 *
 * Same pattern as booking.ts: pure functions that return a ChangeSet.
 */
import {
  type BookAction,
  type CallbackAction,
  type ChangeSet,
  type Ctx,
  type Draft,
  type Existing,
  addCallback,
  emptyChanges,
  newLeadFromDraft,
  RuleError,
  stamp,
  DEFAULT_VISIT_MINUTES,
} from './booking';
import { addDays, clockOf, dayShort, type HHMM, type ISODate, isHHMM, isISODate, toISODate, weekday } from './dates';
import { driveMinutes, haversineKm } from './route';
import type { Appointment, Callback, Lead } from './schema';
import { type Schedule, type SeatHolder, nextBookingDays, slotsForDay } from './slots';

type Callable = Pick<Lead, 'id' | 'name'> & Partial<Pick<Lead, 'do_not_call' | 'do_not_contact'>>;

/** Throws when the phone should not ring for this person. */
export function assertCanCall(lead: Callable): void {
  if (lead.do_not_contact) throw new RuleError(`${lead.name} is marked Do not contact.`);
  if (lead.do_not_call) throw new RuleError(`${lead.name} is marked Do not call.`);
}

export function canCall(lead: Partial<Pick<Lead, 'do_not_call' | 'do_not_contact'>>): boolean {
  return !lead.do_not_call && !lead.do_not_contact;
}

// ------------------------------------------------------------------ callbacks

/** A new callback for someone he already has, without a call (no dial is counted). Replaces their open one. */
export function addCallbackFor(lead: Callable, action: CallbackAction, existing: Existing, ctx: Ctx): ChangeSet {
  assertCanCall(lead);
  const changes = emptyChanges();
  addCallback(lead.id, action, existing, ctx, changes);
  return changes;
}

/** Finished with no call needed (he reached them another way, or it is no longer wanted). */
export function finishCallback(cb: Pick<Callback, 'id' | 'status'>, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  if (cb.status !== 'open') return changes;
  const iso = ctx.now.toISOString();
  changes.update.callbacks.push({ id: cb.id, patch: { status: 'done', closed_at: iso, updated_at: iso } });
  return changes;
}

export interface MoveTo {
  dueDate: ISODate;
  /** Left out keeps the time it had; null clears it. */
  dueTime?: HHMM | null;
  note?: string | null;
}

/** Moves a callback to another day or time. It stays one callback, so the list never shows two for one person. */
export function moveCallback(cb: Pick<Callback, 'id' | 'status'> & Partial<Pick<Callback, 'due_time'>>, to: MoveTo, ctx: Ctx): ChangeSet {
  if (cb.status !== 'open') throw new RuleError('That callback is already closed.');
  if (!isISODate(to.dueDate)) throw new RuleError(`Not a date: ${to.dueDate}`);
  if (to.dueTime && !isHHMM(to.dueTime)) throw new RuleError(`Not a time: ${to.dueTime}`);
  if (weekday(to.dueDate) === 0) throw new RuleError('Sunday is a day off. Pick another day.');
  const changes = emptyChanges();
  changes.update.callbacks.push({
    id: cb.id,
    patch: {
      due_date: to.dueDate,
      due_time: to.dueTime === undefined ? (cb.due_time ?? null) : to.dueTime,
      ...(to.note !== undefined ? { note: to.note?.trim() || null } : {}),
      updated_at: ctx.now.toISOString(),
    },
  });
  return changes;
}

/** The days offered when setting or moving a callback: today, tomorrow, then the next days he works. */
export function callbackDayChoices(today: ISODate, count = 6): { date: ISODate; label: string }[] {
  const out: { date: ISODate; label: string }[] = [{ date: today, label: 'Today' }];
  for (let d = addDays(today, 1); out.length < count; d = addDays(d, 1)) {
    if (weekday(d) === 0) continue;
    out.push({ date: d, label: d === addDays(today, 1) ? 'Tomorrow' : dayShort(d) });
  }
  // Two "Mon"s in a row would be ambiguous: add the date to a day more than a week away.
  return out;
}

/** The times offered under the days. */
export const CALLBACK_TIMES: readonly HHMM[] = ['09:00', '12:00', '15:00', '17:00', '18:30', '19:30'];

// ------------------------------------------------------------------ virtual

export type VirtualPerson = { lead: Callable } | { draft: Draft };

/**
 * "Start one now": a virtual on today's list right away, without a seat. A
 * person who is new to the app is saved by this, because they are sitting
 * down with him (a lead exists after a booking, a callback, or sitting down).
 */
export function startVirtualNowFor(person: VirtualPerson, ctx: Ctx): { leadId: string; changes: ChangeSet } {
  const changes = emptyChanges();
  let leadId: string;
  if ('draft' in person) {
    const row = newLeadFromDraft(person.draft, ctx);
    changes.insert.leads.push(row);
    leadId = row.id;
  } else {
    assertCanCall(person.lead);
    leadId = person.lead.id;
  }
  changes.insert.appointments.push({
    id: ctx.newId(),
    ...stamp(ctx),
    lead_id: leadId,
    kind: 'virtual',
    day: toISODate(ctx.now),
    slot: null,
    seat: null,
    exact_time: clockOf(ctx.now),
    length_min: ctx.schedule?.visitMinutes ?? DEFAULT_VISIT_MINUTES,
    address: null,
    status: 'booked',
  });
  return { leadId, changes };
}

// ------------------------------------------------------------------ the board

/** Pairs of days for the board: the next days that have slots, two at a time. First pair is what opens. */
export function boardPairs(today: ISODate, pairs = 3, schedule?: Schedule): [ISODate, ISODate][] {
  const days = nextBookingDays(today, pairs + 1, schedule);
  return Array.from({ length: pairs }, (_, i) => [days[i]!, days[i + 1]!]);
}

export interface NearHint {
  slot: HHMM;
  minutes: number;
  /** First name of the booked stop that is close, as on the board: "3 min from Hollis". */
  who: string;
}

const NEAR_MINUTES = 10;

/**
 * Seats that are close to a stop already on that day: a booked stop in the same
 * slot or the slot before or after, within a few minutes' drive of where this
 * person is. Nothing when we do not know where they are (a person typed in
 * fresh has no pin until the street is looked up).
 */
export function nearHints(
  day: ISODate,
  at: { lat: number | null; lng: number | null } | null | undefined,
  appointments: readonly (SeatHolder & { lead_id: string; kind?: Appointment['kind'] })[],
  leadsById: ReadonlyMap<string, Pick<Lead, 'name' | 'lat' | 'lng'>>,
  schedule?: Schedule,
): Map<HHMM, NearHint> {
  const out = new Map<HHMM, NearHint>();
  if (!at || at.lat === null || at.lng === null) return out;
  const here = { lat: at.lat, lng: at.lng };
  const slots = slotsForDay(day, schedule);
  const stops: { slot: HHMM; minutes: number; who: string }[] = [];
  for (const a of appointments) {
    if (a.day !== day || !a.slot || a.status === 'cancelled' || a.status === 'rescheduled' || a.kind === 'virtual') continue;
    const lead = leadsById.get(a.lead_id);
    if (!lead || lead.lat === null || lead.lng === null) continue;
    const minutes = driveMinutes(haversineKm(here, { lat: lead.lat, lng: lead.lng }));
    if (minutes <= NEAR_MINUTES) stops.push({ slot: a.slot, minutes, who: lead.name.replace(/&/g, ' ').trim().split(/\s+/)[0]! });
  }
  slots.forEach((slot, i) => {
    let best: NearHint | null = null;
    for (const s of stops) {
      const j = slots.findIndex((x) => x.key === s.slot);
      if (j < 0 || Math.abs(j - i) > 1) continue;
      if (!best || s.minutes < best.minutes) best = { slot: slot.key, minutes: s.minutes, who: s.who };
    }
    if (best) out.set(slot.key, best);
  });
  return out;
}

export type { BookAction };
