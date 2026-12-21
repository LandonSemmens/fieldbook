/**
 * What happens when a call ends or a visit is logged, as a plan of writes
 * (a ChangeSet) that the data layer applies in one transaction. Pure: no
 * database, no clock, no random ids (they come in through Ctx).
 *
 * Rules (PLAN.md):
 *  - A Lead exists only after a booking or a callback request. A blank
 *    "+ New call" card that ends in no answer, voicemail, not interested or
 *    wrong number saves nothing.
 *  - Booking closes the lead's open callbacks and adds a route stop.
 *  - A visit marked Reschedule creates a new appointment or callback.
 */
import { type HHMM, type ISODate, isHHMM, isISODate, toMinutes } from './dates';
import type {
  Appointment,
  Callback,
  CallOutcome,
  Lead,
  LeadType,
  NewAppointment,
  NewCallAttempt,
  NewCallback,
  NewLead,
  NewRouteDay,
  NewRouteStop,
  NewVisit,
  RouteDay,
  RouteStop,
  VisitOutcome,
} from './schema';
import { checkSeat, type SeatHolder } from './slots';

/** Default visit length until visit types get their own (PLAN: 15-90 min per type). */
export const DEFAULT_VISIT_MINUTES = 45;

export interface Ctx {
  ownerId: string;
  now: Date;
  newId: () => string;
}

/** The rows the rules need to look at. Pass only what is relevant (that lead, those days). */
export interface Existing {
  appointments: readonly SeatHolder[];
  callbacks: readonly Pick<Callback, 'id' | 'lead_id' | 'status'>[];
  routeDays: readonly Pick<RouteDay, 'id' | 'day'>[];
  routeStops: readonly Pick<RouteStop, 'id' | 'route_day_id' | 'ord'>[];
}

export const noExisting = (): Existing => ({ appointments: [], callbacks: [], routeDays: [], routeStops: [] });

export interface Patch<T> {
  id: string;
  patch: Partial<T>;
}

export interface ChangeSet {
  insert: {
    leads: NewLead[];
    call_attempts: NewCallAttempt[];
    callbacks: NewCallback[];
    appointments: NewAppointment[];
    visits: NewVisit[];
    route_days: NewRouteDay[];
    route_stops: NewRouteStop[];
  };
  update: {
    callbacks: Patch<Callback>[];
    appointments: Patch<Appointment>[];
  };
}

export function emptyChanges(): ChangeSet {
  return {
    insert: { leads: [], call_attempts: [], callbacks: [], appointments: [], visits: [], route_days: [], route_stops: [] },
    update: { callbacks: [], appointments: [] },
  };
}

export class RuleError extends Error {
  override name = 'RuleError';
}

/** What he typed on the blank "+ New call" card. */
export interface Draft {
  name: string;
  phone?: string | null;
  address?: string | null;
  sponsor?: string | null;
  possible?: boolean;
  spotIt?: string | null;
  notes?: string | null;
  leadType?: LeadType;
}

export type Person = { lead: Pick<Lead, 'id' | 'name' | 'address'> } | { draft: Draft };

export interface BookAction {
  kind: 'book';
  day: ISODate;
  /** Slot key, e.g. '17:00' for the 5-6 slot. */
  slot: HHMM;
  seat: number;
  exactTime?: HHMM | null;
  address?: string | null;
  lengthMin?: number;
}
export interface CallbackAction {
  kind: 'callback';
  dueDate: ISODate;
  dueTime?: HHMM | null;
  note?: string | null;
}
/** Keys 1, 2, 4, 5 on the board ("No time picked?"). Key 3 is a CallbackAction. */
export type NoTimeOutcome = Extract<CallOutcome, 'no_answer' | 'voicemail' | 'not_interested' | 'wrong_number'>;
export interface OutcomeAction {
  kind: 'outcome';
  outcome: NoTimeOutcome;
  notes?: string | null;
}
export type CallAction = BookAction | CallbackAction | OutcomeAction;

export interface CallResult {
  /** False when nothing was written (a new person who did not book or ask for a callback). */
  saved: boolean;
  leadId: string | null;
  changes: ChangeSet;
}

function stamp(ctx: Ctx) {
  const iso = ctx.now.toISOString();
  return { owner_id: ctx.ownerId, created_at: iso, updated_at: iso };
}

