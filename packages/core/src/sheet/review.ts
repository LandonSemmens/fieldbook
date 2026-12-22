/**
 * From checked rows to leads and appointments. Nothing here is saved until he
 * confirms: planSheet() is worked out fresh from what is on the screen, and
 * confirmSheet() turns it into one change set through the same booking rules
 * as the two-day board. Every row is an appointment.
 */
import { aiChangeRow, ASSISTANT_NAMES, toOps, type TouchTable } from '../ai-changes';
import { addBooking, addCallback, assertLeadRule, type ChangeSet, closeOpenCallbacks, type Ctx, emptyChanges, type Existing, RuleError, stamp } from '../booking';
import { addDays, formatDay, type HHMM, type ISODate, toISODate, weekday } from '../dates';
import { type DuplicateLevel, findDuplicates, findDuplicatesInBatch } from '../duplicates';
import type { Appointment, Callback, ChangeAssistant, Lead, NewAiChange, RouteDay, RouteStop, SourceDoc } from '../schema';
import { firstOpenSeat, nextBookingDays, type Schedule, type SeatHolder, slotOfBooking } from '../slots';
import { callbackDay, type FieldKey, meaningOf, type RowMeaning, type TidyRow } from './clean';
import type { Reader } from './reading';

/** The AI app that read a sheet, or null when he typed it himself. */
export const sheetAssistant = (reader: Reader | null | undefined): ChangeAssistant | null => (reader === 'claude' || reader === 'gemini' || reader === 'chatgpt' ? reader : null);

/** The photo is deleted this many days after he confirms. */
export const KEEP_PHOTO_DAYS = 90;

/** merge: the same person. both: two different people, keep both. */
export type DuplicateChoice = 'merge' | 'both';

/** One row as he left it on the review screen. */
export interface ReviewRow extends TidyRow {
  id: string;
  /** Left out: not a real row, or he doesn't want it. */
  skip?: boolean;
  choice?: DuplicateChoice;
}

export interface SheetData {
  leads: readonly Lead[];
  appointments: readonly Appointment[];
  callbacks: readonly Callback[];
  routeDays?: readonly RouteDay[];
  routeStops?: readonly RouteStop[];
  /** His hours. Left out: his paper's. */
  schedule?: Schedule;
}

export interface RowDuplicate {
  level: DuplicateLevel;
  /** Someone already in his leads, with what they have booked that day (or next). */
  lead: Lead | null;
  appointment: Appointment | null;
  /** Or an earlier row on this same sheet. */
  rowId: string | null;
}

export interface PlannedRow {
  row: ReviewRow;
  meaning: RowMeaning;
  duplicate: RowDuplicate | null;
  /** Merged into something already on that day (or an earlier row): no new appointment. */
  folds: boolean;
  seat: number | null;
  /** Stops him from adding the sheet until it is fixed. In plain words. */
  problem: { field: FieldKey; text: string } | null;
}

const NUMBER_WORDS = ["", "one", "two", "three", "four", "five", "six"];
const personOf = (m: RowMeaning) => ({ name: m.name, phone: m.phone, address: m.address });

export function planSheet(rows: readonly ReviewRow[], day: ISODate, data: SheetData): PlannedRow[] {
  const live = rows.filter((r) => !r.skip);
  const meanings = live.map((r) => meaningOf(r.fields, day, r.slot, data.schedule));
  const leads = data.leads.filter((l) => !l.archived_at);
  const booked = data.appointments.filter((a) => a.status === 'booked');

  // An earlier row on the same sheet, strongest match first.
  const inBatch = new Map<number, { a: number; level: DuplicateLevel }>();
  for (const p of findDuplicatesInBatch(meanings.map(personOf))) if (p.level !== 'maybe' && !inBatch.has(p.b)) inBatch.set(p.b, p);

  const seats: SeatHolder[] = data.appointments.map((a) => a);
  return live.map((row, i): PlannedRow => {
    const meaning = meanings[i]!;
    const twin = inBatch.get(i);
    const match = findDuplicates(personOf(meaning), leads)[0];
    let duplicate: RowDuplicate | null = null;
    if (twin) duplicate = { level: twin.level, lead: null, appointment: null, rowId: live[twin.a]!.id };
    else if (match) {
      const theirs = booked.filter((a) => a.lead_id === match.lead.id && a.slot !== null).sort((a, b) => a.day.localeCompare(b.day));
      duplicate = {
        level: match.level,
        lead: match.lead,
        appointment: theirs.find((a) => a.day === day) ?? theirs.find((a) => a.day > day) ?? null,
        rowId: null,
      };
    }
    const merged = row.choice === 'merge' && duplicate !== null;
    const folds = merged && (duplicate!.rowId !== null || duplicate!.appointment?.day === day);

    let problem: PlannedRow['problem'] = null;
    let seat: number | null = null;
    if (!meaning.name) problem = { field: 'name', text: 'Add a name, or leave this row out.' };
    else if (merged && duplicate!.lead?.do_not_contact)
      problem = { field: 'name', text: `${duplicate!.lead.name} is marked Do not contact. Leave this row out.` };
    else if (!folds) {
      if (!meaning.slot) problem = { field: 'time', text: 'Add a time, like 5:30. For an unusual time add am or pm.' };
      else {
        seat = firstOpenSeat(day, meaning.slot, seats, data.schedule);
        if (seat === null) problem = { field: 'time', text: `${slotOfBooking(day, meaning.slot, data.schedule).label} already has ${NUMBER_WORDS[data.schedule?.seats ?? 3] ?? data.schedule?.seats} ${(data.schedule?.seats ?? 3) === 1 ? "person" : "people"}. Change the time.` };
        else seats.push({ id: row.id, day, slot: meaning.slot, seat, status: 'booked' });
      }
    }
    return { row, meaning, duplicate, folds, seat, problem };
  });
}

