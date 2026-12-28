import { describe, expect, it } from 'vitest';
import { applyChanges, emptyTables, filledRow, revertChanges, type Tables } from '../src/apply';
import { type Ctx, recordVisit } from '../src/booking';
import { headTo, holdStop, keepRoads, onDay, planDay, unmarkedBefore, wayAhead, withStop } from '../src/day-plan';
import { addForm } from '../src/forms';
import { type LatLng, type RouteInput, planRoute } from '../src/route';
import type { Appointment, Lead } from '../src/schema';

const DAY = '2027-01-14'; // a Thursday
const at = (time: string, day = DAY) => new Date(`${day}T${time}:00`);
let n = 0;
const ctx = (now: Date): Ctx => ({ ownerId: 'me', now, newId: () => `new-${++n}` });
const START: LatLng = { lat: 30.7, lng: -88.05 };
/** About 8 minutes of driving per 0.05 of longitude. */
const spot = (i: number): LatLng => ({ lat: 30.7, lng: -88.05 - i * 0.05 });

const lead = (id: string, p: LatLng | null, extra: Partial<Lead> = {}) =>
  filledRow('leads', { id, owner_id: 'me', created_at: '', updated_at: '', name: `Person ${id}`, address: `${id.length}0 Test Ln`, lat: p?.lat ?? null, lng: p?.lng ?? null, ...extra }) as unknown as Lead;
const appt = (id: string, extra: Partial<Appointment> = {}) =>
  filledRow('appointments', { id: `a-${id}`, owner_id: 'me', created_at: '', updated_at: '', lead_id: id, day: DAY, kind: 'visit', length_min: 45, address: null, status: 'booked', ...extra }) as unknown as Appointment;
const day = (leads: Lead[], appointments: Appointment[]): Tables => ({ ...emptyTables(), leads, appointments });
const ids = (p: { stops: { id: string }[] }) => p.stops.map((s) => s.id);
const existing = (t: Tables) => ({ appointments: t.appointments, callbacks: t.callbacks, routeDays: t.route_days, routeStops: t.route_stops });