/** Throws unless every new lead in the change set comes with a booking or a callback. */
export function assertLeadRule(changes: ChangeSet): void {
  for (const lead of changes.insert.leads) {
    const booked = changes.insert.appointments.some((a) => a.lead_id === lead.id);
    const callback = changes.insert.callbacks.some((c) => c.lead_id === lead.id);
    if (!booked && !callback)
      throw new RuleError(`${lead.name} can only be saved after booking a time or asking for a callback.`);
  }
}

function newLeadFromDraft(draft: Draft, ctx: Ctx): NewLead {
  const name = draft.name.trim();
  if (!name) throw new RuleError('Add a name before booking.');
  return {
    id: ctx.newId(),
    ...stamp(ctx),
    name,
    phone: draft.phone?.trim() || null,
    address: draft.address?.trim() || null,
    sponsor_text: draft.sponsor?.trim() || null,
    possible: draft.possible ? 1 : 0,
    spot_it: draft.spotIt?.trim() || null,
    notes: draft.notes?.trim() || null,
    lead_type: draft.leadType ?? 'referral',
    source: 'call',
    do_not_contact: 0,
  };
}

/** Close every open callback for the lead (booking, a new callback, or an end-of-list outcome). */
function closeOpenCallbacks(
  leadId: string,
  status: Callback['status'],
  existing: Existing,
  ctx: Ctx,
  changes: ChangeSet,
  appointmentId: string | null = null,
) {
  const iso = ctx.now.toISOString();
  for (const cb of existing.callbacks) {
    if (cb.lead_id !== leadId || cb.status !== 'open') continue;
    changes.update.callbacks.push({
      id: cb.id,
      patch: { status, closed_at: iso, updated_at: iso, ...(appointmentId ? { appointment_id: appointmentId } : {}) },
    });
  }
}

/** Seat check + appointment + callbacks closed + route stop. Returns the new appointment id. */
function addBooking(
  lead: { id: string; address: string | null | undefined },
  action: BookAction,
  existing: Existing,
  ctx: Ctx,
  changes: ChangeSet,
  extra: Partial<NewAppointment> = {},
  ignoreAppointmentId?: string,
): string {
  if (!isISODate(action.day)) throw new RuleError(`Not a date: ${action.day}`);
  const pending = [...existing.appointments, ...(changes.insert.appointments as SeatHolder[])];
  const check = checkSeat(action.day, action.slot, action.seat, pending, ignoreAppointmentId);
  if (!check.ok) throw new RuleError(check.reason);
  const { slot } = check;
  const exact = action.exactTime ?? null;
  if (exact !== null) {
    if (!isHHMM(exact)) throw new RuleError(`Not a time: ${exact}`);
    const t = toMinutes(exact);
    if (t < toMinutes(slot.start) || t >= toMinutes(slot.end))
      throw new RuleError(`${exact} is outside the ${slot.label} slot.`);
  }

  const appointmentId = ctx.newId();
  changes.insert.appointments.push({
    id: appointmentId,
    ...stamp(ctx),
    lead_id: lead.id,
    day: action.day,
    slot: slot.key,
    seat: action.seat,
    exact_time: exact,
    length_min: action.lengthMin ?? DEFAULT_VISIT_MINUTES,
    address: action.address?.trim() || lead.address || null,
    status: 'booked',
    ...extra,
  });

  closeOpenCallbacks(lead.id, 'booked', existing, ctx, changes, appointmentId);

  // Route stop on that day's route (made if it does not exist yet).
  let routeDayId =
    existing.routeDays.find((r) => r.day === action.day)?.id ??
    changes.insert.route_days.find((r) => r.day === action.day)?.id;
  if (!routeDayId) {
    routeDayId = ctx.newId();
    changes.insert.route_days.push({ id: routeDayId, ...stamp(ctx), day: action.day, planner: 'rough' });
  }
  const ords = [...existing.routeStops, ...changes.insert.route_stops]
    .filter((s) => s.route_day_id === routeDayId)
    .map((s) => s.ord);
  changes.insert.route_stops.push({
    id: ctx.newId(),
    ...stamp(ctx),
    route_day_id: routeDayId,
    ord: (ords.length ? Math.max(...ords) : 0) + 1,
    arrival: exact,
    window_start: slot.start,
    window_end: slot.end,
    locked: 0,
    appointment_id: appointmentId,
    lead_id: lead.id,
    status: 'planned',
  });
  return appointmentId;
}

