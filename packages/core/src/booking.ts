/**
 * What happens when a call ends or a visit is logged, as a plan of writes
 * (a ChangeSet) that the data layer applies in one transaction. Pure: no
 * database, no clock, no random ids (they come in through Ctx).
 *
 * Rules (PLAN.md):
 *  - A Lead exists only after a booking, a callback request, or sitting down
 *    with them at the door (knock.ts). A blank "+ New call" card that ends in no answer, voicemail, not interested or
 *    wrong number saves nothing.
 *  - Booking closes the lead's open callbacks and adds a route stop.
 *  - A virtual takes a seat but adds no route stop: there is nothing to drive to.
 *  - A visit marked Reschedule creates a new appointment or callback.
 *  - last_met_at moves only on a visit or virtual where they met.
 *  - A COD or OPAI form stays on the list until he taps COD signed or OPAI
 *    signed (forms.ts adds it).
 */
import { type HHMM, type ISODate, isHHMM, isISODate, parseTimestamp, toMinutes } from './dates';
import type {
  AiChange,
  Appointment,
  AppointmentKind,
  CallAttempt,
  Callback,
  CallOutcome,
  Door,
  Fact,
  Lead,
  LeadType,
  Place,
  NewAiChange,
  NewAppointment,
  NewCallAttempt,
  NewCallback,
  NewDoor,
  NewFact,
  NewLead,
  NewPlace,
  NewRouteDay,
  NewRouteStop,
  NewSale,
  NewVisit,
  NewTextRow,
  RouteDay,
  RouteStop,
  Sale,
  SourceDoc,
  TextRow,
  NewSourceDoc,
  Visit,
  VisitOutcome,
} from './schema';
import { checkSeat, type Schedule, type SeatHolder, slotForAnyTime } from './slots';
import { normalizePhone } from './duplicates';
import { nextTry } from './tries';
import { type CallRow, callRow, linkCalls } from './called-before';

/** Default visit length until visit types get their own (PLAN: 15-90 min per type). */
export const DEFAULT_VISIT_MINUTES = 45;

export interface Ctx {
  ownerId: string;
  now: Date;
  newId: () => string;
  /** His hours, seats and visit length from Settings. Left out: his paper's defaults. */
  schedule?: Schedule;
}

/** The rows the rules need to look at. Pass only what is relevant (that lead, those days). */
export interface Existing {
  appointments: readonly (SeatHolder & Partial<Pick<Appointment, 'lead_id' | 'kind'>>)[];
  callbacks: readonly (Pick<Callback, 'id' | 'lead_id' | 'status'> & Partial<Pick<Callback, 'due_date' | 'due_time'>>)[];
  routeDays: readonly Pick<RouteDay, 'id' | 'day'>[];
  routeStops: readonly Pick<RouteStop, 'id' | 'route_day_id' | 'ord'>[];
  /** His call history, so a person who books later gets their earlier calls (called-before.ts). */
  calls?: readonly CallRow[];
  /** When he said someone else has a number now, by number. Calls before it stay behind. */
  released?: Readonly<Record<string, string>>;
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
    places: NewPlace[];
    doors: NewDoor[];
    sales: NewSale[];
    facts: NewFact[];
    source_docs: NewSourceDoc[];
    ai_changes: NewAiChange[];
    texts: NewTextRow[];
  };
  update: {
    leads: Patch<Lead>[];
    callbacks: Patch<Callback>[];
    appointments: Patch<Appointment>[];
    places: Patch<Place>[];
    doors: Patch<Door>[];
    facts: Patch<Fact>[];
    source_docs: Patch<SourceDoc>[];
    call_attempts: Patch<CallAttempt>[];
    visits: Patch<Visit>[];
    sales: Patch<Sale>[];
    route_days: Patch<RouteDay>[];
    route_stops: Patch<RouteStop>[];
    ai_changes: Patch<AiChange>[];
    texts: Patch<TextRow>[];
  };
}

