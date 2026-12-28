/**
 * Editing a person by hand, on their own page: their details, their bookings,
 * their callbacks and what is good to know. Pure, like the other rules: each
 * one gives back a change set that the app applies in one go, and Undo takes
 * it back out with revertChanges().
 *
 * Health details are refused here too, in every free-text box.
 */
import { addCallback, type ChangeSet, closeOpenCallbacks, type Ctx, emptyChanges, type Existing, RuleError } from './booking';
import { type HHMM, type ISODate, isHHMM, isISODate } from './dates';
import { type ExistingStops, moveAppointment } from './appointments';
import { refusedAs, sameFact } from './facts';
import { LEAD_TYPES, type Appointment, type Callback, type Fact, type FactKind, type Lead, type LeadType, type Visit } from './schema';
import { checkSeat, firstOpenSeat, slotForAnyTime } from './slots';

/** What he can change on the details. Left out = leave as it is. Empty text = clear it. */
export interface PersonEdit {
  name?: string;
  phone?: string | null;
  address?: string | null;
  sponsor?: string | null;
  possible?: boolean;
  /** What to look for: a car, a house. */
  spotIt?: string | null;
  notes?: string | null;
  leadType?: LeadType;
  doNotCall?: boolean;
  doNotContact?: boolean;
}

const HEALTH = 'Health details are never saved in Fieldbook. Leave that part out.';

/** Throws a plain sentence if any of these is about health. */
export function refuseHealth(...texts: (string | null | undefined)[]): void {
  if (texts.some((t) => t && refusedAs(t) === 'health')) throw new RuleError(HEALTH);
}

const clean = (v: string | null | undefined): string | null => v?.trim().replace(/[ \t]+\n/g, '\n') || null;

type Fields = Pick<Lead, 'name' | 'phone' | 'address' | 'sponsor_text' | 'spot_it' | 'notes' | 'possible' | 'lead_type' | 'do_not_call' | 'do_not_contact'>;

/** The fields that would change, as a lead patch. Empty when nothing would. */
export function personPatch(lead: Fields, edit: PersonEdit): Partial<Lead> {
  const patch: Partial<Lead> = {};
  const text = (key: 'phone' | 'address' | 'sponsor_text' | 'spot_it' | 'notes', value: string | null | undefined) => {
    if (value === undefined) return;
    const to = clean(value);
    if (to !== (lead[key] ?? null)) patch[key] = to;
  };
  if (edit.name !== undefined) {
    const name = edit.name.trim().replace(/\s+/g, ' ');
    if (!name) throw new RuleError('A person needs a name.');
    if (name !== lead.name) patch.name = name;
  }
  text('phone', edit.phone);
  text('address', edit.address);
  text('sponsor_text', edit.sponsor);
  text('spot_it', edit.spotIt);
  text('notes', edit.notes);
  if (edit.possible !== undefined && (edit.possible ? 1 : 0) !== lead.possible) patch.possible = edit.possible ? 1 : 0;
  if (edit.leadType !== undefined) {
    if (!(LEAD_TYPES as readonly string[]).includes(edit.leadType)) throw new RuleError(`${edit.leadType} isn't a kind of lead.`);
    if (edit.leadType !== lead.lead_type) patch.lead_type = edit.leadType;
  }
  if (edit.doNotCall !== undefined && (edit.doNotCall ? 1 : 0) !== lead.do_not_call) patch.do_not_call = edit.doNotCall ? 1 : 0;
  if (edit.doNotContact !== undefined && (edit.doNotContact ? 1 : 0) !== lead.do_not_contact) patch.do_not_contact = edit.doNotContact ? 1 : 0;
  refuseHealth(patch.name, patch.address, patch.sponsor_text, patch.spot_it, patch.notes);
  return patch;
}

/**
 * Saves his edits to the details. The old map point goes with an old address
 * (it gets looked up again), and turning on Do not call or Do not contact
 * closes the callbacks they had, since nobody should ring them.
 */
export function editPerson(lead: Lead, edit: PersonEdit, existing: Pick<Existing, 'callbacks'>, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  const patch = personPatch(lead, edit);
  if (!Object.keys(patch).length) return changes;
  if ('address' in patch) Object.assign(patch, { lat: null, lng: null, geo_source: null });
  changes.update.leads.push({ id: lead.id, patch: { ...patch, updated_at: ctx.now.toISOString() } });
  if (patch.do_not_call === 1 || patch.do_not_contact === 1)
    closeOpenCallbacks(lead.id, 'cancelled', { appointments: [], routeDays: [], routeStops: [], callbacks: existing.callbacks }, ctx, changes);
  return changes;
}

