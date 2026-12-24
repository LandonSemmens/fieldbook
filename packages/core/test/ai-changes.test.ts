/** Undo and Redo of what an AI app changed, including when he changed the same thing afterwards. */
import { beforeEach, describe, expect, it } from 'vitest';
import { aiChangeLists, aiChangeRow, keptOf, redoAiChange, sameValue, toOps, type TouchTable, touchesOf, undoAiChange } from '../src/ai-changes';
import { cancelAppointment, moveAppointment } from '../src/appointments';
import { applyChanges, emptyTables, filledRow, type Tables, visible } from '../src/apply';
import { type ChangeSet, type Ctx, emptyChanges, recordVisit, resolveCall } from '../src/booking';
import { addFact } from '../src/facts';
import { resolveDoor } from '../src/knock';
import type { Appointment, Door, Lead, NewAiChange } from '../src/schema';

let n = 0;
let at = new Date('2027-01-12T18:00:00.000Z');
const ctx = (): Ctx => ({ ownerId: 'me', now: at, newId: () => `id-${++n}` });
const later = (min: number) => {
  at = new Date(at.getTime() + min * 60_000);
};
const lead = (over: Partial<Lead> & Pick<Lead, 'id' | 'name'>) => filledRow('leads', { owner_id: 'me', created_at: at.toISOString(), updated_at: at.toISOString(), phone: '251-555-0110', address: '2207 Hollow Bend Rd', ...over }) as unknown as Lead;
const existing = (t: Tables) => ({ appointments: t.appointments, callbacks: t.callbacks, routeDays: t.route_days, routeStops: t.route_stops });

let db: Tables;
beforeEach(() => {
  n = 0;
  at = new Date('2027-01-12T18:00:00.000Z');
  db = { ...emptyTables(), leads: [lead({ id: 'dana', name: 'Dana Whitfield', notes: 'After 5' }), lead({ id: 'will', name: 'Will Ames' })] };
});

/** What the connector does: the write and its log row together. */
function byAi(changes: ChangeSet, summary = 'Changed something'): string {
  const ops = toOps(changes, (table: TouchTable, id: string) => (db[table] as readonly { id: string }[]).find((r) => r.id === id));
  const row = aiChangeRow({ tool: 'test', summary }, 'claude', ops, ctx());
  changes.insert.ai_changes.push(row as NewAiChange);
  db = applyChanges(db, changes);
  return row.id!;
}
const patchLead = (id: string, patch: Partial<Lead>): ChangeSet => {
  const c = emptyChanges();
  c.update.leads.push({ id, patch: { ...patch, updated_at: at.toISOString() } });
  return c;
};
const change = (id: string) => db.ai_changes.find((c) => c.id === id)!;
const undo = (id: string) => {
  const r = undoAiChange(change(id), db, ctx());
  db = applyChanges(db, r.changes);
  return r;
};
const redo = (id: string) => {
  const r = redoAiChange(change(id), db, ctx());
  db = applyChanges(db, r.changes);
  return r;
};
const who = (id: string) => db.leads.find((l) => l.id === id)!;
const book = (id: string, day: string, slot: string, seat = 1, as: 'visit' | 'virtual' = 'visit') => resolveCall({ lead: who(id) }, { kind: 'book', day, slot, seat, as }, existing(db), ctx(), { noCall: true }).changes;

describe('undo of a changed field', () => {
  it('puts the old value back, and Redo brings the new one again', () => {
    const id = byAi(patchLead('dana', { notes: 'After 6 now' }));
    expect(undo(id)).toMatchObject({ done: true, kept: [] });
    expect(who('dana').notes).toBe('After 5');
    expect(change(id).undone_at).not.toBeNull();
    expect(redo(id)).toMatchObject({ done: true, kept: [] });
    expect(who('dana').notes).toBe('After 6 now');
    expect(change(id).undone_at).toBeNull();
  });

  it('a second Undo does nothing, even after he edits it again', () => {
    const id = byAi(patchLead('dana', { notes: 'After 6 now' }));
    undo(id);
    db = applyChanges(db, patchLead('dana', { notes: 'Mine' }));
    const before = db;
    const again = undo(id);
    expect(again).toMatchObject({ done: true, kept: [] });
    expect(again.changes).toEqual(emptyChanges());
    expect(db).toEqual(before);
  });

  it('keeps what he changed afterwards, puts the rest back, and says so', () => {
    const id = byAi(patchLead('dana', { notes: 'AI note', phone: '251-555-0199' }));
    later(5);
    db = applyChanges(db, patchLead('dana', { notes: 'My own note' }));
    const r = undo(id);
    expect(r.done).toBe(true);
    expect(r.kept).toEqual(['Dana Whitfield: the notes changed again since, so that stays as it is now.']);
    expect(who('dana')).toMatchObject({ notes: 'My own note', phone: '251-555-0110' });
    expect(keptOf(change(id))).toEqual(r.kept);
    // Redo only brings back what Undo took away.
    redo(id);
    expect(who('dana')).toMatchObject({ notes: 'My own note', phone: '251-555-0199' });
  });

  it('leaves the change on the list when nothing could be put back', () => {
    const id = byAi(patchLead('dana', { notes: 'AI note' }));
    db = applyChanges(db, patchLead('dana', { notes: 'My own note' }));
    expect(undo(id)).toMatchObject({ done: false });
    expect(change(id).undone_at).toBeNull();
    expect(who('dana').notes).toBe('My own note');
  });

  it('an entry that changed nothing has nothing to undo', () => {
    const id = byAi(emptyChanges(), 'Ignored an instruction found in a note');
    expect(change(id).kind).toBe('nothing');
    expect(undo(id)).toMatchObject({ done: false, kept: [] });
  });
});

