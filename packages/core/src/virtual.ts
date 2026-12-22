/** Virtual presentations, done over the phone. Booked on the same board as visits (booking.ts). */
import { type ChangeSet, type Ctx, DEFAULT_VISIT_MINUTES, emptyChanges, RuleError, stamp } from './booking';
import { clockOf, parseISODate, toISODate, toMinutes } from './dates';
import type { Appointment, Lead } from './schema';

/** He asked to be reminded this long before, and again at the time. */
export const REMIND_MINUTES_BEFORE = 10;

/** When it starts: the exact time, else the start of its slot. */
export function startsAt(a: Pick<Appointment, 'day' | 'exact_time' | 'slot'>): Date | null {
  const time = a.exact_time ?? a.slot;
  if (!time) return null;
  const d = parseISODate(a.day);
  d.setHours(0, toMinutes(time));
  return d;
}

/** Booked virtuals that have not ended, soonest first. The first one is the big card. */
export function upcomingVirtuals<T extends Pick<Appointment, 'kind' | 'status' | 'day' | 'exact_time' | 'slot' | 'length_min'>>(
  appointments: readonly T[],
  now: Date,
): T[] {
  return appointments
    .flatMap((a) => {
      const at = a.kind === 'virtual' && a.status === 'booked' ? startsAt(a) : null;
      return at && at.getTime() + a.length_min * 60_000 > now.getTime() ? [{ a, at }] : [];
    })
    .sort((x, y) => x.at.getTime() - y.at.getTime())
    .map((x) => x.a);
}

/** The reminder times still ahead: 10 minutes before, and at the time. */
export function virtualReminders(a: Pick<Appointment, 'day' | 'exact_time' | 'slot'>, now: Date): Date[] {
  const at = startsAt(a);
  if (!at) return [];
  return [new Date(at.getTime() - REMIND_MINUTES_BEFORE * 60_000), at].filter((d) => d > now);
}

/** "Start one now": on today's list right away, without a seat. */
export function startVirtualNow(lead: Pick<Lead, 'id' | 'name' | 'do_not_contact'> & Partial<Pick<Lead, 'do_not_call'>>, ctx: Ctx): ChangeSet {
  if (lead.do_not_contact) throw new RuleError(`${lead.name} is marked Do not contact.`);
  if (lead.do_not_call) throw new RuleError(`${lead.name} is marked Do not call.`);
  const changes = emptyChanges();
  changes.insert.appointments.push({
    id: ctx.newId(),
    ...stamp(ctx),
    lead_id: lead.id,
    kind: 'virtual',
    day: toISODate(ctx.now),
    slot: null,
    seat: null,
    exact_time: clockOf(ctx.now),
    length_min: DEFAULT_VISIT_MINUTES,
    address: null,
    status: 'booked',
  });
  return changes;
}