/** What he wants to remember from a visit he already marked. */
export function noteVisit(visit: Pick<Visit, 'id'>, text: string, ctx: Ctx): ChangeSet {
  const notes = clean(text);
  refuseHealth(notes);
  const changes = emptyChanges();
  changes.update.visits.push({ id: visit.id, patch: { notes, updated_at: ctx.now.toISOString() } });
  return changes;
}

/**
 * Takes someone off his list (and brings them back). They are hidden, never
 * deleted: their history stays, and hiding closes their callbacks, since there
 * is nobody to call. Bringing them back does not reopen those.
 */
export function setOffList(lead: Pick<Lead, 'id' | 'archived_at'>, off: boolean, existing: Pick<Existing, 'callbacks'>, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  if (off === Boolean(lead.archived_at)) return changes;
  const iso = ctx.now.toISOString();
  changes.update.leads.push({ id: lead.id, patch: { archived_at: off ? iso : null, updated_at: iso } });
  if (off) closeOpenCallbacks(lead.id, 'cancelled', { appointments: [], routeDays: [], routeStops: [], callbacks: existing.callbacks }, ctx, changes);
  return changes;
}

// ------------------------------------------------------------------ bookings

export interface AppointmentEdit {
  day?: ISODate;
  /** The exact time. null: no exact time, keep the slot. */
  time?: HHMM | null;
  address?: string | null;
  lengthMin?: number;
  notes?: string | null;
}

/**
 * Changes a booking that hasn't happened yet: the day or time (it keeps its
 * seat if that is free, or takes the first open one), the address, the
 * length and the notes. The same row moves, so its history stays with it.
 */
export function editAppointment(a: Appointment, edit: AppointmentEdit, existing: ExistingStops, ctx: Ctx): ChangeSet {
  if (a.status !== 'booked') throw new RuleError('Only a booking that hasn’t happened yet can be changed.');
  const iso = ctx.now.toISOString();
  const day = edit.day ?? a.day;
  if (!isISODate(day)) throw new RuleError(`Not a date: ${day}`);
  if (edit.time && !isHHMM(edit.time)) throw new RuleError(`Not a time: ${edit.time}`);
  if (edit.lengthMin !== undefined && (!Number.isInteger(edit.lengthMin) || edit.lengthMin < 5 || edit.lengthMin > 480)) throw new RuleError('A visit can be 5 minutes to 8 hours long.');
  const address = edit.address === undefined ? undefined : clean(edit.address);
  const notes = edit.notes === undefined ? undefined : clean(edit.notes);
  refuseHealth(address, notes);

  const time = edit.time === undefined ? a.exact_time : edit.time;
  const moves = day !== a.day || (edit.time !== undefined && edit.time !== a.exact_time);
  let changes = emptyChanges();
  if (moves) {
    if (a.slot === null) changes = moveAppointment(a, { day, slot: null, seat: null, exactTime: time }, existing, ctx);
    else {
      // A new time puts him in that time's slot. A new day alone keeps the slot, if that day has one like it.
      const target = edit.time ? slotForAnyTime(day, edit.time, ctx.schedule).key : a.slot;
      const others = existing.appointments.filter((b) => b.id !== a.id);
      let seat: number | null;
      if (day === a.day && target === a.slot) seat = a.seat;
      else if (a.seat !== null && checkSeat(day, target, a.seat, others, undefined, ctx.schedule).ok) seat = a.seat;
      else seat = firstOpenSeat(day, target, others, ctx.schedule);
      if (seat === null) throw new RuleError('That day and time has no open seat. Pick another time.');
      changes = moveAppointment(a, { day, slot: target, seat, exactTime: time }, existing, ctx);
    }
  }
  const patch: Partial<Appointment> = {};
  // Its own map point goes with the old address, like a person's.
  if (address !== undefined && address !== (a.address ?? null) && a.kind !== 'virtual') Object.assign(patch, { address, lat: null, lng: null });
  if (edit.lengthMin !== undefined && edit.lengthMin !== a.length_min) patch.length_min = edit.lengthMin;
  if (notes !== undefined && notes !== (a.notes ?? null)) patch.notes = notes;
  if (Object.keys(patch).length) changes.update.appointments.push({ id: a.id, patch: { ...patch, updated_at: iso } });
  return changes;
}