/** Duplicates he still has to settle, then rows that can't be added as they are. */
export function openItems(plan: readonly PlannedRow[]): { duplicates: number; problems: number } {
  return {
    duplicates: plan.filter((p) => p.duplicate && !p.row.choice).length,
    problems: plan.filter((p) => p.problem).length,
  };
}

export interface ConfirmResult {
  changes: ChangeSet;
  /** Appointments added. Merged rows don't count. */
  added: number;
  merged: number;
}

/** He tapped "Add 7 rows". One change set, or a RuleError and nothing at all. */
export function confirmSheet(
  /** `doc` is the sheet as it is now: its reading is what Undo of the whole sheet puts back. */
  input: { docId: string; reader: Reader; day: ISODate; rows: readonly ReviewRow[]; doc?: SourceDoc },
  data: SheetData,
  ctx: Ctx,
): ConfirmResult {
  const { day, docId } = input;
  const plan = planSheet(input.rows, day, { ...data, schedule: data.schedule ?? ctx.schedule });
  const open = openItems(plan);
  if (open.duplicates) throw new RuleError('Settle the duplicates first.');
  const stuck = plan.find((p) => p.problem);
  if (stuck) throw new RuleError(`${stuck.meaning.name || 'A row'}: ${stuck.problem!.text}`);
  if (!plan.length) throw new RuleError('There are no rows to add.');

  const changes = emptyChanges();
  const existing: Existing = {
    appointments: data.appointments,
    callbacks: data.callbacks,
    routeDays: data.routeDays ?? [],
    routeStops: data.routeStops ?? [],
  };
  const iso = ctx.now.toISOString();
  /** Row -> the lead it became, so a later row can merge into it. */
  const leadOf = new Map<string, string>();
  let added = 0;

  for (const p of plan) {
    const m = p.meaning;
    const merged = p.row.choice === 'merge' ? p.duplicate : null;
    let leadId = merged ? (merged.lead?.id ?? leadOf.get(merged.rowId!)) : undefined;
    if (leadId && merged?.lead) {
      const patch = fillBlanks(merged.lead, m);
      if (Object.keys(patch).length) changes.update.leads.push({ id: leadId, patch: { ...patch, updated_at: iso } });
    }
    if (!leadId) {
      leadId = ctx.newId();
      changes.insert.leads.push({
        id: leadId,
        ...stamp(ctx),
        name: m.name,
        phone: m.phone,
        address: m.address,
        sponsor_text: m.sponsor,
        possible: m.possible ? 1 : 0,
        spot_it: m.spotIt,
        notes: m.notes,
        lead_type: m.possible ? 'pos' : 'referral',
        source: 'sheet',
        do_not_contact: 0,
        do_not_call: m.doNotCall ? 1 : 0,
      });
    }
    leadOf.set(p.row.id, leadId);

    if (!p.folds) {
      addBooking(
        { id: leadId, address: m.address ?? merged?.lead?.address },
        { kind: 'book', as: m.virtual ? 'virtual' : 'visit', day, slot: m.slot!, seat: p.seat!, exactTime: m.exactTime, address: m.address },
        existing,
        ctx,
        changes,
        // On a new lead the notes are already on the person.
        { source_doc_id: docId, notes: merged ? m.notes : null },
      );
      added++;
    }
    const noCalls = m.doNotCall || Boolean(merged?.lead?.do_not_call);
    // A new booking closes their callbacks; a row folded into one he has doesn't.
    if (noCalls && p.folds) closeOpenCallbacks(leadId, 'cancelled', existing, ctx, changes);
    // After the booking: booking closes old callbacks, and this one is still to come.
    const due = m.callback && !noCalls ? callbackDay(day, m.callback) : null;
    if (due) addCallback(leadId, { kind: 'callback', dueDate: due, note: 'From the day sheet' }, existing, ctx, changes);
  }

  changes.update.source_docs.push({
    id: docId,
    patch: { sheet_date: day, status: 'confirmed', reader: input.reader, confirmed_at: iso, delete_after: addDays(toISODate(ctx.now), KEEP_PHOTO_DAYS), updated_at: iso },
  });
  assertLeadRule(changes);
  logSheet(changes, input, data, ctx, added);
  return { changes, added, merged: plan.length - added };
}