export function emptyChanges(): ChangeSet {
  return {
    insert: {
      leads: [],
      call_attempts: [],
      callbacks: [],
      appointments: [],
      visits: [],
      route_days: [],
      route_stops: [],
      places: [],
      doors: [],
      sales: [],
      facts: [],
      source_docs: [],
      ai_changes: [],
      texts: [],
    },
    update: {
      leads: [],
      callbacks: [],
      appointments: [],
      places: [],
      doors: [],
      facts: [],
      source_docs: [],
      call_attempts: [],
      visits: [],
      sales: [],
      route_days: [],
      route_stops: [],
      ai_changes: [],
      texts: [],
    },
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

export type Person = { lead: Pick<Lead, 'id' | 'name' | 'address'> & Partial<Pick<Lead, 'do_not_call' | 'phone'>> } | { draft: Draft };

export interface BookAction {
  kind: 'book';
  /** The board's Visit / Virtual switch. Visit when left out. */
  as?: AppointmentKind;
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

export function stamp(ctx: Ctx) {
  const iso = ctx.now.toISOString();
  return { owner_id: ctx.ownerId, created_at: iso, updated_at: iso };
}

/** Throws unless every new lead comes with a booking, a callback, or sitting down (an appointment without a seat). */
export function assertLeadRule(changes: ChangeSet): void {
  for (const lead of changes.insert.leads) {
    const booked = changes.insert.appointments.some((a) => a.lead_id === lead.id);
    const callback = changes.insert.callbacks.some((c) => c.lead_id === lead.id);
    if (!booked && !callback)
      throw new RuleError(`${lead.name} can only be saved after booking a time, asking for a callback or sitting down.`);
  }
}

export function newLeadFromDraft(draft: Draft, ctx: Ctx): NewLead {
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
export function closeOpenCallbacks(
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

/** Seat check + appointment + callbacks closed + route stop (not for a virtual). Returns the new appointment id. */
export function addBooking(
  lead: { id: string; address: string | null | undefined },
  action: BookAction,
  existing: Existing,
  ctx: Ctx,
  changes: ChangeSet,
  extra: Partial<NewAppointment> = {},
  ignoreAppointmentId?: string,
): string {
  if (!isISODate(action.day)) throw new RuleError(`Not a date: ${action.day}`);
  const kind = action.as ?? 'visit';
  const pending = [...existing.appointments, ...(changes.insert.appointments as SeatHolder[])];
  const check = checkSeat(action.day, action.slot, action.seat, pending, ignoreAppointmentId, ctx.schedule);
  if (!check.ok) throw new RuleError(check.reason);
  const { slot } = check;
  const exact = action.exactTime ?? null;
  if (exact !== null) {
    if (!isHHMM(exact)) throw new RuleError(`Not a time: ${exact}`);
    if (slotForAnyTime(action.day, exact, ctx.schedule).key !== slot.key)
      throw new RuleError(`${exact} is outside the ${slot.label} slot.`);
  }

  const appointmentId = ctx.newId();
  changes.insert.appointments.push({
    id: appointmentId,
    ...stamp(ctx),
    lead_id: lead.id,
    kind,
    day: action.day,
    slot: slot.key,
    seat: action.seat,
    exact_time: exact,
    length_min: action.lengthMin ?? ctx.schedule?.visitMinutes ?? DEFAULT_VISIT_MINUTES,
    // The printed sheet writes "Virtual" where the address goes.
    address: kind === 'virtual' ? null : action.address?.trim() || lead.address || null,
    status: 'booked',
    ...extra,
  });

  closeOpenCallbacks(lead.id, 'booked', existing, ctx, changes, appointmentId);
  if (kind !== 'virtual')
    addRouteStop({ leadId: lead.id, appointmentId, day: action.day, arrival: exact, start: slot.start, end: slot.end }, existing, ctx, changes);
  return appointmentId;
}

/** A stop at the end of that day's route. Makes the route day if it does not exist yet. */
export function addRouteStop(
  stop: { leadId: string; appointmentId: string; day: ISODate; arrival?: HHMM | null; start?: HHMM | null; end?: HHMM | null },
  existing: Existing,
  ctx: Ctx,
  changes: ChangeSet,
) {

  let routeDayId =
    existing.routeDays.find((r) => r.day === stop.day)?.id ?? changes.insert.route_days.find((r) => r.day === stop.day)?.id;
  if (!routeDayId) {
    routeDayId = ctx.newId();
    changes.insert.route_days.push({ id: routeDayId, ...stamp(ctx), day: stop.day, planner: 'rough' });
  }
  const ords = [...existing.routeStops, ...changes.insert.route_stops]
    .filter((s) => s.route_day_id === routeDayId)
    .map((s) => s.ord);
  changes.insert.route_stops.push({
    id: ctx.newId(),
    ...stamp(ctx),
    route_day_id: routeDayId,
    ord: (ords.length ? Math.max(...ords) : 0) + 1,
    arrival: stop.arrival ?? null,
    window_start: stop.start ?? null,
    window_end: stop.end ?? null,
    locked: 0,
    appointment_id: stop.appointmentId,
    lead_id: stop.leadId,
    status: 'planned',
  });
}

export function addCallback(leadId: string, action: CallbackAction, existing: Existing, ctx: Ctx, changes: ChangeSet) {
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

/** What the call box knows besides the action: the script he followed and how long it ran. */
export interface CallExtras {
  scriptId?: string | null;
  durationS?: number | null;
  /** An AI app is booking them or setting a callback for him and nobody dialed, so it is not one of his Dials. */
  noCall?: boolean;
  /** The number he actually dialed, when it is not the one saved on the person. */
  phone?: string | null;
  /** The door, when he called someone he found knocking. */
  doorId?: string | null;
}

/** End of a call on the Call Clinic screen. */
export function resolveCall(person: Person, action: CallAction, existing: Existing, ctx: Ctx, extras: CallExtras = {}): CallResult {
  const changes = emptyChanges();

  if ('draft' in person && action.kind === 'outcome') {
    // Not booked, no callback: no lead is made, but the call is remembered by its number and counts as a dial.
    if (!extras.noCall)
      changes.insert.call_attempts.push(
        callRow({ leadId: null, phone: extras.phone ?? person.draft.phone, name: person.draft.name, doorId: extras.doorId, outcome: action.outcome, notes: action.notes, scriptId: extras.scriptId, durationS: extras.durationS }, ctx),
      );
    return { saved: false, leadId: null, changes };
  }

  let lead: { id: string; address: string | null | undefined };
  if ('draft' in person) {
    const row = newLeadFromDraft(person.draft, ctx);
    changes.insert.leads.push(row);
    lead = { id: row.id, address: row.address };
  } else {
    lead = { id: person.lead.id, address: person.lead.address };
    // DNC: the visit stays, but no calls, no callbacks and no phone presentations.
    if (person.lead.do_not_call && !(action.kind === 'book' && action.as !== 'virtual'))
      throw new RuleError(`${person.lead.name} is marked Do not call.`);
  }

  if (action.kind === 'book') addBooking(lead, action, existing, ctx, changes);
  else if (action.kind === 'callback') addCallback(lead.id, action, existing, ctx, changes);
  else if (action.outcome === 'not_interested' || action.outcome === 'wrong_number')
    closeOpenCallbacks(lead.id, 'cancelled', existing, ctx, changes);
  else tryAgain(lead.id, action.outcome, existing, ctx, changes);

  const phone = extras.phone ?? ('draft' in person ? person.draft.phone : person.lead.phone);
  if (!extras.noCall)
    changes.insert.call_attempts.push(
      callRow(
        {
          leadId: lead.id,
          phone,
          doorId: extras.doorId,
          outcome: ATTEMPT_OUTCOME[action.kind] ?? (action as OutcomeAction).outcome,
          notes: action.kind === 'outcome' ? action.notes : null,
          scriptId: extras.scriptId,
          durationS: extras.durationS,
        },
        ctx,
      ),
    );
  // A new person who books: the calls he made to their number before now belong to them.
  const nn = normalizePhone(phone);
  if ('draft' in person && existing.calls && nn) changes.update.call_attempts.push(...linkCalls(existing.calls, phone, { id: lead.id, name: person.draft.name }, existing.released?.[nn] ?? null, ctx));

  assertLeadRule(changes);
  return { saved: true, leadId: lead.id, changes };
}

/**
 * No answer or voicemail on someone he already has: the callback moves to the
 * next try (one callback per person), or one is made if they had none.
 */
function tryAgain(leadId: string, outcome: 'no_answer' | 'voicemail', existing: Existing, ctx: Ctx, changes: ChangeSet) {
  const open = existing.callbacks.find((c) => c.lead_id === leadId && c.status === 'open');
  const next = nextTry(outcome, ctx.now, open?.due_time);
  if (open) {
    changes.update.callbacks.push({ id: open.id, patch: { due_date: next.date, due_time: next.time, updated_at: ctx.now.toISOString() } });
    return;
  }
  addCallback(leadId, { kind: 'callback', dueDate: next.date, dueTime: next.time }, existing, ctx, changes);
}

/** What came out of it. Counts are whole numbers; bb is the actual sale, like 13.15. */
export interface SaleInput {
  adp?: number;
  dc?: number;
  wk?: number;
  refs?: number;
  /** The referrals were written on paper. */
  paper?: boolean;
  bb?: number | null;
  /** The day their first payment comes out. */
  draftOn?: ISODate | null;
  /** The group message as he left it. */
  message?: string | null;
}

export interface VisitInput {
  lead: Pick<Lead, 'id' | 'address'> & Partial<Pick<Lead, 'last_met_at'>>;
  /** Empty for a visit that was never on a day. */
  appointment?: (Pick<Appointment, 'id'> & Partial<Pick<Appointment, 'kind'>>) | null;
  outcome: VisitOutcome;
  /** The name of a button he added himself. It is saved as Thinking when they met and No show when they didn't, under his own name for it. */
  label?: string | null;
  /**
   * Did he actually meet them? Closed, Thinking, COD signed and OPAI signed
   * always count as met and No show never does. Only Reschedule asks: they may
   * have rescheduled face to face (true) or by text (left out).
   */
  met?: boolean;
  notes?: string | null;
  /** Closed, COD signed and OPAI signed. */
  sale?: SaleInput;
  /** Their door, if he found them knocking. Closed turns its tile solid green. */
  doorId?: string | null;
  /** Required for Reschedule: the new time, or a callback to set one. */
  next?: BookAction | CallbackAction;
}

const SALE_KIND: Partial<Record<VisitOutcome, 'new' | 'cod' | 'opai'>> = { closed: 'new', cod_signed: 'cod', opai_signed: 'opai' };
/** The outcome that clears each kind of form. */
const FORM_DONE: Partial<Record<AppointmentKind, VisitOutcome>> = { cod: 'cod_signed', opai: 'opai_signed' };

/** The counts, checked. Used when a sale is saved and each time he changes one. */
export function saleCounts(sale: SaleInput): Partial<Sale> {
  const out: Partial<Sale> = {};
  for (const key of ['adp', 'dc', 'wk', 'refs'] as const) {
    const n = sale[key];
    if (n === undefined) continue;
    if (!Number.isInteger(n) || n < 0) throw new RuleError(`${key} must be a whole number, 0 or more.`);
    out[key] = n;
  }
  if (sale.bb !== undefined) {
    if (sale.bb !== null && (!Number.isFinite(sale.bb) || sale.bb < 0)) throw new RuleError('bb must be a number, 0 or more.');
    out.bb = sale.bb;
  }
  if (sale.paper !== undefined) out.paper = sale.paper ? 1 : 0;
  if (sale.draftOn !== undefined) {
    if (sale.draftOn && !isISODate(sale.draftOn)) throw new RuleError('That isn’t a day. Pick the first draft date again.');
    out.draft_on = sale.draftOn || null;
  }
  if (sale.message !== undefined) out.message = sale.message?.trim() || null;
  return out;
}

function saleRow(input: VisitInput, visitId: string, ctx: Ctx): NewSale | null {
  const kind = SALE_KIND[input.outcome];
  const sale = input.sale;
  if (!kind) {
    if (sale) throw new RuleError('Counts only go with Closed, COD signed or OPAI signed.');
    return null;
  }
  return {
    id: ctx.newId(),
    ...stamp(ctx),
    lead_id: input.lead.id,
    visit_id: visitId,
    at: ctx.now.toISOString(),
    kind,
    adp: 0,
    dc: 0,
    wk: 0,
    refs: 0,
    bb: null,
    virtual: input.appointment?.kind === 'virtual' ? 1 : 0,
    ...saleCounts(sale ?? {}),
  };
}

/** A COD or OPAI form to sign: on the day without a seat, and there until it is signed. */
export const isForm = (kind: AppointmentKind): boolean => kind in FORM_DONE;

/** One of the six outcomes, after a visit or a virtual. */
export function recordVisit(input: VisitInput, existing: Existing, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  const iso = ctx.now.toISOString();
  const { lead, appointment, outcome } = input;
  const kind = appointment?.kind ?? 'visit';

  if (outcome === 'reschedule' && !input.next)
    throw new RuleError('A reschedule needs a new time or a callback.');

  const met = outcome === 'reschedule' ? input.met === true : outcome !== 'no_show';
  const visitId = ctx.newId();
  changes.insert.visits.push({
    id: visitId,
    ...stamp(ctx),
    lead_id: lead.id,
    appointment_id: appointment?.id ?? null,
    at: iso,
    outcome,
    met: met ? 1 : 0,
    notes: input.notes?.trim() || null,
    next_step: input.next ? (input.next.kind === 'book' ? 'new appointment' : 'callback') : null,
    ...(input.label?.trim() ? { label: input.label.trim() } : {}),
  });

  // The 1-year clock starts over. It never moves backwards.
  if (met && (!lead.last_met_at || parseTimestamp(lead.last_met_at) < ctx.now))
    changes.update.leads.push({ id: lead.id, patch: { last_met_at: iso, checkin_later_until: null, updated_at: iso } });

  const sale = saleRow(input, visitId, ctx);
  if (sale) changes.insert.sales.push(sale);
  if (outcome === 'closed' && input.doorId)
    changes.update.doors.push({ id: input.doorId, patch: { status: 'closed', updated_at: iso } });

  // A form that did not get signed is still waiting, so its appointment stays open.
  const stillToSign = isForm(kind) && outcome !== FORM_DONE[kind] && outcome !== 'reschedule';
  if (appointment && !stillToSign) {
    const status = outcome === 'reschedule' ? 'rescheduled' : outcome === 'no_show' ? 'no_show' : 'done';
    changes.update.appointments.push({ id: appointment.id, patch: { status, updated_at: iso } });
  }
  const signed = outcome === 'cod_signed' ? 'cod' : outcome === 'opai_signed' ? 'opai' : null;
  if (signed) {
    // Signed during another visit: the waiting form comes off the day too.
    for (const a of existing.appointments)
      if (a.kind === signed && a.lead_id === lead.id && a.status === 'booked' && a.id !== appointment?.id)
        changes.update.appointments.push({ id: a.id, patch: { status: 'done', updated_at: iso } });
  }

  const moved = outcome === 'reschedule';
  if (input.next?.kind === 'book') {
    addBooking(
      lead,
      // A moved virtual stays a virtual, and a moved form stays a form.
      { ...input.next, as: input.next.as ?? (moved ? kind : 'visit') },
      existing,
      ctx,
      changes,
      { rescheduled_from: moved ? (appointment?.id ?? null) : null },
      moved ? appointment?.id : undefined,
    );
  } else if (input.next?.kind === 'callback') {
    if (moved && isForm(kind)) throw new RuleError('Pick a new day for the form, so it stays on the list.');
    addCallback(lead.id, input.next, existing, ctx, changes);
  }
  return changes;
}
