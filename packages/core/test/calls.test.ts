import { describe, expect, it } from 'vitest';
import { type Ctx, type Existing, noExisting, type Person, resolveCall } from '../src/booking';
import { callableCallbacks, callbackList } from '../src/callbacks';
import {
  addCallbackFor,
  assertCanCall,
  boardPairs,
  callbackDayChoices,
  finishCallback,
  moveCallback,
  nearHints,
  startVirtualNowFor,
} from '../src/calls';
import type { CallOutcome } from '../src/schema';
import { dayStats } from '../src/stats';
import { nextTry, OUTCOME_KEYS, outcomeStatus } from '../src/tries';

// Monday 2027-01-11, 3:00 pm local.
const NOW = new Date(2027, 0, 11, 15, 0);
const ctx = (now = NOW): Ctx => {
  let n = 0;
  return { ownerId: 'me', now, newId: () => `id-${++n}` };
};
const dana = { id: 'dana', name: 'Dana Whitfield', address: '2207 Hollow Bend Rd', do_not_call: 0, do_not_contact: 0 };
const withCallback = (due_time: string | null = '16:00'): Existing => ({
  ...noExisting(),
  callbacks: [{ id: 'cb1', lead_id: 'dana', status: 'open', due_date: '2027-01-11', due_time }],
});

describe('callbacks: add, finish, move', () => {
  it('adding one replaces the open callback for that person', () => {
    const c = addCallbackFor(dana, { kind: 'callback', dueDate: '2027-01-14', dueTime: '17:00' }, withCallback(), ctx());
    expect(c.update.callbacks).toHaveLength(1);
    expect(c.update.callbacks[0]!.patch).toMatchObject({ status: 'done' });
    expect(c.insert.callbacks).toHaveLength(1);
    expect(c.insert.callbacks[0]).toMatchObject({ lead_id: 'dana', due_date: '2027-01-14', due_time: '17:00', status: 'open' });
    // Setting a callback without a call is not a dial.
    expect(c.insert.call_attempts).toHaveLength(0);
  });

  it('finishing closes it and leaves no new callback', () => {
    const c = finishCallback({ id: 'cb1', status: 'open' }, ctx());
    expect(c.update.callbacks[0]).toMatchObject({ id: 'cb1', patch: { status: 'done' } });
    expect(c.insert.callbacks).toHaveLength(0);
    expect(finishCallback({ id: 'cb1', status: 'booked' }, ctx()).update.callbacks).toEqual([]);
  });

  it('moving keeps it one callback and keeps the time unless a new one is given', () => {
    const keep = moveCallback({ id: 'cb1', status: 'open', due_time: '16:00' }, { dueDate: '2027-01-13' }, ctx());
    expect(keep.update.callbacks[0]!.patch).toMatchObject({ due_date: '2027-01-13', due_time: '16:00' });
    const change = moveCallback({ id: 'cb1', status: 'open', due_time: '16:00' }, { dueDate: '2027-01-13', dueTime: '19:30', note: ' after work ' }, ctx());
    expect(change.update.callbacks[0]!.patch).toMatchObject({ due_time: '19:30', note: 'after work' });
    const clear = moveCallback({ id: 'cb1', status: 'open', due_time: '16:00' }, { dueDate: '2027-01-13', dueTime: null }, ctx());
    expect(clear.update.callbacks[0]!.patch).toMatchObject({ due_time: null });
    expect(clear.insert.callbacks).toHaveLength(0);
  });

  it('refuses a Sunday, a bad date and a closed callback', () => {
    expect(() => moveCallback({ id: 'cb1', status: 'open' }, { dueDate: '2027-01-17' }, ctx())).toThrow('Sunday');
    expect(() => moveCallback({ id: 'cb1', status: 'open' }, { dueDate: 'soon' }, ctx())).toThrow('Not a date');
    expect(() => moveCallback({ id: 'cb1', status: 'done' }, { dueDate: '2027-01-13' }, ctx())).toThrow('closed');
  });

  it('booking closes the callback', () => {
    const r = resolveCall({ lead: dana }, { kind: 'book', day: '2027-01-12', slot: '17:00', seat: 1, exactTime: '17:30' }, withCallback(), ctx());
    expect(r.changes.update.callbacks[0]).toMatchObject({ id: 'cb1', patch: { status: 'booked' } });
  });

  it('the day choices skip Sunday and start with Today and Tomorrow', () => {
    const days = callbackDayChoices('2027-01-15'); // Friday
    expect(days.slice(0, 3).map((d) => d.label)).toEqual(['Today', 'Tomorrow', 'Mon']);
    expect(days.some((d) => d.date === '2027-01-17')).toBe(false);
  });
});