// ------------------------------------------------------------------ callbacks

export interface CallbackEdit {
  dueDate?: ISODate;
  dueTime?: HHMM | null;
  note?: string | null;
}

/** Changes an open callback's day, time or note. */
export function editCallback(cb: Pick<Callback, 'id' | 'status' | 'due_date' | 'due_time' | 'note'>, edit: CallbackEdit, ctx: Ctx): ChangeSet {
  if (cb.status !== 'open') throw new RuleError('That callback is already closed.');
  if (edit.dueDate !== undefined && !isISODate(edit.dueDate)) throw new RuleError(`Not a date: ${edit.dueDate}`);
  if (edit.dueTime && !isHHMM(edit.dueTime)) throw new RuleError(`Not a time: ${edit.dueTime}`);
  const note = edit.note === undefined ? undefined : clean(edit.note);
  refuseHealth(note);
  const patch: Partial<Callback> = {};
  if (edit.dueDate !== undefined && edit.dueDate !== cb.due_date) patch.due_date = edit.dueDate;
  if (edit.dueTime !== undefined && (edit.dueTime || null) !== (cb.due_time ?? null)) patch.due_time = edit.dueTime || null;
  if (note !== undefined && note !== (cb.note ?? null)) patch.note = note;
  const changes = emptyChanges();
  if (Object.keys(patch).length) changes.update.callbacks.push({ id: cb.id, patch: { ...patch, updated_at: ctx.now.toISOString() } });
  return changes;
}

/** Takes an open callback off the list. It stays in their history. */
export function cancelCallback(cb: Pick<Callback, 'id' | 'status'>, ctx: Ctx): ChangeSet {
  if (cb.status !== 'open') throw new RuleError('That callback is already closed.');
  const iso = ctx.now.toISOString();
  const changes = emptyChanges();
  changes.update.callbacks.push({ id: cb.id, patch: { status: 'cancelled', closed_at: iso, updated_at: iso } });
  return changes;
}

/** A callback he sets by hand from the person's page. Replaces an open one, like everywhere else. */
export function setCallbackFor(lead: Pick<Lead, 'id' | 'do_not_call' | 'do_not_contact' | 'name'>, input: { dueDate: ISODate; dueTime?: HHMM | null; note?: string | null }, existing: Pick<Existing, 'callbacks'>, ctx: Ctx): ChangeSet {
  if (lead.do_not_contact || lead.do_not_call) throw new RuleError(`${lead.name} is marked ${lead.do_not_contact ? 'Do not contact' : 'Do not call'}, so no callback.`);
  refuseHealth(input.note);
  const changes = emptyChanges();
  addCallback(lead.id, { kind: 'callback', dueDate: input.dueDate, dueTime: input.dueTime ?? null, note: input.note ?? null }, { appointments: [], routeDays: [], routeStops: [], callbacks: existing.callbacks }, ctx, changes);
  return changes;
}

// ------------------------------------------------------------------ good to know

/** Rewords or recategorizes one thing that is good to know. The same rules as a new one. */
export function editFact(fact: Pick<Fact, 'id' | 'lead_id' | 'text' | 'kind' | 'undone_at'>, edit: { text?: string; kind?: FactKind }, all: readonly Pick<Fact, 'id' | 'lead_id' | 'text' | 'undone_at'>[], ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  const patch: Partial<Fact> = {};
  if (edit.text !== undefined) {
    const text = edit.text.trim().replace(/\s+/g, ' ');
    if (!text) throw new RuleError('Type something first.');
    const why = refusedAs(text);
    if (why) throw new RuleError(why === 'health' ? HEALTH : why === 'number' ? 'ID, bank and phone numbers are never saved here.' : why === 'money' ? 'Money trouble is never saved.' : 'Legal trouble is never saved.');
    if (all.some((f) => f.id !== fact.id && f.lead_id === fact.lead_id && sameFact(f.text, text))) throw new RuleError('They already have that written down.');
    if (text !== fact.text) patch.text = text;
  }
  if (edit.kind !== undefined && edit.kind !== fact.kind) patch.kind = edit.kind;
  if (Object.keys(patch).length) changes.update.facts.push({ id: fact.id, patch: { ...patch, updated_at: ctx.now.toISOString() } });
  return changes;
}