/**
 * A sheet an AI app read is an AI change too, once he has checked it and added it:
 * everyone, every booking and callback it added, in one entry he can undo.
 */
function logSheet(changes: ChangeSet, input: { docId: string; reader: Reader; day: ISODate; doc?: SourceDoc }, data: SheetData, ctx: Ctx, added: number) {
  const assistant = sheetAssistant(input.reader);
  if (!assistant) return;
  const rows: Partial<Record<TouchTable, readonly { id: string }[] | undefined>> = {
    leads: data.leads,
    appointments: data.appointments,
    callbacks: data.callbacks,
    route_days: data.routeDays,
    route_stops: data.routeStops,
    source_docs: input.doc ? [input.doc] : [{ id: input.docId, status: 'read', reader: input.reader, reading: null, confirmed_at: null, sheet_date: null, delete_after: null } as unknown as SourceDoc],
  };
  const ops = toOps(changes, (table, id) => rows[table]?.find((r) => r.id === id));
  const people = ops.filter((o) => o.table === 'leads' && o.op === 'insert').length;
  const bookings = ops.filter((o) => o.table === 'appointments' && o.op === 'insert').length;
  const calls = ops.filter((o) => o.table === 'callbacks' && o.op === 'insert').length;
  const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const parts = [count(people, 'new person', 'new people'), count(bookings, 'booking'), ...(calls ? [count(calls, 'callback')] : [])];
  const summary = `You added the ${formatDay(input.day)} day sheet that ${ASSISTANT_NAMES[assistant]} read`;
  changes.insert.ai_changes.push(aiChangeRow({ tool: 'day_sheet', summary, after: parts.join(', ') }, assistant, ops, ctx) as NewAiChange);
}

/** Merging only fills what is empty. It never writes over what he already has. */
function fillBlanks(lead: Lead, m: RowMeaning): Partial<Lead> {
  const patch: Partial<Lead> = {};
  if (!lead.phone && m.phone) patch.phone = m.phone;
  if (!lead.address && m.address) patch.address = m.address;
  if (!lead.sponsor_text && m.sponsor) patch.sponsor_text = m.sponsor;
  if (!lead.spot_it && m.spotIt) patch.spot_it = m.spotIt;
  if (!lead.notes && m.notes) patch.notes = m.notes;
  if (!lead.possible && m.possible) patch.possible = 1;
  if (!lead.do_not_call && m.doNotCall) patch.do_not_call = 1;
  return patch;
}

/**
 * The days to offer. A written date sits in the middle, like the board. With
 * none written, the next booking days after the photo: he books the next two
 * days at every Call Clinic. A Saturday sheet can only be a Saturday.
 */
export function dayChoices(photoDay: ISODate, written: ISODate | null, kind: 'weekday' | 'saturday' | null, schedule?: Schedule): { days: ISODate[]; guess: ISODate } {
  const nextDays = (from: ISODate) => nextBookingDays(from, 3, schedule);
  if (written && nextBookingDays(addDays(written, -1), 1, schedule)[0] === written) {
    let before = addDays(written, -1);
    for (let i = 0; i < 7 && nextBookingDays(addDays(before, -1), 1, schedule)[0] !== before; i++) before = addDays(before, -1);
    return { days: [before, written, nextBookingDays(written, 1, schedule)[0]!], guess: written };
  }
  const days = nextDays(photoDay);
  const fits = days.find((d) => (kind === 'saturday' ? weekday(d) === 6 : kind === 'weekday' ? weekday(d) !== 6 : true));
  if (fits) return { days, guess: fits };
  // A Saturday sheet early in the week.
  let sat = photoDay;
  while (weekday(sat) !== 6) sat = addDays(sat, 1);
  return { days: [days[0]!, days[1]!, sat], guess: sat };
}

/** "This is a Saturday sheet, and Thu isn't a Saturday." Null when they agree. */
export const dayFits = (day: ISODate, kind: 'weekday' | 'saturday' | null) => kind === null || (weekday(day) === 6) === (kind === 'saturday');

/** Confirmed sheets whose 90 days are up. The app deletes the photo and what was read from it, never the leads. */
export function photosToDelete<T extends Pick<SourceDoc, 'storage_path' | 'delete_after' | 'status'>>(docs: readonly T[], today: ISODate): T[] {
  return docs.filter((d) => d.status === 'confirmed' && d.storage_path !== null && d.delete_after !== null && d.delete_after <= today);
}

export const slotOf = (day: ISODate, key: HHMM | null, schedule?: Schedule) => (key ? slotOfBooking(day, key, schedule) : null);
