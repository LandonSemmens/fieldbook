import { beforeEach, describe, expect, it } from 'vitest';
import { applyChanges, emptyTables, filledRow, revertChanges, type Tables } from '../src/apply';
import { type Ctx, resolveCall } from '../src/booking';
import { cancelCallback, editAppointment, editCallback, editFact, editPerson, setCallbackFor, setOffList } from '../src/person-edit';
import type { Appointment, Callback, Fact, Lead } from '../src/schema';

let n = 0;
const now = new Date('2027-01-12T18:00:00.000Z');
const ctx = (): Ctx => ({ ownerId: 'me', now, newId: () => `id-${++n}` });
const row = <T>(table: Parameters<typeof filledRow>[0], over: object) => filledRow(table, { owner_id: 'me', created_at: now.toISOString(), updated_at: now.toISOString(), ...over }) as unknown as T;
const lead = (over: Partial<Lead> = {}) => row<Lead>('leads', { id: 'ruth', name: 'Ruth Palmer', phone: '251-555-0152', address: '19 Fern Hollow Dr', lat: 30.7, lng: -88.1, geo_source: 'census', ...over });
const existing = (t: Tables) => ({ appointments: t.appointments, callbacks: t.callbacks, routeDays: t.route_days, routeStops: t.route_stops });

let db: Tables;
beforeEach(() => {
  n = 0;
  db = { ...emptyTables(), leads: [lead()] };
});
const save = (c: ReturnType<typeof editPerson>) => (db = applyChanges(db, c));
const ruth = () => db.leads.find((l) => l.id === 'ruth')!;

describe('editing the details', () => {
  it('changes every field and Undo puts them all back', () => {
    const before = db;
    const c = editPerson(
      ruth(),
      { name: ' Ruth  Ann Palmer ', phone: '251-555-0199', address: '21 Fern Hollow Dr', sponsor: 'Joy Kern', possible: true, spotIt: 'blue Mazda', notes: 'Likes mornings', leadType: 'pos', doNotCall: true },
      existing(db),
      ctx(),
    );
    save(c);
    expect(ruth()).toMatchObject({
      name: 'Ruth Ann Palmer',
      phone: '251-555-0199',
      address: '21 Fern Hollow Dr',
      sponsor_text: 'Joy Kern',
      possible: 1,
      spot_it: 'blue Mazda',
      notes: 'Likes mornings',
      lead_type: 'pos',
      do_not_call: 1,
    });
    // The old map point belonged to the old address.
    expect(ruth()).toMatchObject({ lat: null, lng: null, geo_source: null });
    db = revertChanges(db, c, before);
    expect(ruth()).toMatchObject({ name: 'Ruth Palmer', phone: '251-555-0152', address: '19 Fern Hollow Dr', lat: 30.7, do_not_call: 0, possible: 0 });
  });

  it('writes nothing when nothing changed, and clears a box left empty', () => {
    expect(editPerson(ruth(), { name: 'Ruth Palmer', phone: '251-555-0152' }, existing(db), ctx()).update.leads).toEqual([]);
    save(editPerson(ruth(), { phone: '  ' }, existing(db), ctx()));
    expect(ruth().phone).toBeNull();
  });

  it('needs a name and refuses health in any box', () => {
    expect(() => editPerson(ruth(), { name: '  ' }, existing(db), ctx())).toThrow('needs a name');
    for (const edit of [{ notes: 'On insulin' }, { spotIt: 'has cancer' }, { sponsor: 'her doctor' }, { address: 'in the hospital' }, { name: 'Ruth (diabetic)' }])
      expect(() => editPerson(ruth(), edit, existing(db), ctx())).toThrow(/health/i);
    expect(ruth().notes).toBeNull();
  });

  it('turning on Do not call closes their callbacks, and Undo opens them again', () => {
    const cb = resolveCall({ lead: ruth() }, { kind: 'callback', dueDate: '2027-01-14' }, existing(db), ctx());
    db = applyChanges(db, cb.changes);
    const before = db;
    const c = editPerson(ruth(), { doNotContact: true }, existing(db), ctx());
    save(c);
    expect(db.callbacks[0]).toMatchObject({ status: 'cancelled' });
    db = revertChanges(db, c, before);
    expect(db.callbacks[0]).toMatchObject({ status: 'open' });
    expect(ruth().do_not_contact).toBe(0);
  });

  it('he can turn Do not call off by hand', () => {
    save(editPerson(ruth(), { doNotCall: true }, existing(db), ctx()));
    save(editPerson(ruth(), { doNotCall: false }, existing(db), ctx()));
    expect(ruth().do_not_call).toBe(0);
  });

  it('rejects a lead type that does not exist', () => {
    expect(() => editPerson(ruth(), { leadType: 'cold' as 'pos' }, existing(db), ctx())).toThrow();
  });
});