describe('the order of the day', () => {
  it('puts people booked in the same slot in the order that drives least, and keeps the slots in order', () => {
    const t = day(
      [lead('far', spot(4)), lead('near', spot(1)), lead('late', spot(5))],
      [appt('far', { slot: '15:00', seat: 1 }), appt('near', { slot: '15:00', seat: 2 }), appt('late', { slot: '18:00', seat: 1 })],
    );
    const p = planDay(t, at('14:00'), DAY, { start: START });
    expect(ids(p)).toEqual(['a-near', 'a-far', 'a-late']);
    expect(p.stops[0]!.window).toEqual({ start: '15:00', end: '16:00' });
    expect(p.stops[0]!.time).toBeNull();
  });

  it('never moves a booked time: a visit he cannot make is marked late, in its own place', () => {
    const t = day([lead('a', spot(0)), lead('b', spot(12))], [appt('a', { exact_time: '15:00' }), appt('b', { exact_time: '15:50' })]);
    const p = planDay(t, at('14:00'), DAY, { start: START });
    expect(ids(p)).toEqual(['a-a', 'a-b']);
    expect(p.stops[1]!.time).toBe('15:50');
    expect(p.stops[1]!.lateMin).toBeGreaterThan(10);
  });

  it('plans again when a visit runs long, and says how far over it is', () => {
    const t = day([lead('a', spot(0)), lead('b', spot(4))], [appt('a', { exact_time: '15:00' }), appt('b', { exact_time: '16:30' })]);
    const onTime = planDay(t, at('15:20'), DAY, { start: START });
    expect(onTime.current?.id).toBe('a-a');
    expect(onTime.stops[1]!.lateMin).toBe(0);
    const over = planDay(t, at('16:20'), DAY, { start: START });
    expect(over.overMin).toBe(35);
    expect(over.stops[1]!.lateMin).toBeGreaterThan(0);
    expect(over.leaveBy!.inMin).toBe(0);
    expect(t.appointments[1]!.exact_time).toBe('16:30');
  });

  it('works out when to leave from the last place he was', () => {
    const t = day([lead('a', spot(3)), lead('b', spot(4))], [appt('a', { exact_time: '13:00' }), appt('b', { exact_time: '16:00' })]);
    const done = applyChanges(t, recordVisit({ lead: t.leads[0]!, appointment: t.appointments[0]!, outcome: 'thinking' }, existing(t), ctx(at('13:40'))));
    const p = planDay(done, at('14:00'), DAY, { start: START });
    expect(p.done).toBe(1);
    expect(p.next?.id).toBe('a-b');
    const fromStart = planDay(t, at('12:00'), DAY, { start: START }).stops[0]!.legMin!;
    expect(p.next!.legMin!).toBeLessThan(fromStart);
    expect(p.leaveBy!.time > '15:45' && p.leaveBy!.time < '16:00').toBe(true);
  });

  it('a visit he forgot to mark stops holding up the day', () => {
    const t = day([lead('a', spot(0)), lead('b', spot(1))], [appt('a', { exact_time: '10:00' }), appt('b', { exact_time: '18:00' })]);
    const p = planDay(t, at('14:00'), DAY, { start: START });
    expect(p.stops[0]!.state).toBe('unmarked');
    expect(p.current).toBeNull();
    expect(p.left).toBe(2);
  });

  it('holds a stop in place, lets it go, and Undo puts both back', () => {
    const t = day(
      [lead('x', spot(1)), lead('y', spot(2)), lead('z', spot(3))],
      ['x', 'y', 'z'].map((id) => appt(id, { slot: '12:00', seat: 1 })),
    );
    expect(ids(planDay(t, at('11:00'), DAY, { start: START }))).toEqual(['a-x', 'a-y', 'a-z']);
    const hold = holdStop(t.appointments[2]!, DAY, 1, existing(t), ctx(at('11:00')));
    const held = applyChanges(t, hold);
    const p = planDay(held, at('11:00'), DAY, { start: START });
    expect(ids(p)[0]).toBe('a-z');
    expect(p.stops[0]!.held).toBe(true);
    const again = applyChanges(held, holdStop(t.appointments[2]!, DAY, null, existing(held), ctx(at('11:01'))));
    expect(ids(planDay(again, at('11:00'), DAY, { start: START }))).toEqual(['a-x', 'a-y', 'a-z']);
    expect(revertChanges(held, hold, t).route_stops).toEqual([]);
  });

  it('keeps the stop he set off for in front, even when another one gets closer', () => {
    const t = day([lead('x', spot(1)), lead('y', spot(2))], [appt('x', { slot: '12:00', seat: 1 }), appt('y', { slot: '12:00', seat: 2 })]);
    const going = applyChanges(t, headTo(DAY, 'a-y', existing(t), ctx(at('11:30'))));
    const p = planDay(going, at('11:31'), DAY, { start: START });
    expect(p.started).toBe(true);
    expect(p.next?.id).toBe('a-y');
  });

  it('plans 25 stops quickly, all of them, none late when they fit', () => {
    const stops: RouteInput[] = Array.from({ length: 25 }, (_, i) => ({
      id: `s${i}`,
      at: { lat: 30.6 + ((i * 37) % 25) / 100, lng: -88.2 + ((i * 53) % 25) / 100 },
      fixedTime: i % 5 === 0 ? (`${String(9 + i / 5 * 2).padStart(2, '0')}:00` as const) : null,
      lengthMin: 10,
    }));
    const began = performance.now();
    const r = planRoute({ start: START, startTime: '08:30', stops });
    expect(performance.now() - began).toBeLessThan(process.env['CI'] ? 8000 : 1500);
    expect(new Set(r.stops.map((s) => s.id)).size).toBe(25);
    expect(r.lateCount).toBe(0);
    expect(r.stops.filter((s) => Number(s.id.slice(1)) % 5 === 0).map((s) => s.id)).toEqual(['s0', 's5', 's10', 's15', 's20']);
  });

  it('an empty day is empty, and a stop off the map is said to be', () => {
    expect(planDay(emptyTables(), at('09:00'), DAY)).toMatchObject({ stops: [], left: 0, done: 0, driveMin: 0, leaveBy: null });
    const p = planDay(day([lead('a', null)], [appt('a', { exact_time: '15:00' })]), at('09:00'), DAY, { start: START });
    expect(p.unplaced.map((s) => s.id)).toEqual(['a-a']);
    expect(p.leaveBy).toBeNull();
    expect(p.next?.id).toBe('a-a');
  });

  it('a visit somewhere else is not put at the person’s house', () => {
    const t = day([lead('a', spot(1))], [appt('a', { exact_time: '15:00', address: 'Eastside Diner' })]);
    expect(planDay(t, at('09:00'), DAY).stops[0]!.at).toBeNull();
    const own = day([lead('a', spot(1))], [appt('a', { exact_time: '15:00', address: 'Eastside Diner', lat: 30.5, lng: -88 })]);
    expect(planDay(own, at('09:00'), DAY).stops[0]!.at).toEqual({ lat: 30.5, lng: -88 });
  });
});

