/** The iPhone's widgets and live card: what they are given, which card is up, and what a tap opens. */
import { applyChanges } from '@fieldbook/core/apply';
import { headTo } from '@fieldbook/core/day-plan';
import type { Appointment, Callback, Door } from '@fieldbook/core/schema';
import { buildSeed, DEMO_OWNER_ID } from '@fieldbook/core/seed';
import { DEFAULT_SETTINGS, saveGroup } from '@fieldbook/core/settings';
import { describe, expect, it, vi } from 'vitest';
import { type AppData, makeCtx } from '../src/data';
import { dayPlan, existingOf } from '../src/field/keep';
import { cardFor, NO_SIGNS } from '../src/widgets/card';
import { dayOfStop, lastMessage, openBox, parseAction, parseOpen, visitToClose } from '../src/widgets/open';
import { snapshotOf, streetOnly } from '../src/widgets/snapshot';
import { nextDoor } from '../src/widgets/useOpens';

const DAY = '2027-01-14';
const at = (t: string, day = DAY) => new Date(`${day}T${t}:00`);
const seed = buildSeed(DAY) as unknown as AppData;
const [ann, ben] = seed.leads as [AppData['leads'][number], AppData['leads'][number]];
const visit = seed.appointments.find((a) => a.kind === 'visit')!;
const lead = (l: typeof ann, lat: number, name: string) => ({ ...l, name, phone: '251-555-0101', lat, lng: -88.1, address: `${Math.round(lat * 100)} Fern Ln, Mobile, AL`, sponsor_text: `Sponsor of ${name}`, spot_it: `Truck at ${name}`, do_not_call: 0, do_not_contact: 0, archived_at: null, last_met_at: null, checkin_later_until: null });
const stop = (id: string, lead_id: string, t: string | null, more: Partial<Appointment> = {}): Appointment => ({ ...visit, id, lead_id, day: DAY, exact_time: t, slot: t ? `${t.slice(0, 2)}:00` : null, seat: null, status: 'booked', address: null, lat: null, lng: null, length_min: 45, ...more });
const fact = (id: string, lead_id: string, text: string) => ({ ...seed.facts[0]!, id, lead_id, text, undone_at: null });
const callback = (id: string, due_date: string, due_time: string | null, lead_id = ann.id) => ({ ...seed.callbacks[0]!, id, lead_id, due_date, due_time, status: 'open', closed_at: null, appointment_id: null }) as Callback;
const house = (id: string, unit: string, t: string, status: Door['status'] = 'not_home') => ({ ...seed.doors[0]!, id, place_id: 'street', building: null, unit, address: `${unit} Laurel Ln, Mobile, AL`, status, last_knock_at: at(t).toISOString(), lead_id: null, hidden_at: null }) as Door;

function world(over: Partial<AppData> = {}): AppData {
  const d: AppData = { ...seed, ownerId: DEMO_OWNER_ID, leads: [lead(ann, 30.7, 'Ann Test'), lead(ben, 30.8, 'Ben Test')], appointments: [stop('a1', ann.id, '16:00'), stop('b1', ben.id, '17:30')], facts: [fact('f1', ann.id, 'Her garden'), fact('f2', ben.id, 'His boat')], visits: [], sales: [], callbacks: [], doors: [], call_attempts: [], route_days: [], route_stops: [], places: [{ ...seed.places[0]!, id: 'street', kind: 'street', name: 'Laurel Ln', address: null, buildings: null, archived_at: null }], ...over };
  return { ...d, settings: saveGroup(d.settings, 'driving', { ...DEFAULT_SETTINGS.driving, startLat: 30.65, startLng: -88.1 }, makeCtx(d, at('12:00'))).rows };
}
const shot = (d: AppData, now = at('14:00'), hide = false) => snapshotOf(d, now, { private: hide });
const ALL = { on: true, route: true, knocking: true, virtual: true };
const card = (d: AppData, now: Date, choices = ALL, signs = NO_SIGNS) => cardFor(d, now, dayPlan(d, now, DAY), choices, signs);
const driving = (d: AppData, id = 'a1', t = '15:00') => applyChanges(d, headTo(DAY, id, existingOf(d), makeCtx(d, at(t))));