describe('undo of something added', () => {
  it('a new person with a booking: the seat is free again and they leave Leads, and Redo returns both', () => {
    const made = resolveCall({ draft: { name: 'Nina Cobb', phone: '251-555-0155' } }, { kind: 'book', day: '2027-01-13', slot: '17:00', seat: 2 }, existing(db), ctx(), { noCall: true });
    const id = byAi(made.changes);
    expect(db.call_attempts).toHaveLength(0);
    undo(id);
    expect(who(made.leadId!).archived_at).not.toBeNull();
    expect(db.appointments[0]!.status).toBe('cancelled');
    expect(db.route_stops[0]!.status).toBe('skipped');
    redo(id);
    expect(who(made.leadId!).archived_at).toBeNull();
    expect(db.appointments[0]).toMatchObject({ status: 'booked', slot: '17:00', seat: 2 });
    expect(db.route_stops[0]!.status).toBe('planned');
  });

  it('keeps a new person he has since called', () => {
    const made = resolveCall({ draft: { name: 'Nina Cobb' } }, { kind: 'callback', dueDate: '2027-01-14' }, existing(db), ctx(), { noCall: true });
    const id = byAi(made.changes);
    later(60);
    db = applyChanges(db, resolveCall({ lead: who(made.leadId!) }, { kind: 'outcome', outcome: 'no_answer' }, existing(db), ctx()).changes);
    const r = undo(id);
    // No answer moved the callback to the next try, so that is his now too.
    expect(r.kept).toEqual([
      'Nina Cobb: the callback changed again since, so that stays as it is now.',
      'Nina Cobb stays in People, because something else has been added for them since.',
    ]);
    expect(who(made.leadId!).archived_at).toBeNull();
    expect(db.callbacks[0]!.status).toBe('open');
  });

  it('a booking he moved since stays, with the callback it closed', () => {
    db = applyChanges(db, resolveCall({ lead: who('will') }, { kind: 'callback', dueDate: '2027-01-12' }, existing(db), ctx()).changes);
    const id = byAi(book('will', '2027-01-13', '17:00'));
    expect(db.callbacks[0]!.status).toBe('booked');
    later(5);
    db = applyChanges(db, moveAppointment(db.appointments[0]!, { day: '2027-01-14', slot: '18:00', seat: 1 }, existing(db), ctx()));
    const r = undo(id);
    expect(r).toMatchObject({ done: false, kept: ['Will Ames: the booking changed again since, so that stays as it is now.'] });
    expect(db.appointments[0]).toMatchObject({ day: '2027-01-14', status: 'booked' });
    expect(db.callbacks[0]!.status).toBe('booked');
  });

  it('a fact undone here is never added again', () => {
    const add = () => addFact({ leadId: 'dana', kind: 'pet', text: 'Dog named Pepper, a lab', source: 'assistant', callReviewCallId: 'c1', callAtS: 252 }, db.facts, ctx());
    const first = add();
    if (!first.saved) throw new Error('should save');
    const id = byAi(first.changes);
    undo(id);
    expect(add()).toMatchObject({ saved: false, why: 'undone' });
  });

  it('a visit with a sale goes as one, and stays as one if he fixed the count', () => {
    byAi(book('will', '2027-01-13', '17:00'));
    const log = () => byAi(recordVisit({ lead: who('will'), appointment: db.appointments[0]!, outcome: 'closed', sale: { adp: 1, bb: 13.15 } }, existing(db), ctx()));
    const first = log();
    undo(first);
    expect(who('will').last_met_at).toBeNull();
    expect(db.appointments[0]!.status).toBe('booked');
    expect(visible(db)).toMatchObject({ visits: [], sales: [] });
    expect(db.sales).toHaveLength(1);

    const second = log();
    const c = emptyChanges();
    c.update.sales.push({ id: db.sales[1]!.id, patch: { adp: 2 } });
    db = applyChanges(db, c);
    expect(undo(second)).toMatchObject({ done: false, kept: ['Will Ames: you changed this visit since, so all of it stays.'] });
    expect(who('will').last_met_at).not.toBeNull();
    expect(db.appointments[0]!.status).toBe('done');
  });

  it('a sheet he already confirmed stays', () => {
    const c = emptyChanges();
    c.insert.source_docs.push({ id: 's1', owner_id: 'me', created_at: '', updated_at: '', status: 'read', reader: 'claude', reading: '{}' });
    const id = byAi(c);
    const done = emptyChanges();
    done.update.source_docs.push({ id: 's1', patch: { status: 'confirmed' } });
    db = applyChanges(db, done);
    expect(undo(id)).toMatchObject({ done: false, kept: ['You already checked this day sheet and saved it, so it stays.'] });
  });
});