describe('the list: due, overdue and upcoming', () => {
  const cb = (id: string, due_date: string, due_time: string | null = null) => ({
    id,
    lead_id: `l-${id}`,
    due_date,
    due_time,
    status: 'open' as const,
  });
  it('splits into today, overdue, later this week and after this week', () => {
    const list = callbackList([cb('a', '2027-01-11', '16:00'), cb('b', '2027-01-08'), cb('c', '2027-01-13'), cb('d', '2027-01-19')], NOW);
    expect(list.due.map((d) => [d.callback.id, d.state])).toEqual([
      ['a', 'today'],
      ['b', 'overdue'],
    ]);
    expect(list.later.map((c) => c.id)).toEqual(['c']);
    expect(list.beyond.map((c) => c.id)).toEqual(['d']);
  });
  it('leaves out people marked Do not call, but keeps strangers', () => {
    const leads = new Map([
      ['l-a', { do_not_call: 1 }],
      ['l-b', { do_not_call: 0 }],
    ]);
    expect(callableCallbacks([cb('a', '2027-01-11'), cb('b', '2027-01-11'), cb('z', '2027-01-11')], leads).map((c) => c.id)).toEqual(['b', 'z']);
  });
});

describe('an outcome sets the next step', () => {
  it('no answer tries again tomorrow at the callback time; voicemail two days later', () => {
    expect(nextTry('no_answer', NOW, '16:00')).toEqual({ date: '2027-01-12', time: '16:00' });
    expect(nextTry('voicemail', NOW, null)).toEqual({ date: '2027-01-13', time: '15:00' });
    // Saturday's next try is Monday: no Sundays.
    expect(nextTry('no_answer', new Date(2027, 0, 16, 18, 0), null).date).toBe('2027-01-18');
  });
  it('moves their callback instead of leaving it overdue', () => {
    const r = resolveCall({ lead: dana }, { kind: 'outcome', outcome: 'no_answer' }, withCallback('16:00'), ctx());
    expect(r.changes.update.callbacks[0]).toMatchObject({ id: 'cb1', patch: { due_date: '2027-01-12', due_time: '16:00' } });
    expect(r.changes.insert.callbacks).toHaveLength(0);
    expect(r.changes.insert.call_attempts[0]).toMatchObject({ outcome: 'no_answer' });
  });
  it('makes a callback when they had none', () => {
    const r = resolveCall({ lead: dana }, { kind: 'outcome', outcome: 'voicemail' }, noExisting(), ctx());
    expect(r.changes.insert.callbacks[0]).toMatchObject({ lead_id: 'dana', due_date: '2027-01-13', due_time: '15:00' });
  });
  it('not interested and wrong number take them off the list', () => {
    for (const outcome of ['not_interested', 'wrong_number'] as const) {
      const r = resolveCall({ lead: dana }, { kind: 'outcome', outcome }, withCallback(), ctx());
      expect(r.changes.update.callbacks[0]).toMatchObject({ patch: { status: 'cancelled' } });
    }
  });
  it('a blank card with no answer saves nothing, and says so', () => {
    const r = resolveCall({ draft: { name: 'New Person' } }, { kind: 'outcome', outcome: 'no_answer' }, noExisting(), ctx());
    expect(r).toMatchObject({ saved: false, leadId: null });
    expect(outcomeStatus('no_answer', NOW, false)).toContain('Nothing saved');
  });
  it('every key has words for the status line', () => {
    expect(OUTCOME_KEYS.map((k) => k.key).join('')).toBe('12345');
    expect(outcomeStatus('no_answer', NOW, true, '16:00')).toBe('Trying again tomorrow, same time (4 pm)');
    expect(outcomeStatus('voicemail', NOW, true, '16:00')).toBe('Voicemail logged. Next try Wed, 4 pm');
  });
  it('remembers the script and how long it ran', () => {
    const r = resolveCall({ lead: dana }, { kind: 'outcome', outcome: 'no_answer' }, noExisting(), ctx(), { scriptId: 's1', durationS: 42 });
    expect(r.changes.insert.call_attempts[0]).toMatchObject({ script_id: 's1', duration_s: 42 });
  });
});