describe('what the widgets are given', () => {
  it('today’s stops in order, with when to leave and what to ask', () => {
    const s = shot(world());
    expect(s.days).toHaveLength(4);
    const [first, second] = s.days[0]!.stops;
    expect(first).toMatchObject({ id: 'a1', name: 'Ann Test', place: '3070 Fern Ln', timed: true, state: 'ahead', ask: ['Her garden'], sponsor: 'Sponsor of Ann Test', lookFor: 'Truck at Ann Test' });
    expect(first!.startsAt).toBe(at('16:00').getTime());
    expect(first!.endsAt).toBe(at('16:45').getTime());
    expect(first!.leaveAt).toBe(first!.startsAt! - first!.driveMin! * 60_000);
    expect(second!.id).toBe('b1');
  });
  it('late, or with only a slot, nothing slides along with the clock', () => {
    const late = (t: string) => shot(world(), at(t)).days[0]!.stops[0]!;
    expect(late('15:58').leaveAt).toBe(late('15:59').leaveAt);
    expect(late('15:58').leaveAt).toBe(late('15:58').startsAt! - late('15:58').driveMin! * 60_000);
    const slot = (t: string) => shot(world({ appointments: [stop('a1', ann.id, null, { slot: '16:00' })] }), at(t)).days[0]!.stops[0]!;
    expect(slot('16:11').startsAt! % 300_000).toBe(0);
    expect(slot('14:00')).toMatchObject({ timed: false });
    // The whole file, with a gap in it: a minute passing changes nothing but the time it was saved.
    const gaps = world({ appointments: [stop('a1', ann.id, '18:00')], doors: [house('d1', '12', '12:30', 'open')] });
    const still = (t: string) => ({ ...shot(gaps, at(t)), savedAt: 0 });
    expect(still('13:02')).toEqual(still('13:03'));
  });
  it('tomorrow is in there too, so the widget can roll over at midnight by itself', () => {
    const s = shot(world({ appointments: [stop('t1', ann.id, '10:00', { day: '2027-01-15' })] }));
    expect(s.days[0]!.stops).toHaveLength(0);
    expect(s.days[1]).toMatchObject({ start: at('00:00', '2027-01-15').getTime(), stops: [{ id: 't1', startsAt: at('10:00', '2027-01-15').getTime() }] });
  });
  it('an unsigned form follows him to the next days', () => {
    const s = shot(world({ appointments: [stop('c1', ann.id, null, { kind: 'cod', day: '2027-01-13' })] }));
    expect(s.forms).toMatchObject({ count: 1, rows: [{ id: 'c1', kind: 'cod', name: 'Ann Test' }] });
    expect(s.days.map((d) => d.stops.map((x) => x.id))).toEqual([['c1'], ['c1'], ['c1'], ['c1']]);
  });
  it('callbacks count what is due that day, and turn overdue the next', () => {
    const s = shot(world({ callbacks: [callback('k1', DAY, '15:00'), callback('k2', '2027-01-15', null, ben.id)] }));
    expect(s.days[0]!.callbacks).toEqual({ count: 1, overdue: 0, rows: [{ name: 'Ann Test', at: at('15:00').getTime(), overdue: false }] });
    expect(s.days[1]!.callbacks).toMatchObject({ count: 2, overdue: 1 });
  });
  it('nobody marked Do not call is in the callbacks', () => {
    const d = world({ callbacks: [callback('k1', DAY, null)] });
    expect(shot({ ...d, leads: d.leads.map((l) => ({ ...l, do_not_call: 1 })) }).days[0]!.callbacks.count).toBe(0);
  });
  it('done stops keep no notes about the person', () => {
    const d = world({ appointments: [stop('a1', ann.id, '13:00', { status: 'done' })] });
    expect(shot(d).days[0]!.stops[0]).toMatchObject({ state: 'done', ask: [], sponsor: '', lookFor: '', leaveAt: null });
  });
  it('stays small on the busiest day', () => {
    const d = world({ appointments: Array.from({ length: 40 }, (_, i) => stop(`x${i}`, i % 2 ? ann.id : ben.id, `${String(8 + (i % 12)).padStart(2, '0')}:00`)) });
    expect(JSON.stringify(shot(d)).length).toBeLessThan(40_000);
  });
});

