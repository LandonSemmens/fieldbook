import { describe, expect, it } from 'vitest';
import { type Ctx, type Existing, noExisting, recordVisit, resolveCall, type VisitInput } from '../src/booking';
import { checkinDate, checkinLater, checkinList, oneYearDate } from '../src/checkin';
import { addFact, askAbout, refusedAs, sameFact, undoFact } from '../src/facts';
import { addCodForm, formsToSign } from '../src/forms';
import { roughRoute } from '../src/route';
import type { Fact } from '../src/schema';
import { dayTotals, weekTotals } from '../src/totals';
import { startsAt, startVirtualNow, upcomingVirtuals, virtualReminders } from '../src/virtual';

let n = 0;
const NOW = '2027-01-14T22:00:00.000Z'; // Thu 4:00 pm Central
const ctx = (now = NOW): Ctx => ({ ownerId: 'me', now: new Date(now), newId: () => `id-${++n}` });
const FRI = '2027-01-15';
const lead = { id: 'lead-1', name: 'Andrea Fuller', address: '908 Magnolia Ct', last_met_at: null };
const visit = (over: Partial<VisitInput>, existing: Existing = noExisting(), c = ctx()) =>
  recordVisit({ lead, appointment: { id: 'a1', kind: 'visit' }, outcome: 'closed', ...over }, existing, c);

describe('last_met_at', () => {
  it.each(['closed', 'thinking', 'cod_signed', 'opai_signed'] as const)('%s counts as meeting', (outcome) => {
    const c = visit({ outcome });
    expect(c.insert.visits[0]!.met).toBe(1);
    expect(c.update.leads[0]).toMatchObject({ id: 'lead-1', patch: { last_met_at: NOW, checkin_later_until: null } });
  });

  it('a virtual counts too', () => {
    expect(visit({ appointment: { id: 'a1', kind: 'virtual' } }).update.leads).toHaveLength(1);
  });

  it('a no-show never moves it, and is marked no-show', () => {
    const c = visit({ outcome: 'no_show', met: true });
    expect(c.insert.visits[0]!.met).toBe(0);
    expect(c.update.leads).toEqual([]);
    expect(c.update.appointments[0]!.patch.status).toBe('no_show');
  });

  it('a reschedule moves it only if they met', () => {
    const next = { kind: 'callback', dueDate: '2027-01-20' } as const;
    expect(visit({ outcome: 'reschedule', next }).update.leads).toEqual([]);
    expect(visit({ outcome: 'reschedule', next, met: true }).update.leads).toHaveLength(1);
  });

  it('phone calls never move it', () => {
    const r = resolveCall({ lead }, { kind: 'callback', dueDate: '2027-01-20' }, noExisting(), ctx());
    expect(r.changes.update.leads).toEqual([]);
  });

  it('never goes backwards', () => {
    expect(visit({ lead: { ...lead, last_met_at: '2027-02-01T00:00:00.000Z' } }).update.leads).toEqual([]);
  });
});

describe('1-year check-in', () => {
  const person = (id: string, last_met_at: string | null, over = {}) => ({
    id, last_met_at, checkin_later_until: null as string | null, do_not_contact: 0, archived_at: null, ...over,
  });

  it('is one year after they met, in local time, and handles Feb 29', () => {
    expect(oneYearDate({ last_met_at: '2026-01-15T03:00:00.000Z' })).toBe('2027-01-14'); // 9 pm on the 14th
    expect(oneYearDate({ last_met_at: '2026-01-15 03:00:00Z' })).toBe('2027-01-14'); // as PowerSync writes it
    expect(oneYearDate({ last_met_at: '2028-02-29T18:00:00.000Z' })).toBe('2029-02-28');
    expect(oneYearDate({ last_met_at: null })).toBeNull();
  });

  it('lists who is due and the next 30 days, and skips Do not contact', () => {
    const list = checkinList(
      [
        person('today', '2026-01-14T18:00:00.000Z'),
        person('late', '2025-11-02T18:00:00.000Z'),
        person('soon', '2026-02-13T18:00:00.000Z'),
        person('far', '2026-02-14T18:00:00.000Z'),
        person('never', null),
        person('dnc', '2026-01-10T18:00:00.000Z', { do_not_contact: 1 }),
        person('gone', '2026-01-10T18:00:00.000Z', { archived_at: NOW }),
      ],
      '2027-01-14',
    );
    expect(list.due.map((r) => r.lead.id)).toEqual(['late', 'today']);
    expect(list.soon.map((r) => r.lead.id)).toEqual(['soon']);
  });

  it('Later pushes it back, never earlier than the year', () => {
    const c = checkinLater({ id: 'x' }, '2027-02-01', ctx());
    expect(c.update.leads[0]!.patch.checkin_later_until).toBe('2027-02-01');
    expect(checkinDate({ last_met_at: '2026-01-14T18:00:00.000Z', checkin_later_until: '2027-02-01' })).toBe('2027-02-01');
    expect(checkinDate({ last_met_at: '2026-06-01T18:00:00.000Z', checkin_later_until: '2027-02-01' })).toBe('2027-06-01');
    expect(() => checkinLater({ id: 'x' }, '2027-01-14', ctx())).toThrow('after today');
  });
});

