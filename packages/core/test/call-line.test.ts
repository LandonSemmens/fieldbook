import { describe, expect, it } from 'vitest';
import { applyChanges, revertChanges } from '../src/apply';
import type { ExistingStops } from '../src/appointments';
import { type Ctx, RuleError } from '../src/booking';
import { aim, BLANK_LINE, bookingsAhead, type CallLine, cellText, editCell, finishLine, type Landing, lineEmpty, lineFor, liveSheet, openTimes, penPhone, readSponsor, readWhen, takeOff, timeText, whenOn, whenText } from '../src/call-line';
import { sheetRows } from '../src/printsheet';
import type { Appointment, Lead } from '../src/schema';
import { buildSeed } from '../src/seed';
import { slotsForDay } from '../src/slots';

// A Monday. The board opens on Tuesday and Wednesday.
const TODAY = '2027-01-11';
const now = new Date(`${TODAY}T14:20:00`);
const [TUE, WED, THU, SAT] = ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-16'];
const w = { now, shown: [TUE, THU], active: TUE };
const at = (text: string, extra = {}) => {
  const r = readWhen(text, { ...w, ...extra });
  return r.kind === 'when' ? [r.day, r.time ?? r.slot] : r.kind;
};

describe('what he types in Time', () => {
  it.each([
    ['5:30', TUE, '17:30'],
    ['530', TUE, '17:30'],
    ['5', TUE, '17:00'],
    ['thu 5:30', THU, '17:30'],
    ['Thursday at 5:30', THU, '17:30'],
    ['5:30 thu', THU, '17:30'],
    ['wed 4', WED, '16:00'],
    ['sat 9', SAT, '09:00'],
    ['sat 1', SAT, '13:00'],
    ['tomorrow 4', TUE, '16:00'],
    ['1/14 3pm', THU, '15:00'],
    ['jan 14 3', THU, '15:00'],
    ['jan 14th 11am', THU, '11:00'],
    ['noon', TUE, '12:00'],
    ['tue 17:30', TUE, '17:30'],
    ['today 6', TODAY, '18:00'],
    ['mon 6', TODAY, '18:00'],
    ['mon 1', '2027-01-18', '13:00'],
    ['thu 5-6', THU, '17:00'],
    ['12-3', TUE, '12:00'],
    ['sat 9am-10am', SAT, '09:00'],
  ])('%s', (text, day, time) => expect(at(text)).toEqual([day, time]));

  it('says what is missing, and never guesses', () => {
    expect(readWhen('thu', w)).toEqual({ kind: 'part', day: THU, say: 'What time Thursday?' });
    expect(at('')).toBe('empty');
    expect(at('banana')).toBe('part');
    expect(at('25:00')).toBe('part');
    expect(at('13/45 3')).toBe('part');
    expect(at('now')).toBe('now');
  });

  it('a callback: a day is enough, and nine is the morning', () => {
    expect(at('mon 4', { callback: true })).toEqual(['2027-01-18', '16:00']);
    expect(at('mon', { callback: true })).toEqual(['2027-01-18', null]);
    expect(at('wed 9', { callback: true })).toEqual([WED, '09:00']);
    expect(at('6', { callback: true })).toEqual([TODAY, '18:00']);
    expect(at('1', { callback: true })).toEqual([TUE, '13:00']);
    expect(readWhen('cb fri', w)).toMatchObject({ kind: 'when', day: '2027-01-15', callback: true });
  });

  it('writes a slot in a way it can read back', () => {
    for (const day of [TUE, SAT])
      for (const s of slotsForDay(day)) {
        expect(readWhen(whenText(day, s), { ...w, shown: [day] })).toMatchObject({ kind: 'when', day, slot: s.key });
        expect(readWhen(whenText(day, s, s.start), { ...w, shown: [day] })).toMatchObject({ kind: 'when', day, time: s.start });
      }
  });
});

const line = (over: Partial<CallLine> = {}): CallLine => ({ ...BLANK_LINE, name: 'Dana Whitfield', address: '2207 Hollow Bend Rd', phone: '2515550110', sponsor: 'Marcus Lee, brother pos', notes: 'red Nissan, call first', ...over });
const empty: ExistingStops = { appointments: [], callbacks: [], routeDays: [], routeStops: [] };
let n = 0;
const ctx: Ctx = { ownerId: 'me', now, newId: () => `id${++n}` };
const land = (l: CallLine, appts: Appointment[] = []): Landing => {
  const a = aim(l, appts, w);
  if (a.kind !== 'land') throw new Error(`${a.kind} ${'say' in a ? a.say : ''}`);
  return a;
};
const seeded = () => {
  const data = buildSeed(TODAY);
  const existing = (d = data): ExistingStops => ({ appointments: d.appointments, callbacks: d.callbacks, routeDays: d.route_days, routeStops: d.route_stops, calls: d.call_attempts });
  return { data, existing };
};