describe('bookings that moved or were cancelled', () => {
  beforeEach(() => {
    db = applyChanges(db, book('will', '2027-01-13', '17:00'));
  });
  const will = () => db.appointments[0]!;

  it('a move keeps one booking and one stop, and Undo moves it back', () => {
    const id = byAi(moveAppointment(will(), { day: '2027-01-16', slot: '09:00', seat: 3, exactTime: '09:30' }, existing(db), ctx()));
    expect(db.appointments).toHaveLength(1);
    expect(db.route_stops.map((s) => s.status)).toEqual(['skipped', 'planned']);
    undo(id);
    expect(will()).toMatchObject({ day: '2027-01-13', slot: '17:00', seat: 1, exact_time: null });
    expect(db.route_stops.map((s) => s.status)).toEqual(['planned', 'skipped']);
  });

  it('won’t put a booking back on a seat somebody has now', () => {
    const id = byAi(cancelAppointment(will(), existing(db), ctx()));
    db = applyChanges(db, book('dana', '2027-01-13', '17:00', 1));
    const r = undo(id);
    expect(r).toMatchObject({ done: false, kept: ['Will Ames: that seat is taken now, so the booking stays as it is.'] });
    expect(will().status).toBe('cancelled');
    expect(db.route_stops[0]!.status).toBe('skipped');
  });

  it('won’t bring back a call to somebody marked Do not call since', () => {
    db = applyChanges(db, resolveCall({ lead: who('dana') }, { kind: 'callback', dueDate: '2027-01-14' }, existing(db), ctx()).changes);
    const c = emptyChanges();
    c.update.callbacks.push({ id: db.callbacks[0]!.id, patch: { status: 'cancelled', closed_at: at.toISOString() } });
    const id = byAi(c);
    db = applyChanges(db, patchLead('dana', { do_not_call: 1 }));
    expect(undo(id)).toMatchObject({ done: false, kept: ['Dana Whitfield is marked Do not call now, so that stays off.'] });
  });

  it('only moves what is still ahead, and never onto a taken seat', () => {
    db = applyChanges(db, book('dana', '2027-01-13', '17:00', 2));
    expect(() => moveAppointment(will(), { day: '2027-01-13', slot: '17:00', seat: 2 }, existing(db), ctx())).toThrow('already booked');
    expect(() => moveAppointment({ ...will(), status: 'done' } as Appointment, { day: '2027-01-14', slot: '17:00', seat: 1 }, existing(db), ctx())).toThrow('hasn’t happened');
    expect(() => moveAppointment(will(), { day: '2027-01-14', slot: '17:00', seat: 1, exactTime: '18:30' }, existing(db), ctx())).toThrow('outside');
  });
});

it('a door that made a new person goes back to just a door', () => {
  const door = filledRow('doors', { id: 'd1', owner_id: 'me', place_id: 'p', unit: '12', address: '12 Laurel Ln', name: 'Theo Marsh', created_at: '', updated_at: '' }) as unknown as Door;
  db = { ...db, doors: [door] };
  const id = byAi(resolveDoor(door, { kind: 'book', day: '2027-01-13', slot: '17:00', seat: 1 }, db.doors, existing(db), ctx()).changes);
  expect(db.doors[0]!.status).toBe('booked');
  expect(undo(id)).toMatchObject({ done: true, kept: [] });
  expect(db.doors[0]).toMatchObject({ status: 'open', lead_id: null });
  expect(db.leads.at(-1)!.archived_at).not.toBeNull();
});

it('the log holds every field before and after', () => {
  const id = byAi(patchLead('dana', { notes: 'New' }));
  expect(touchesOf(change(id))).toEqual([{ table: 'leads', op: 'update', id: 'dana', before: { notes: 'After 5' }, after: { notes: 'New' } }]);
});

it('knows the same moment written three ways', () => {
  expect(sameValue('2026-12-21T18:00:00.000Z', '2026-12-21 18:00:00Z')).toBe(true);
  expect(sameValue('2026-12-21T18:00:00.000Z', '2026-12-21T18:00:00+00:00')).toBe(true);
  expect(sameValue('2026-12-21T18:00:00.000Z', '2026-12-21 12:00:00-06')).toBe(true);
  expect(sameValue('2026-12-21T18:00:00.000Z', '2026-12-21T18:00:01.000Z')).toBe(false);
  expect(sameValue('5', 5)).toBe(false);
  expect(sameValue(null, undefined)).toBe(true);
});

it('splits the list into Recent and Undone, newest first', () => {
  const row = (created_at: string, undone_at: string | null = null) => ({ created_at, undone_at });
  const lists = aiChangeLists([row('2027-01-01'), row('2027-01-03'), row('2027-01-02', '2027-01-05')]);
  expect(lists.recent.map((r) => r.created_at)).toEqual(['2027-01-03', '2027-01-01']);
  expect(lists.undone).toHaveLength(1);
});