describe('real driving times', () => {
  const t = day([lead('a', spot(1)), lead('b', spot(2))], [appt('a', { exact_time: '13:00' }), appt('b', { exact_time: '16:00' })]);
  const points = [START, spot(1), spot(2)];
  const roads = { points, min: [[0, 21, 40], [22, 0, 33], [41, 34, 0]], km: [[0, 12, 20], [12, 0, 15], [20, 15, 0]] };
  it('are used where they are known, and kept with the day', () => {
    const kept = applyChanges(t, keepRoads(DAY, roads, existing(t), ctx(at('08:00'))));
    const p = planDay(kept, at('08:00'), DAY, { start: START, extraMinutes: 2 });
    expect(p.rough).toBe(false);
    expect(p.stops.map((s) => s.legMin)).toEqual([23, 35]);
    expect(planDay(t, at('08:00'), DAY, { start: START }).rough).toBe(true);
  });
  it('a stop added later is a guess until the times are asked for again', () => {
    const kept = applyChanges(t, keepRoads(DAY, roads, existing(t), ctx(at('08:00'))));
    const more = { ...kept, leads: [...kept.leads, lead('c', spot(5))], appointments: [...kept.appointments, appt('c', { exact_time: '18:00' })] };
    expect(planDay(more, at('08:00'), DAY, { start: START }).rough).toBe(true);
  });
});

describe('forms to sign', () => {
  const sold = [{ lead_id: 'a', kind: 'new' as const }];
  const withForm = (kind: 'cod' | 'opai') => {
    const t = day([lead('a', spot(1))], []);
    return applyChanges(t, addForm(kind, { lead: t.leads[0]!, day: '2027-01-12' }, sold, existing(t), ctx(at('10:00', '2027-01-12'))));
  };
  it.each(['cod', 'opai'] as const)('an unsigned %s form comes along to today, and only today', (kind) => {
    const t = withForm(kind);
    const p = planDay(t, at('10:00'), DAY, { start: START });
    expect(p.stops[0]).toMatchObject({ from: '2027-01-12', state: 'ahead' });
    expect(onDay(t.appointments, '2027-01-15', DAY)).toEqual([]);
  });
  it.each([['cod', 'cod_signed'], ['opai', 'opai_signed']] as const)('%s: not home today leaves it for tomorrow, and signing clears it', (kind, signed) => {
    const t = withForm(kind);
    const form = t.appointments[0]!;
    const tried = applyChanges(t, recordVisit({ lead: t.leads[0]!, appointment: form, outcome: 'no_show' }, existing(t), ctx(at('11:00'))));
    expect(tried.appointments[0]!.status).toBe('booked');
    expect(planDay(tried, at('11:05'), DAY).stops[0]!.state).toBe('tried');
    expect(planDay(tried, at('09:00', '2027-01-15'), '2027-01-15').stops[0]!.state).toBe('ahead');
    // Signed during another visit, with no form tapped: it still comes off.
    const done = applyChanges(tried, recordVisit({ lead: t.leads[0]!, outcome: signed, sale: { bb: 50 } }, existing(tried), ctx(at('10:00', '2027-01-15'))));
    expect(done.appointments[0]!.status).toBe('done');
  });
});