describe('virtual appointments', () => {
  it('take a seat but add no route stop and no address', () => {
    const r = resolveCall({ lead }, { kind: 'book', as: 'virtual', day: FRI, slot: '19:00', seat: 1 }, noExisting(), ctx());
    expect(r.changes.insert.appointments[0]).toMatchObject({ kind: 'virtual', slot: '19:00', seat: 1, address: null });
    expect(r.changes.insert.route_stops).toEqual([]);
    expect(r.changes.insert.route_days).toEqual([]);
    const taken: Existing = { ...noExisting(), appointments: [{ id: 'v', day: FRI, slot: '19:00', seat: 1, status: 'booked' }] };
    expect(() => resolveCall({ lead }, { kind: 'book', day: FRI, slot: '19:00', seat: 1 }, taken, ctx())).toThrow('already booked');
  });

  it('stay virtual when rescheduled', () => {
    const c = visit({ appointment: { id: 'a1', kind: 'virtual' }, outcome: 'reschedule', next: { kind: 'book', day: FRI, slot: '19:00', seat: 2 } });
    expect(c.insert.appointments[0]).toMatchObject({ kind: 'virtual', rescheduled_from: 'a1' });
    expect(c.insert.route_stops).toEqual([]);
  });

  it('take time on the route but no driving', () => {
    const home = { lat: 30.7, lng: -88.05 };
    const stop = { lat: 30.75, lng: -88.05 };
    const visits = [
      { id: 'one', at: home, fixedTime: '13:00', lengthMin: 45 },
      { id: 'two', at: stop, fixedTime: '15:00', lengthMin: 45 },
    ];
    const without = roughRoute({ start: home, startTime: '12:30', stops: visits });
    const withVirtual = roughRoute({
      start: home,
      startTime: '12:30',
      stops: [...visits, { id: 'v', at: { lat: 32, lng: -86 }, fixedTime: '14:00', lengthMin: 40, noDriving: true }],
    });
    expect(withVirtual.totalKm).toBe(without.totalKm);
    expect(withVirtual.stops.find((s) => s.id === 'v')).toMatchObject({ legKm: null, legMin: null, unplaced: false, arrival: '14:00' });
  });

  it('lists what is coming up and reminds 10 minutes before and at the time', () => {
    const v = (id: string, day: string, exact_time: string | null, slot: string | null = null) => ({
      id, day, exact_time, slot, kind: 'virtual' as const, status: 'booked' as const, length_min: 40,
    });
    const now = new Date('2027-01-14T18:55:00');
    const list = upcomingVirtuals([v('fri', FRI, null, '12:00'), v('tonight', '2027-01-14', '19:00'), v('over', '2027-01-14', '13:00')], now);
    expect(list.map((x) => x.id)).toEqual(['tonight', 'fri']);
    expect(startsAt(list[1]!)).toEqual(new Date('2027-01-15T12:00:00'));
    expect(virtualReminders(list[0]!, new Date('2027-01-14T12:00:00'))).toEqual([new Date('2027-01-14T18:50:00'), new Date('2027-01-14T19:00:00')]);
    expect(virtualReminders(list[0]!, now)).toEqual([new Date('2027-01-14T19:00:00')]);
  });

  it('"Start one now" is on today without a seat, never for Do not contact', () => {
    expect(startVirtualNow({ ...lead, do_not_contact: 0 }, ctx()).insert.appointments[0]).toMatchObject({ kind: 'virtual', day: '2027-01-14', slot: null, seat: null, exact_time: '16:00' });
    expect(() => startVirtualNow({ ...lead, do_not_contact: 1 }, ctx())).toThrow('Do not contact');
  });
});