describe('with a PIN on, or Hide names on', () => {
  it('no client detail is anywhere in the file', () => {
    const d = world({
      appointments: [stop('a1', ann.id, '16:00'), stop('v1', ben.id, '18:00', { kind: 'virtual' }), stop('c1', ann.id, null, { kind: 'cod', day: '2027-01-13' })],
      callbacks: [callback('k1', DAY, '15:00')],
      doors: [house('d1', '12', '13:30')],
    });
    const checkin = { ...d, leads: d.leads.map((l) => ({ ...l, last_met_at: '2026-01-14T15:00:00.000Z' })) };
    const text = JSON.stringify(shot(checkin, at('14:00'), true));
    for (const secret of ['Ann', 'Ben', 'Test', 'Fern', '3070', 'garden', 'boat', 'Sponsor', 'Truck', 'Laurel', '555']) expect(text).not.toContain(secret);
    // The same day with names on does have them, so the check above means something.
    expect(JSON.stringify(shot(checkin))).toContain('Ann Test');
    expect(shot(checkin, at('14:00'), true)).toMatchObject({ private: true, days: [{ checkins: { count: 2 }, callbacks: { count: 1 } }, {}, {}, {}] });
  });
});

describe('which live card is up', () => {
  it('none until he starts the route', () => {
    expect(card(world(), at('14:00'))).toBeNull();
  });
  it('my route: the next stop, when to leave, and the street without the number', () => {
    const c = card(driving(world()), at('15:00'))!;
    expect(c).toMatchObject({ kind: 'route', stopId: 'a1', name: 'Ann Test', street: 'Fern Ln', startsAt: at('16:00').getTime(), stopsAfter: 1 });
    expect(c.kind === 'route' && c.leaveAt).toBe(c.staleAt);
  });
  it('gone once every stop is marked', () => {
    const d = driving(world());
    expect(card({ ...d, appointments: d.appointments.map((a) => ({ ...a, status: 'done' as const })) }, at('19:00'))).toBeNull();
  });
  it('knocking takes over with the first door, and gives way when he drives off', () => {
    const d = { ...driving(world()), doors: [house('d1', '12', '15:05'), house('d2', '14', '15:09', 'booked')] };
    expect(card(d, at('15:10'))).toMatchObject({ kind: 'knock', street: 'Laurel Ln', doors: 2, booked: 1, stopId: 'a1' });
    expect(card(d, at('15:12'), ALL, { knockFrom: null, droveAt: at('15:11').getTime() })).toMatchObject({ kind: 'route' });
    expect(card(d, at('15:55'))).toMatchObject({ kind: 'route' });
  });
  it('Start knocking brings the card up before the first door, with everything at 0', () => {
    expect(card(world(), at('14:00'), ALL, { knockFrom: at('13:59').getTime(), droveAt: null })).toMatchObject({ kind: 'knock', doors: 0, street: '' });
  });
  it('keeps the same card through one stretch of doors, so one he swiped away stays away', () => {
    const d = world({ doors: [house('d1', '12', '13:05'), house('d2', '14', '13:30')] });
    const later = { ...d, doors: [...d.doors, house('d3', '16', '13:50')] };
    expect(card(d, at('13:31'))!.session).toBe(card(later, at('13:51'))!.session);
  });
  it('a virtual counts down in its last hour, and stays up while they talk', () => {
    const d = world({ appointments: [stop('v1', ben.id, '18:00', { kind: 'virtual' })] });
    expect(card(d, at('16:59'))).toBeNull();
    expect(card(d, at('17:05'))).toMatchObject({ kind: 'virtual', name: 'Ben Test', ask: 'His boat', staleAt: at('18:00').getTime() });
    expect(card(d, at('18:20'))).toMatchObject({ kind: 'virtual', staleAt: at('18:45').getTime() });
    expect(card(d, at('18:46'))).toBeNull();
  });
  it('each kind has its own switch, and one switch turns them all off', () => {
    const d = { ...driving(world()), doors: [house('d1', '12', '15:05')] };
    expect(card(d, at('15:10'), { ...ALL, knocking: false })).toMatchObject({ kind: 'route' });
    expect(card(d, at('15:10'), { ...ALL, knocking: false, route: false })).toBeNull();
    expect(card(d, at('15:10'), { ...ALL, on: false })).toBeNull();
  });
});