describe('editing a booking', () => {
  const book = (day = '2027-01-14', slot = '17:00', seat = 1, id?: string) => {
    const r = resolveCall({ lead: ruth() }, { kind: 'book', day, slot, seat, exactTime: '17:30' }, existing(db), ctx(), { noCall: true });
    db = applyChanges(db, r.changes);
    return db.appointments.find((a) => a.id === (id ?? r.changes.insert.appointments[0]!.id))!;
  };

  it('moves to a new day and time in the same row, with its route stop', () => {
    const a = book();
    const c = editAppointment(a, { day: '2027-01-15', time: '19:15', address: '5 Oak St', lengthMin: 30, notes: 'Bring the form' }, existing(db), ctx());
    db = applyChanges(db, c);
    const now2 = db.appointments.find((x) => x.id === a.id)!;
    expect(now2).toMatchObject({ day: '2027-01-15', slot: '19:00', seat: 1, exact_time: '19:15', address: '5 Oak St', length_min: 30, notes: 'Bring the form', status: 'booked' });
    expect(db.appointments).toHaveLength(1);
    expect(db.route_stops.filter((s) => s.status === 'planned')).toHaveLength(1);
  });

  it('takes the first open seat when his is taken, and refuses a full slot', () => {
    const a = book('2027-01-14', '17:00', 2);
    const other = filledRow('leads', { id: 'x', owner_id: 'me', name: 'X' }) as unknown as Lead;
    for (const seat of [1, 2, 3]) {
      if (seat === 2) continue;
      const r = resolveCall({ lead: other }, { kind: 'book', day: '2027-01-15', slot: '18:00', seat }, existing(db), ctx(), { noCall: true });
      db = applyChanges(db, r.changes);
    }
    const c = editAppointment(a, { day: '2027-01-15', time: '18:30' }, existing(db), ctx());
    expect(c.update.appointments[0]!.patch).toMatchObject({ slot: '18:00', seat: 2 });
    const r = resolveCall({ lead: other }, { kind: 'book', day: '2027-01-15', slot: '18:00', seat: 2 }, existing(db), ctx(), { noCall: true });
    db = applyChanges(db, r.changes);
    expect(() => editAppointment(a, { day: '2027-01-15', time: '18:30' }, existing(db), ctx())).toThrow('no open seat');
  });

  it('follows his seats per slot', () => {
    const a = book();
    const schedule = { days: [1, 2, 3, 4, 5, 6], weekday: [{ start: '12:00', end: '21:00' }], weekend: [{ start: '08:00', end: '16:00' }], seats: 1, visitMinutes: 20, blankRows: 2 };
    const other = filledRow('leads', { id: 'x', owner_id: 'me', name: 'X' }) as unknown as Lead;
    const r = resolveCall({ lead: other }, { kind: 'book', day: '2027-01-15', slot: '12:00', seat: 1 }, existing(db), { ...ctx(), schedule }, { noCall: true });
    db = applyChanges(db, r.changes);
    expect(() => editAppointment(a, { day: '2027-01-15', time: '14:00' }, existing(db), { ...ctx(), schedule })).toThrow('no open seat');
    expect(r.changes.insert.appointments[0]!.length_min).toBe(20);
  });

  it('only a booking that has not happened can change', () => {
    const a = { ...book(), status: 'done' } as Appointment;
    expect(() => editAppointment(a, { notes: 'x' }, existing(db), ctx())).toThrow('hasn’t happened');
  });

  it('refuses health in the notes', () => {
    expect(() => editAppointment(book(), { notes: 'recovering from surgery' }, existing(db), ctx())).toThrow(/health/i);
  });
});