describe('the row he picked', () => {
  const slot = slotsForDay(THU)[4]!;
  it('is kept with its whole date, so another day in front can’t move it', () => {
    for (const active of [TUE, THU, SAT]) {
      expect(readWhen(whenOn(THU, slot), { ...w, active })).toMatchObject({ kind: 'when', day: THU, slot: slot.start, time: null });
      expect(readWhen(whenOn(THU, slot, '18:15'), { ...w, active })).toMatchObject({ day: THU, time: '18:15' });
    }
  });
  it('shows in the box as only the time', () => {
    expect(timeText(THU, slot, '18:15')).toMatch(/^6:15/);
    expect(timeText(THU, slot)).not.toMatch(/thu|\//i);
  });
  it('a year he types is that year, and a day that isn’t real is said', () => {
    expect(at('1/14/28 5:30')).toEqual(['2028-01-14', '17:30']);
    expect(readWhen('2/30/27 5', w)).toMatchObject({ kind: 'part' });
  });
});

describe('where the line lands', () => {
  it('Time first, then a time in the notes', () => {
    expect(land(line({ time: 'thu 5:30' }))).toMatchObject({ day: THU, slot: '17:00', seat: 1, exact: '17:30' });
    expect(land(line({ notes: 'red Nissan, thu 5:30' }))).toMatchObject({ day: THU, exact: '17:30' });
    expect(aim(line(), [], w)).toEqual({ kind: 'none' });
    expect(aim(line({ notes: 'cb wed 4' }), [], w)).toEqual({ kind: 'callback', day: WED, time: '16:00' });
    expect(aim(line({ mode: 'callback', time: 'wed' }), [], w)).toEqual({ kind: 'callback', day: WED, time: null });
  });
  it('the third seat, then full', () => {
    const appts = [1, 2, 3].map((seat) => ({ id: `s${seat}`, day: TUE, slot: '17:00', seat, status: 'booked' }) as Appointment);
    expect(land(line({ time: '5:30' }), appts.slice(0, 2)).seat).toBe(3);
    expect(aim(line({ time: '5:30' }), appts, w)).toMatchObject({ kind: 'say', say: '5–6 pm Tuesday is full. Pick another time.' });
  });
  it('a day gone by is not a day to book', () => expect(aim(line({ time: '5' }), [], { ...w, active: '2027-01-08' })).toMatchObject({ kind: 'say' }));
});

describe('finishing the line', () => {
  it('someone new goes on the sheet with everything he typed', () => {
    const l = line({ time: 'thu 5:30' });
    const { changes, appointmentId } = finishLine(l, { kind: 'book', to: land(l) }, [], empty, ctx);
    const lead = changes.insert.leads[0]!;
    expect(lead).toMatchObject({ name: 'Dana Whitfield', phone: '251-555-0110', sponsor_text: 'Marcus Lee, brother', possible: 1, spot_it: 'red Nissan', notes: 'call first' });
    expect(changes.insert.appointments[0]).toMatchObject({ id: appointmentId, day: THU, slot: '17:00', exact_time: '17:30', kind: 'visit' });
    expect(changes.insert.call_attempts).toHaveLength(1);
  });

  it('the preview row is the row that gets saved', () => {
    const l = line({ time: 'thu 5:30' });
    const { data, existing } = seeded();
    const to = land(l, data.appointments as Appointment[]);
    const before = new Map(data.leads.map((x) => [x.id, x]));
    const preview = liveSheet(THU, data.appointments, before, l, to).map((x) => x.row);
    const after = applyChanges(data, finishLine(l, { kind: 'book', to }, data.leads, existing(), ctx).changes);
    expect(preview).toEqual(sheetRows(THU, after.appointments, new Map(after.leads.map((x) => [x.id, x]))));
  });

  it('nobody goes on without a name, and health is refused', () => {
    const l = line({ time: 'thu 5', name: ' ' });
    expect(() => finishLine(l, { kind: 'book', to: land(l) }, [], empty, ctx)).toThrow('Add a name first.');
    const sick = line({ time: 'thu 5', notes: 'has diabetes' });
    expect(() => finishLine(sick, { kind: 'book', to: land(sick) }, [], empty, ctx)).toThrow(RuleError);
  });

  it('someone he has: fixes go on them, notes go on the visit, the callback closes, and Undo puts it all back', () => {
    const { data, existing } = seeded();
    const cb = data.callbacks.find((c) => c.status === 'open' && !data.leads.find((l) => l.id === c.lead_id)!.do_not_call)!;
    const lead = data.leads.find((l) => l.id === cb.lead_id)!;
    const l = lineFor(lead, { time: 'thu 7', address: '9 New St', notes: 'blue truck, gate is locked', callbackId: cb.id });
    const { changes, appointmentId } = finishLine(l, { kind: 'book', to: land(l, data.appointments as Appointment[]) }, data.leads, existing(), ctx);
    const after = applyChanges(data, changes);
    expect(after.leads.find((x) => x.id === lead.id)).toMatchObject({ address: '9 New St', name: lead.name });
    expect(after.leads.find((x) => x.id === lead.id)!.spot_it).toContain('blue truck');
    expect(after.appointments.find((a) => a.id === appointmentId)).toMatchObject({ notes: 'gate is locked', address: '9 New St' });
    expect(after.callbacks.find((c) => c.id === cb.id)!.status).toBe('booked');
    expect(revertChanges(after, changes, data)).toEqual(data);
  });

  it('DNC typed in the notes: the visit is fine, the phone is not', () => {
    const l = line({ time: 'thu 5', notes: 'dnc' });
    expect(finishLine(l, { kind: 'book', to: land(l) }, [], empty, ctx).changes.insert.leads[0]!.do_not_call).toBe(1);
    expect(() => finishLine({ ...l, as: 'virtual' }, { kind: 'book', to: land(l) }, [], empty, ctx)).toThrow('DNC');
    expect(() => finishLine(l, { kind: 'callback', day: THU, time: null }, [], empty, ctx)).toThrow('DNC');
  });

  it('a virtual keeps the address they have', () => {
    const { data, existing } = seeded();
    const lead = data.leads.find((l) => l.address && !l.do_not_call)!;
    const l = { ...lineFor(lead), address: 'Virtual', time: 'thu 7' };
    const { changes } = finishLine(l, { kind: 'book', to: land(l, data.appointments as Appointment[]) }, data.leads, existing(), ctx);
    expect(changes.insert.appointments[0]!.kind).toBe('virtual');
    expect(applyChanges(data, changes).leads.find((x) => x.id === lead.id)!.address).toBe(lead.address);
  });

  it('no answer on someone new is a dial and no lead', () => {
    const { changes } = finishLine(line(), { kind: 'outcome', outcome: 'no_answer' }, [], empty, ctx);
    expect(changes.insert.leads).toHaveLength(0);
    expect(changes.insert.call_attempts[0]).toMatchObject({ phone: '2515550110', name: 'Dana Whitfield', outcome: 'no_answer' });
  });
});

describe('fixing a box on the sheet', () => {
  const setup = () => {
    const { data } = seeded();
    const l = line({ time: 'thu 5:30' });
    const r = finishLine(l, { kind: 'book', to: land(l, data.appointments as Appointment[]) }, data.leads, { ...empty, appointments: data.appointments, routeDays: data.route_days, routeStops: data.route_stops }, ctx);
    const d = applyChanges(data, r.changes);
    const of = (x: typeof d) => ({ a: x.appointments.find((a) => a.id === r.appointmentId)!, lead: x.leads.find((q) => q.id === r.leadId)! });
    const edit = (x: typeof d, field: Parameters<typeof cellText>[2], text: string) => {
      const { a, lead } = of(x);
      return applyChanges(x, editCell(a, lead, field, text, { appointments: x.appointments, callbacks: x.callbacks, routeDays: x.route_days, routeStops: x.route_stops }, w, ctx));
    };
    return { d, of, edit };
  };
  it('leaving a box as it was changes nothing', () => {
    const { d, of, edit } = setup();
    const { a, lead } = of(d);
    for (const f of ['time', 'name', 'address', 'phone', 'sponsor', 'notes'] as const) expect(edit(d, f, cellText(a, lead, f))).toEqual(d);
  });
  it('the time moves them to that slot, or that day', () => {
    const { d, of, edit } = setup();
    expect(of(edit(d, 'time', '7:15')).a).toMatchObject({ day: THU, slot: '19:00', exact_time: '19:15' });
    expect(of(edit(d, 'time', 'sat 9')).a).toMatchObject({ day: SAT, slot: '09:00', exact_time: '09:00' });
    expect(of(edit(d, 'time', '')).a).toMatchObject({ slot: '17:00', exact_time: null });
    expect(of(edit(d, 'time', '6-7')).a).toMatchObject({ slot: '18:00', exact_time: null });
    expect(() => edit(d, 'time', 'soon')).toThrow('Type the time like 5:30.');
  });
  it('sponsor and Pos, the phone, the address and Virtual', () => {
    const { d, of, edit } = setup();
    expect(of(edit(d, 'sponsor', 'Dad')).lead).toMatchObject({ sponsor_text: 'Dad', possible: 0 });
    expect(of(edit(d, 'phone', '251 555 0199')).lead.phone).toBe('251-555-0199');
    expect(of(edit(d, 'address', '1 Elm St'))).toMatchObject({ a: { address: '1 Elm St' }, lead: { address: '1 Elm St' } });
    const v = edit(d, 'address', 'virtual');
    expect(of(v)).toMatchObject({ a: { kind: 'virtual', address: null }, lead: { address: '2207 Hollow Bend Rd' } });
    expect(v.route_stops.filter((s) => s.appointment_id === of(v).a.id).every((s) => s.status === 'skipped')).toBe(true);
    expect(of(edit(v, 'address', '2 Oak St')).a).toMatchObject({ kind: 'visit', address: '2 Oak St' });
  });
  it('notes: each part goes back where it came from', () => {
    const { d, of, edit } = setup();
    const shown = (x: typeof d) => cellText(of(x).a, of(x).lead, 'notes');
    expect(shown(d)).toBe('red Nissan · call first');
    expect(shown(edit(d, 'notes', 'red Nissan Sentra · call first'))).toBe('red Nissan Sentra · call first');
    expect(of(edit(d, 'notes', 'red Nissan Sentra · call first')).lead.spot_it).toBe('red Nissan Sentra');
    expect(shown(edit(d, 'notes', 'red Nissan'))).toBe('red Nissan');
    expect(shown(edit(d, 'notes', ''))).toBe('');
    const dnc = edit(d, 'notes', 'red Nissan · call first · DNC');
    expect(of(dnc).lead.do_not_call).toBe(1);
  });
  it('off the sheet frees the seat and keeps the person', () => {
    const { d, of } = setup();
    const off = applyChanges(d, takeOff(of(d).a, { ...empty, routeStops: d.route_stops }, ctx));
    expect(of(off).a.status).toBe('cancelled');
    expect(sheetRows(THU, off.appointments, new Map(off.leads.map((x: Lead) => [x.id, x]))).some((r) => r.name === 'Dana Whitfield')).toBe(false);
  });
});

describe('the phone’s time buttons', () => {
  it('one per open slot, close ones first, never a time someone has or one gone by', () => {
    const appts = [{ id: 'a', day: TUE, slot: '17:00', seat: 1, status: 'booked', exact_time: '17:00' } as Appointment];
    const near = new Map([['18:00', { slot: '18:00', minutes: 4, who: 'Hollis' }]]);
    const t = openTimes(TUE, appts, near, now);
    expect(t[0]).toMatchObject({ exact: '18:00', near: { minutes: 4 } });
    expect(t.map((x) => x.exact)).toEqual(['18:00', '12:00', '15:00', '16:00', '17:30', '19:00', '20:00']);
    expect(openTimes(TODAY, [], new Map(), now)[0]!.exact).toBe('14:30');
  });
});

it('small readings', () => {
  expect(penPhone('(251) 555-0110')).toBe('251-555-0110');
  expect(penPhone('25155')).toBe('25155');
  expect(readSponsor('Dad')).toEqual({ sponsor: 'Dad', possible: false });
  expect(readSponsor('Pos')).toEqual({ sponsor: null, possible: true });
  expect(readSponsor('Kim Fuller, sister · Pos')).toEqual({ sponsor: 'Kim Fuller, sister', possible: true });
  expect(lineEmpty(BLANK_LINE)).toBe(true);
  expect(lineEmpty({ ...BLANK_LINE, notes: 'x' })).toBe(false);
});

describe('who is already booked', () => {
  const a = (over: object) => ({ lead_id: 'x', status: 'booked', kind: 'visit', day: TUE, slot: '17:00', exact_time: null, ...over }) as unknown as Appointment;
  it('counts only visits still to come, soonest first', () => {
    const list = [a({ day: THU }), a({}), a({ status: 'cancelled' }), a({ kind: 'cod' }), a({ lead_id: 'y' }), a({ day: TODAY, slot: '12:00' }), a({ day: '2027-01-08' })];
    expect(bookingsAhead('x', list, now).map((b) => b.day)).toEqual([TUE, THU]);
    expect(bookingsAhead(null, list, now)).toEqual([]);
    expect(bookingsAhead('x', [a({ day: TODAY, slot: '15:00' })], now)).toHaveLength(1);
  });
});
