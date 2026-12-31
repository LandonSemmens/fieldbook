/**
 * Moving and cancelling a booking before it happens. The same row moves, so
 * its history stays with it. (Rescheduling a visit that was missed is
 * different: booking.ts recordVisit makes a new booking for it.)
 */
import { addRouteStop, type ChangeSet, type Ctx, emptyChanges, type Existing, RuleError } from './booking';
import { type HHMM, type ISODate, isHHMM, isISODate, toMinutes } from './dates';
import type { Appointment, RouteStop } from './schema';
import { checkSeat, firstOpenSeat, slotForAnyTime } from './slots';

type Booked = Pick<Appointment, 'id' | 'lead_id' | 'kind' | 'day' | 'slot' | 'seat' | 'exact_time' | 'status'>;
export interface ExistingStops extends Existing {
  routeStops: readonly (Pick<RouteStop, 'id' | 'route_day_id' | 'ord' | 'appointment_id'> & Partial<Pick<RouteStop, 'status'>>)[];
}

export interface MoveInput {
  day: ISODate;
  /** Both empty for a form to sign, which has no seat. */
  slot: HHMM | null;
  seat: number | null;
  exactTime?: HHMM | null;
}

const stopsOf = (a: Booked, existing: ExistingStops) => existing.routeStops.filter((s) => s.appointment_id === a.id && s.status !== 'skipped' && s.status !== 'done');

export function moveAppointment(a: Booked, to: MoveInput, existing: ExistingStops, ctx: Ctx): ChangeSet {
  if (a.status !== 'booked') throw new RuleError('Only a booking that hasn’t happened yet can be moved.');
  if (!isISODate(to.day)) throw new RuleError(`Not a date: ${to.day}`);
  const exact = to.exactTime ?? null;
  if (exact !== null && !isHHMM(exact)) throw new RuleError(`Not a time: ${exact}`);
  let end: HHMM | null = null;
  if (to.slot === null || to.seat === null) {
    if (a.slot !== null) throw new RuleError('Pick a time slot and a seat.');
  } else {
    const check = checkSeat(to.day, to.slot, to.seat, existing.appointments, a.id, ctx.schedule);
    if (!check.ok) throw new RuleError(check.reason);
    end = check.slot.end;
    if (exact !== null && (toMinutes(exact) < toMinutes(check.slot.start) || toMinutes(exact) >= toMinutes(end)))
      throw new RuleError(`${exact} is outside the ${check.slot.label} slot.`);
  }

  const iso = ctx.now.toISOString();
  const changes = emptyChanges();
  changes.update.appointments.push({ id: a.id, patch: { day: to.day, slot: to.slot, seat: to.seat, exact_time: exact, updated_at: iso } });
  if (a.kind === 'virtual') return changes;
  const window = { arrival: exact, window_start: to.slot, window_end: end };
  const stops = stopsOf(a, existing);
  if (to.day === a.day) for (const s of stops) changes.update.route_stops.push({ id: s.id, patch: { ...window, updated_at: iso } });
  else {
    for (const s of stops) changes.update.route_stops.push({ id: s.id, patch: { status: 'skipped', updated_at: iso } });
    addRouteStop({ leadId: a.lead_id, appointmentId: a.id, day: to.day, arrival: exact, start: to.slot, end }, existing, ctx, changes);
  }
  return changes;
}

/**
 * After he changed his hours: everyone ahead with an exact time goes in the slot
 * that now holds it. 2:30 in 12-3 belongs in 2-3 once he works by the hour. Their
 * day and time stay the same. When that slot is full they stay where they were.
 * `ctx.schedule` is the new one.
 */
export function fitToHours(existing: Omit<ExistingStops, 'appointments'> & { appointments: readonly Booked[] }, today: ISODate, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  let appointments: readonly Booked[] = existing.appointments;
  for (const a of existing.appointments) {
    if (a.status !== 'booked' || a.day < today || !a.slot || !a.exact_time) continue;
    const slot = slotForAnyTime(a.day, a.exact_time, ctx.schedule).key;
    if (slot === a.slot) continue;
    const seat = firstOpenSeat(a.day, slot, appointments, ctx.schedule);
    if (seat === null) continue;
    const moved = moveAppointment(a, { day: a.day, slot, seat, exactTime: a.exact_time }, { ...existing, appointments }, ctx);
    changes.update.appointments.push(...moved.update.appointments);
    changes.update.route_stops.push(...moved.update.route_stops);
    appointments = appointments.map((b) => (b.id === a.id ? { ...b, slot, seat } : b));
  }
  return changes;
}

/** Frees the seat. The booking stays in their history. */
export function cancelAppointment(a: Booked, existing: ExistingStops, ctx: Ctx): ChangeSet {
  if (a.status !== 'booked') throw new RuleError('Only a booking that hasn’t happened yet can be cancelled.');
  const iso = ctx.now.toISOString();
  const changes = emptyChanges();
  changes.update.appointments.push({ id: a.id, patch: { status: 'cancelled', updated_at: iso } });
  for (const s of stopsOf(a, existing)) changes.update.route_stops.push({ id: s.id, patch: { status: 'skipped', updated_at: iso } });
  return changes;
}