describe('COD forms', () => {
  const sold = [{ lead_id: 'lead-1', kind: 'new' as const }];
  const waiting: Existing = { ...noExisting(), appointments: [{ id: 'cod-1', lead_id: 'lead-1', kind: 'cod', day: FRI, slot: null, seat: null, status: 'booked' }] };
  const cod = { id: 'cod-1', kind: 'cod' as const };

  it('a letter puts a form on a day, without a seat, and on the route', () => {
    const c = addCodForm({ lead, day: FRI, time: '18:15' }, sold, noExisting(), ctx());
    expect(c.insert.appointments[0]).toMatchObject({ kind: 'cod', day: FRI, slot: null, seat: null, exact_time: '18:15' });
    expect(c.insert.route_stops).toHaveLength(1);
  });

  it('only for a client, and only one at a time', () => {
    expect(() => addCodForm({ lead, day: FRI }, [], noExisting(), ctx())).toThrow("hasn't signed");
    expect(() => addCodForm({ lead, day: FRI }, sold, waiting, ctx())).toThrow('already has');
  });

  it('stays until COD signed: a no-show or Thinking leaves it waiting', () => {
    for (const outcome of ['no_show', 'thinking'] as const) expect(visit({ appointment: cod, outcome }, waiting).update.appointments).toEqual([]);
    expect(visit({ appointment: cod, outcome: 'cod_signed', sale: { bb: 50 } }, waiting).update.appointments).toEqual([
      { id: 'cod-1', patch: expect.objectContaining({ status: 'done' }) },
    ]);
  });

  it('comes off when signed during another visit, and moves only to another day', () => {
    const c = visit({ outcome: 'cod_signed' }, waiting);
    expect(c.update.appointments.map((a) => [a.id, a.patch.status])).toEqual([['a1', 'done'], ['cod-1', 'done']]);
    const moved = visit({ appointment: cod, outcome: 'reschedule', next: { kind: 'book', day: '2027-01-18', slot: '17:00', seat: 1 } }, waiting);
    expect(moved.insert.appointments[0]!.kind).toBe('cod');
    expect(() => visit({ appointment: cod, outcome: 'reschedule', next: { kind: 'callback', dueDate: '2027-01-18' } }, waiting)).toThrow('Pick a new day');
  });

  it('lists every waiting form, even from an earlier day', () => {
    const f = (id: string, day: string, status: 'booked' | 'done', kind: 'cod' | 'visit' = 'cod') => ({ id, day, status, kind });
    expect(formsToSign([f('b', FRI, 'booked'), f('a', '2027-01-04', 'booked'), f('c', FRI, 'done'), f('d', FRI, 'booked', 'visit')]).map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('facts', () => {
  const add = (text: string, existing: Pick<Fact, 'lead_id' | 'text' | 'undone_at'>[] = []) =>
    addFact({ leadId: 'lead-1', kind: 'pet', text, source: 'call', callAtS: 95 }, existing, ctx());

  it('saves a normal one with the moment in the call', () => {
    expect(add('Dog: Pepper, a lab')).toMatchObject({ saved: true, changes: { insert: { facts: [{ text: 'Dog: Pepper, a lab', call_at_s: 95, undone_at: null }] } } });
  });

  it.each([
    ['had heart surgery in May', 'health'],
    ['Her husband is diabetic', 'health'],
    ['quit smoking last year', 'health'],
    ['He’s behind on the mortgage', 'money'],
    ['went through bankruptcy', 'money'],
    ['has a court date Tuesday', 'legal'],
    ['son is on probation', 'legal'],
    ['SSN 123-45-6789', 'number'],
    ['account 0012345678', 'number'],
    ['card 4111 1111 1111 1111', 'number'],
  ] as const)('refuses "%s" as %s', (text, why) => {
    expect(add(text)).toMatchObject({ saved: false, why });
  });

  it.each(['Coaches at the basketball court', 'Collects old coins, a coin collection', 'Worked at the shipyard 1998-2001', 'Works at a flower shop on Broad St', 'Anniversary is June 12', "Noah's first job"])(
    'allows "%s"',
    (text) => expect(refusedAs(text)).toBeNull(),
  );

  it('never adds an undone one again, even reworded', () => {
    const undone = [{ lead_id: 'lead-1', text: 'Dog: Pepper, a lab', undone_at: NOW }];
    expect(add('Has a lab named Pepper, a dog', undone)).toMatchObject({ saved: false, why: 'undone' });
    expect(add('Her dog Pepper is an old lab', undone)).toMatchObject({ saved: false, why: 'undone' });
    expect(add('Cat named Olive', undone)).toMatchObject({ saved: true });
    expect(addFact({ leadId: 'someone-else', kind: 'pet', text: 'Dog: Pepper, a lab' }, undone, ctx()).saved).toBe(true);
  });

  it('does not save the same one twice, and undo keeps the row', () => {
    expect(add('dog pepper lab', [{ lead_id: 'lead-1', text: 'Dog: Pepper, a lab', undone_at: null }])).toMatchObject({ saved: false, why: 'already-saved' });
    expect(undoFact({ id: 'f1', undone_at: null }, ctx()).update.facts).toEqual([{ id: 'f1', patch: { undone_at: NOW, updated_at: NOW } }]);
    expect(sameFact('dog', 'dog named Pepper')).toBe(false);
  });

  it('"Ask about" hides undone ones, newest first', () => {
    const f = (id: string, created_at: string, undone_at: string | null = null) => ({ id, lead_id: 'x', created_at, undone_at });
    expect(askAbout([f('a', '2027-01-01'), f('b', '2027-01-03'), f('c', '2027-01-04', NOW)], 'x').map((q) => q.id)).toEqual(['b', 'a']);
  });
});

describe('what he signed', () => {
  it('Closed saves the counts and turns the door green', () => {
    const c = visit({ sale: { adp: 1, dc: 1, refs: 5, bb: 13.15 }, doorId: 'd1' });
    expect(c.insert.sales[0]).toMatchObject({ kind: 'new', adp: 1, dc: 1, wk: 0, refs: 5, bb: 13.15, virtual: 0, visit_id: c.insert.visits[0]!.id });
    expect(c.update.doors[0]).toMatchObject({ id: 'd1', patch: { status: 'closed' } });
    expect(visit({ outcome: 'opai_signed', sale: { bb: 5.44 }, appointment: { id: 'v', kind: 'virtual' } }).insert.sales[0]).toMatchObject({ kind: 'opai', virtual: 1 });
  });

  it('refuses bad counts, and counts on the other outcomes', () => {
    expect(() => visit({ sale: { adp: 1.5 } })).toThrow('whole number');
    expect(() => visit({ sale: { bb: -1 } })).toThrow('bb');
    expect(() => visit({ outcome: 'thinking', sale: { adp: 1 } })).toThrow('Counts only go with');
  });

  it('adds up a day and a Monday-to-Sunday week', () => {
    const s = (at: string, bb: number, kind: 'new' | 'cod' | 'opai' = 'new') => ({ at, kind, adp: 1, dc: 0, wk: 0, refs: 2, bb });
    const sales = [
      s('2027-01-14T19:00:00.000Z', 13.15),
      s('2027-01-15T04:30:00.000Z', 8.5), // still Thursday, 10:30 pm
      s('2027-01-12T19:00:00.000Z', 50, 'cod'),
      s('2027-01-18T19:00:00.000Z', 99), // next Monday
      s('2027-01-10T19:00:00.000Z', 99), // the Sunday before
    ];
    const visits = [{ at: '2027-01-14T19:00:00.000Z', met: 1 }, { at: '2027-01-14T20:00:00.000Z', met: 0 }];
    expect(dayTotals(sales, visits, '2027-01-14')).toEqual({ met: 1, closed: 2, codSigned: 0, opaiSigned: 0, adp: 2, dc: 0, wk: 0, refs: 4, bb: 21.65 });
    const week = weekTotals(sales, visits, '2027-01-17');
    expect(week.days.map((d) => d.day)).toEqual(['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17']);
    expect(week.total).toMatchObject({ closed: 2, codSigned: 1, bb: 71.65 });
  });
});

describe('check-ins a few days early', () => {
  it('shows someone as due before their date when he asks, never after', () => {
    const lead = { id: 'x', last_met_at: '2026-01-20T18:00:00', checkin_later_until: null, do_not_contact: 0, archived_at: null };
    expect(checkinList([lead], '2027-01-15').soon).toHaveLength(1);
    expect(checkinList([lead], '2027-01-15', 5).due).toHaveLength(1);
    expect(checkinList([lead], '2027-01-15', 4).due).toHaveLength(0);
  });
});