describe('callbacks and good to know', () => {
  it('edits and cancels an open callback', () => {
    const r = resolveCall({ lead: ruth() }, { kind: 'callback', dueDate: '2027-01-14', note: 'After 5' }, existing(db), ctx());
    db = applyChanges(db, r.changes);
    const cb = db.callbacks[0] as Callback;
    db = applyChanges(db, editCallback(cb, { dueDate: '2027-01-18', dueTime: '10:30', note: 'Mornings' }, ctx()));
    expect(db.callbacks[0]).toMatchObject({ due_date: '2027-01-18', due_time: '10:30', note: 'Mornings' });
    db = applyChanges(db, cancelCallback(db.callbacks[0]!, ctx()));
    expect(db.callbacks[0]!.status).toBe('cancelled');
    expect(() => editCallback(db.callbacks[0]!, { note: 'x' }, ctx())).toThrow('closed');
  });

  it('will not set a callback for someone marked Do not call', () => {
    expect(() => setCallbackFor(lead({ do_not_call: 1 }), { dueDate: '2027-01-14' }, existing(db), ctx())).toThrow('Do not call');
    db = applyChanges(db, setCallbackFor(ruth(), { dueDate: '2027-01-14' }, existing(db), ctx()));
    expect(db.callbacks).toHaveLength(1);
  });

  it('rewords a fact under the same rules as a new one', () => {
    const f = row<Fact>('facts', { id: 'f1', lead_id: 'ruth', kind: 'pet', text: 'Old beagle named Biscuit' });
    const g = row<Fact>('facts', { id: 'f2', lead_id: 'ruth', kind: 'family', text: 'Grandson Eli' });
    expect(editFact(f, { text: 'Beagle named Biscuit, 12' }, [f, g], ctx()).update.facts[0]!.patch).toMatchObject({ text: 'Beagle named Biscuit, 12' });
    expect(() => editFact(f, { text: 'her chemo is Tuesday' }, [f, g], ctx())).toThrow(/health/i);
    expect(() => editFact(f, { text: 'Grandson Eli' }, [f, g], ctx())).toThrow('already');
    expect(editFact(f, { kind: 'other' }, [f, g], ctx()).update.facts[0]!.patch).toMatchObject({ kind: 'other' });
  });
});

describe('taking someone off the list', () => {
  it('hides them, closes their callbacks, and Bring back restores them', () => {
    db = applyChanges(db, setCallbackFor(ruth(), { dueDate: '2027-01-15' }, existing(db), ctx()));
    expect(db.callbacks.filter((c) => c.status === 'open')).toHaveLength(1);
    const before = db;
    const off = setOffList(ruth(), true, existing(db), ctx());
    save(off);
    expect(ruth().archived_at).not.toBeNull();
    expect(db.callbacks.filter((c) => c.status === 'open')).toHaveLength(0);
    expect(revertChanges(db, off, before)).toEqual(before);
    save(setOffList(ruth(), false, existing(db), ctx()));
    expect(ruth().archived_at).toBeNull();
  });
  it('does nothing when it is already the way he asked', () => {
    expect(setOffList(ruth(), false, existing(db), ctx()).update.leads).toHaveLength(0);
  });
});