function addCallback(leadId: string, action: CallbackAction, existing: Existing, ctx: Ctx, changes: ChangeSet) {
  if (!isISODate(action.dueDate)) throw new RuleError(`Not a date: ${action.dueDate}`);
  if (action.dueTime && !isHHMM(action.dueTime)) throw new RuleError(`Not a time: ${action.dueTime}`);
  // A new callback replaces any open one for the same person.
  closeOpenCallbacks(leadId, 'done', existing, ctx, changes);
  changes.insert.callbacks.push({
    id: ctx.newId(),
    ...stamp(ctx),
    lead_id: leadId,
    due_date: action.dueDate,
    due_time: action.dueTime ?? null,
    status: 'open',
    note: action.note?.trim() || null,
  });
}

const ATTEMPT_OUTCOME: Record<CallAction['kind'], CallOutcome | null> = {
  book: 'booked',
  callback: 'callback',
  outcome: null,
};

/** End of a call on the Call Clinic screen. */
export function resolveCall(person: Person, action: CallAction, existing: Existing, ctx: Ctx): CallResult {
  const changes = emptyChanges();

  if ('draft' in person && action.kind === 'outcome') {
    // Not booked, no callback: the blank card is thrown away.
    return { saved: false, leadId: null, changes };
  }

  let lead: { id: string; address: string | null | undefined };
  if ('draft' in person) {
    const row = newLeadFromDraft(person.draft, ctx);
    changes.insert.leads.push(row);
    lead = { id: row.id, address: row.address };
  } else {
    lead = { id: person.lead.id, address: person.lead.address };
  }

  if (action.kind === 'book') addBooking(lead, action, existing, ctx, changes);
  else if (action.kind === 'callback') addCallback(lead.id, action, existing, ctx, changes);
  else if (action.outcome === 'not_interested' || action.outcome === 'wrong_number')
    closeOpenCallbacks(lead.id, 'cancelled', existing, ctx, changes);

  changes.insert.call_attempts.push({
    id: ctx.newId(),
    ...stamp(ctx),
    lead_id: lead.id,
    at: ctx.now.toISOString(),
    outcome: ATTEMPT_OUTCOME[action.kind] ?? (action as OutcomeAction).outcome,
    notes: action.kind === 'outcome' ? (action.notes?.trim() || null) : null,
  });

  assertLeadRule(changes);
  return { saved: true, leadId: lead.id, changes };
}

export interface VisitInput {
  lead: Pick<Lead, 'id' | 'address'>;
  /** Empty for a door knock. */
  appointment?: Pick<Appointment, 'id'> | null;
  outcome: VisitOutcome;
  notes?: string | null;
  /** Required for Reschedule: the new time, or a callback to set one. */
  next?: BookAction | CallbackAction;
}

/** A visit outcome in Field mode. */
export function recordVisit(input: VisitInput, existing: Existing, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  const iso = ctx.now.toISOString();
  const { lead, appointment, outcome } = input;

  if (outcome === 'reschedule' && !input.next)
    throw new RuleError('A reschedule needs a new time or a callback.');

  changes.insert.visits.push({
    id: ctx.newId(),
    ...stamp(ctx),
    lead_id: lead.id,
    appointment_id: appointment?.id ?? null,
    at: iso,
    outcome,
    notes: input.notes?.trim() || null,
    next_step: input.next ? (input.next.kind === 'book' ? 'new appointment' : 'callback') : null,
  });

  if (appointment) {
    changes.update.appointments.push({
      id: appointment.id,
      patch: { status: outcome === 'reschedule' ? 'rescheduled' : 'done', updated_at: iso },
    });
  }

  if (input.next?.kind === 'book') {
    addBooking(
      lead,
      input.next,
      existing,
      ctx,
      changes,
      { rescheduled_from: appointment?.id ?? null },
      appointment?.id,
    );
  } else if (input.next?.kind === 'callback') {
    addCallback(lead.id, input.next, existing, ctx, changes);
  }
  return changes;
}