it('bookings from earlier days with no outcome are found, forms left out', () => {
  const rows = [appt('a', { day: '2027-01-11' }), appt('b', { day: '2027-01-11', kind: 'cod' }), appt('c', { day: '2026-11-01' }), appt('d')];
  expect(unmarkedBefore(rows, DAY).map((a) => a.id)).toEqual(['a-a']);
});

it('the line on the map starts where he is and follows the stops ahead', () => {
  const t = day([lead('a', spot(1)), lead('b', spot(2))], [appt('a', { exact_time: '13:00' }), appt('b', { exact_time: '16:00' })]);
  expect(wayAhead(planDay(t, at('09:00'), DAY, { start: START }))).toEqual([START, spot(1), spot(2)]);
  expect(wayAhead(planDay(t, at('13:10'), DAY, { start: START }))).toEqual([spot(1), spot(2)]);
});

describe('who he is with', () => {
  const two = (b: string) => day([lead('a', spot(1)), lead('b', spot(2))], [appt('a', { exact_time: '16:00' }), appt('b', { exact_time: b })]);

  it('stays on the visit he is in when the next one’s time comes', () => {
    const t = two('16:30');
    const p = planDay(t, at('16:31'), DAY, { start: START });
    expect([p.current?.id, p.here?.id]).toEqual(['a-a', 'a-a']);
    expect(p.stops.map((s) => s.state)).toEqual(['now', 'ahead']);
    expect(p.couldBe.map((s) => s.id)).toEqual(['a-a', 'a-b']);
  });
  it('asks when two are at the same time, skips neither, and does what he says', () => {
    const t = two('16:00');
    const before = planDay(t, at('15:30'), DAY, { start: START });
    expect(before.couldBe).toHaveLength(2);
    const p = planDay(t, at('16:01'), DAY, { start: START });
    expect(p.stops.map((s) => s.state)).not.toContain('unmarked');
    const said = applyChanges(t, withStop(DAY, 'a-b', existing(t), ctx(at('16:01'))));
    const q = planDay(said, at('16:05'), DAY, { start: START });
    expect(q.current?.id).toBe('a-b');
    expect(q.stops.find((s) => s.id === 'a-a')!.state).toBe('ahead');
    // Picking someone does not start the route.
    expect(q.started).toBeFalsy();
  });
  it('goes to the other one once the first is marked', () => {
    const t = applyChanges(two('16:00'), withStop(DAY, 'a-b', existing(two('16:00')), ctx(at('16:01'))));
    const done = applyChanges(t, recordVisit({ lead: t.leads[1]!, appointment: t.appointments[1]!, outcome: 'closed' }, existing(t), ctx(at('16:40'))));
    const p = planDay(done, at('16:41'), DAY, { start: START });
    expect([p.here?.id, p.couldBe]).toEqual(['a-a', []]);
  });
  it('driving on leaves the last one waiting for an outcome', () => {
    const t = two('17:30');
    const left = applyChanges(t, headTo(DAY, 'a-b', existing(t), ctx(at('16:50'))));
    const p = planDay(left, at('16:51'), DAY, { start: START });
    expect([p.here?.id, p.stops.find((s) => s.id === 'a-a')!.state]).toEqual(['a-b', 'unmarked']);
  });
  it('has nobody there on another day', () => {
    const t = two('16:30');
    expect(planDay(t, at('16:31', '2027-01-13'), DAY, { start: START }).here).toBeNull();
  });
});