describe('Do not call', () => {
  const dnc = { ...dana, do_not_call: 1 };
  it('no call, no outcome, no callback, no virtual, but the visit still books', () => {
    expect(() => assertCanCall(dnc)).toThrow('Do not call');
    expect(() => resolveCall({ lead: dnc }, { kind: 'outcome', outcome: 'no_answer' }, noExisting(), ctx())).toThrow('Do not call');
    expect(() => resolveCall({ lead: dnc }, { kind: 'callback', dueDate: '2027-01-13' }, noExisting(), ctx())).toThrow('Do not call');
    expect(() => addCallbackFor(dnc, { kind: 'callback', dueDate: '2027-01-13' }, noExisting(), ctx())).toThrow('Do not call');
    expect(() => startVirtualNowFor({ lead: dnc }, ctx())).toThrow('Do not call');
    expect(resolveCall({ lead: dnc }, { kind: 'book', day: '2027-01-12', slot: '17:00', seat: 1 }, noExisting(), ctx()).saved).toBe(true);
  });
  it('do not contact stops everything', () => {
    expect(() => assertCanCall({ ...dana, do_not_contact: 1 })).toThrow('Do not contact');
  });
});

describe('a virtual on the spot', () => {
  it('puts a known person on today without a seat', () => {
    const { changes } = startVirtualNowFor({ lead: dana }, ctx());
    expect(changes.insert.appointments[0]).toMatchObject({ kind: 'virtual', day: '2027-01-11', slot: null, seat: null, exact_time: '15:00', address: null });
    expect(changes.insert.route_stops).toHaveLength(0);
  });
  it('saves someone new, because he is sitting down with them', () => {
    const { changes, leadId } = startVirtualNowFor({ draft: { name: 'New Person', phone: '251-555-0100' } }, ctx());
    expect(changes.insert.leads[0]!.id).toBe(leadId);
    expect(changes.insert.appointments[0]!.lead_id).toBe(leadId);
  });
});

describe('double and triple booking is on purpose', () => {
  it('three people can share a slot, a fourth cannot', () => {
    let existing = noExisting();
    for (let seat = 1; seat <= 3; seat++) {
      const person: Person = { draft: { name: `Person ${seat}` } };
      const r = resolveCall(person, { kind: 'book', day: '2027-01-12', slot: '17:00', seat }, existing, ctx());
      existing = { ...existing, appointments: [...existing.appointments, ...(r.changes.insert.appointments as Existing['appointments'])] };
    }
    expect(existing.appointments).toHaveLength(3);
    const four: Person = { draft: { name: 'Person 4' } };
    expect(() => resolveCall(four, { kind: 'book', day: '2027-01-12', slot: '17:00', seat: 3 }, existing, ctx())).toThrow('already booked');
    expect(() => resolveCall(four, { kind: 'book', day: '2027-01-12', slot: '17:00', seat: 4 }, existing, ctx())).toThrow('Seat must be');
  });
  it('Saturday runs 8 am to 4 pm, and 4 pm is an hour of its own', () => {
    const sat = '2027-01-16';
    const who: Person = { draft: { name: 'A' } };
    expect(resolveCall(who, { kind: 'book', day: sat, slot: '08:00', seat: 1, exactTime: '08:30' }, noExisting(), ctx()).saved).toBe(true);
    expect(resolveCall(who, { kind: 'book', day: sat, slot: '16:00', seat: 1, exactTime: '16:20' }, noExisting(), ctx()).saved).toBe(true);
    expect(() => resolveCall(who, { kind: 'book', day: sat, slot: '15:00', seat: 1, exactTime: '16:00' }, noExisting(), ctx())).toThrow('outside');
  });
  it('books any time on any day: early, late, or a Sunday', () => {
    const who: Person = { draft: { name: 'A' } };
    const book = (day: string, slot: string, exactTime: string) =>
      resolveCall(who, { kind: 'book', day, slot, seat: 1, exactTime }, noExisting(), ctx()).changes.insert.appointments[0];
    expect(book('2027-01-12', '09:00', '09:30')).toMatchObject({ slot: '09:00', exact_time: '09:30' });
    expect(book('2027-01-12', '23:00', '23:59')).toMatchObject({ slot: '23:00', exact_time: '23:59' });
    expect(book('2027-01-17', '14:00', '14:15')).toMatchObject({ day: '2027-01-17', slot: '14:00' });
  });
  it('nobody is on a sheet until they pick a time', () => {
    const r = resolveCall({ draft: { name: 'A' } }, { kind: 'outcome', outcome: 'voicemail' }, noExisting(), ctx());
    expect(r.changes.insert.appointments).toHaveLength(0);
  });
});