describe('what a tap opens', () => {
  it('knows its own links and nothing else', () => {
    expect(parseOpen('fieldbook://field')).toEqual({ to: 'tab', tab: 'field' });
    expect(parseOpen('fieldbook://stop/a1-b2')).toEqual({ to: 'stop', id: 'a1-b2' });
    expect(parseOpen('fieldbook://calls/virtual')).toEqual({ to: 'calls', show: 'virtual' });
    expect(parseOpen('fieldbook://directions')).toEqual({ to: 'directions', id: null });
    for (const bad of ['https://example.com/field', 'fieldbook://', 'fieldbook://nope', 'fieldbook://stop/../../x', 'fieldbook://field?x=1', 'javascript:alert(1)']) expect(parseOpen(bad)).toBeNull();
  });
  it('a link can’t do anything: only Fieldbook’s own buttons can', () => {
    for (const does of ['start-route', 'startroute', 'copy-last', 'copylast', 'knock/start']) expect(parseOpen(`fieldbook://${does}`)?.to ?? 'none').not.toMatch(/start|copy/);
    expect(['knock', 'new-call', 'start-route', 'copy-last'].map((a) => parseAction(a)?.to)).toEqual(['start-knocking', 'calls', 'start-route', 'copy-last']);
    expect(parseAction('other')).toBeNull();
  });
  it('waits for the app, and is handed over once', () => {
    const box = openBox();
    box.put({ to: 'year' });
    const heard = vi.fn();
    box.subscribe(heard);
    expect(box.take()).toEqual({ to: 'year' });
    expect(box.take()).toBeNull();
    box.put({ to: 'door' });
    expect(heard).toHaveBeenCalledOnce();
  });
  it('Closed is about the visit he is in, else the last one he never marked', () => {
    const d = world();
    expect(visitToClose(dayPlan(d, at('16:20'), DAY))).toBe('a1');
    expect(visitToClose(dayPlan(d, at('21:00'), DAY))).toBe('b1');
    expect(visitToClose(dayPlan(d, at('10:00'), DAY))).toBeNull();
  });
  it('a carried-over form opens on today', () => {
    const d = world({ appointments: [stop('c1', ann.id, null, { kind: 'cod', day: '2027-01-13' }), stop('t1', ann.id, '10:00', { day: '2027-01-15' })] });
    expect(dayOfStop(d, 'c1', at('14:00'))).toBe(DAY);
    expect(dayOfStop(d, 't1', at('14:00'))).toBe('2027-01-15');
  });
  it('the next door is two houses up, on the street he is on today', () => {
    expect(nextDoor(world({ doors: [house('d1', '12', '13:05'), house('d2', '14', '13:30')] }), at('14:00'))).toMatchObject({ kind: 'house', unit: '16', placeId: 'street' });
    expect(nextDoor(world(), at('14:00'))).toBeNull();
  });
  it('the last message is the newest of what he copied and what he wrote since', () => {
    const sales = [{ ...seed.sales[0]!, message: '1 adp\n13.15 bb', updated_at: '2027-01-14T20:00:00.000Z' }];
    expect(lastMessage({ sales }, null)).toBe('1 adp\n13.15 bb');
    expect(lastMessage({ sales }, { text: '4-5 ns', at: at('23:00').getTime() })).toBe('4-5 ns');
    expect(lastMessage({ sales: [] }, null)).toBeNull();
  });
  it('a street loses its house number', () => {
    expect(streetOnly('908 Magnolia Ct')).toBe('Magnolia Ct');
    expect(streetOnly('12B Oak St')).toBe('Oak St');
    expect(streetOnly('Magnolia Pointe')).toBe('Magnolia Pointe');
  });
});