describe('the stats bar comes from the records', () => {
  it('counts dials, talked and booked from call attempts, today only', () => {
    const attempts: { at: string; outcome: CallOutcome }[] = [];
    const log = (outcome: CallOutcome, when = NOW) => attempts.push({ at: when.toISOString(), outcome });
    for (const o of ['no_answer', 'voicemail', 'wrong_number', 'callback', 'booked', 'not_interested'] as const) log(o);
    log('no_answer', new Date(2027, 0, 8, 12, 0));
    expect(dayStats(attempts, '2027-01-11')).toEqual({ dials: 6, talked: 3, booked: 1 });
    expect(dayStats(attempts, '2027-01-08')).toEqual({ dials: 1, talked: 0, booked: 0 });
  });
  it('a call finished through resolveCall adds one dial, and one booked when it books', () => {
    const r = resolveCall({ draft: { name: 'A' } }, { kind: 'book', day: '2027-01-12', slot: '17:00', seat: 1 }, noExisting(), ctx());
    expect(dayStats(r.changes.insert.call_attempts, '2027-01-11')).toEqual({ dials: 1, talked: 1, booked: 1 });
    const q = resolveCall({ lead: dana }, { kind: 'outcome', outcome: 'no_answer' }, noExisting(), ctx());
    expect(dayStats(q.changes.insert.call_attempts, '2027-01-11')).toEqual({ dials: 1, talked: 0, booked: 0 });
  });
});

describe('the board', () => {
  it('offers sliding pairs of days that have slots (no Sundays)', () => {
    expect(boardPairs('2027-01-14')).toEqual([
      ['2027-01-15', '2027-01-16'],
      ['2027-01-16', '2027-01-18'],
      ['2027-01-18', '2027-01-19'],
    ]);
  });
  it('marks seats close to a stop, in the same slot or next to it', () => {
    const leads = new Map([
      ['a', { name: 'Hollis Webb', lat: 30.6954, lng: -88.0399 }],
      ['far', { name: 'Far Away', lat: 31.5, lng: -88.0 }],
    ]);
    const appts = [
      { id: '1', day: '2027-01-12', slot: '18:00', seat: 1, status: 'booked' as const, lead_id: 'a' },
      { id: '2', day: '2027-01-12', slot: '12:00', seat: 1, status: 'booked' as const, lead_id: 'far' },
    ];
    const hints = nearHints('2027-01-12', { lat: 30.7, lng: -88.05 }, appts, leads);
    expect([...hints.keys()].sort()).toEqual(['17:00', '18:00', '19:00']);
    expect(hints.get('18:00')).toMatchObject({ who: 'Hollis' });
    expect(nearHints('2027-01-12', { lat: null, lng: null }, appts, leads).size).toBe(0);
  });
});
