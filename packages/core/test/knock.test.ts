import { describe, expect, it } from 'vitest';
import { type Ctx, type Existing, noExisting, RuleError } from '../src/booking';
import { type DoorAction, doorKey, knockStats, type KnockedDoor, newDoor, nextOpenDoor, resolveDoor, searchPlaces, tryAgainList, tryAgainNear } from '../src/knock';
import type { Door, Place } from '../src/schema';

let n = 0;
const ctx = (now = '2027-01-14T21:00:00.000Z'): Ctx => ({ ownerId: 'me', now: new Date(now), newId: () => `id-${++n}` });
const DAY = '2027-01-15';

const door = (over: Partial<Door> = {}): Door => ({
  id: 'd1',
  owner_id: 'me',
  created_at: '2027-01-14T20:00:00.000Z',
  updated_at: '2027-01-14T20:00:00.000Z',
  place_id: 'p1',
  building: null,
  unit: '412',
  address: '412 Laurel Ln',
  lat: 30.7,
  lng: -88.04,
  name: 'Theo Marsh',
  phone: '251-555-0139',
  status: 'open',
  try_again: 0,
  come_back_date: null,
  last_knock_at: null,
  notes: null,
  lead_id: null,
  hidden_at: null,
  knocks: null,
  removed_at: null,
  ...over,
});
const run = (d: KnockedDoor, action: DoorAction, others: Door[] = [], existing: Existing = noExisting()) =>
  resolveDoor(d, action, others, existing, ctx());

describe('a door becomes a lead only on a booking, a callback request or sitting down', () => {
  it.each<DoorAction>([{ kind: 'not_home' }, { kind: 'not_interested' }, { kind: 'dont_knock' }, { kind: 'come_back' }])(
    'a named door marked $kind is still just a door',
    (action) => {
      const r = run(door(), action);
      expect(r.changes.insert.leads).toHaveLength(0);
      expect(r.leadId).toBeNull();
      expect(r.changes.update.doors[0]).toMatchObject({ id: 'd1', patch: { status: action.kind } });
      expect(r.changes.update.doors[0]!.patch.lead_id).toBeUndefined();
    },
  );

  it('booking another day makes the lead, takes the seat and links the door', () => {
    const r = run(door(), { kind: 'book', day: DAY, slot: '18:00', seat: 1 });
    expect(r.changes.insert.leads[0]).toMatchObject({ name: 'Theo Marsh', source: 'door', lead_type: 'door', address: '412 Laurel Ln', geo_source: 'pin' });
    expect(r.changes.insert.appointments[0]).toMatchObject({ lead_id: r.leadId, kind: 'visit', slot: '18:00', seat: 1 });
    expect(r.changes.update.doors[0]!.patch).toMatchObject({ status: 'booked', lead_id: r.leadId });
  });

  it('asking him back on a day makes a lead with a callback; without a name it stays on the door', () => {
    const r = run(door(), { kind: 'come_back', date: '2027-01-16' });
    expect(r.changes.insert.callbacks[0]).toMatchObject({ lead_id: r.leadId, due_date: '2027-01-16' });
    const noName = run(door({ name: null }), { kind: 'come_back', date: '2027-01-16' });
    expect(noName.changes.insert.leads).toHaveLength(0);
    expect(noName.changes.update.doors[0]!.patch).toMatchObject({ status: 'come_back', come_back_date: '2027-01-16' });
  });

  it('sitting down makes the lead and puts them on today without a seat', () => {
    const r = run(door(), { kind: 'sit_down' });
    expect(r.changes.insert.leads).toHaveLength(1);
    expect(r.changes.insert.appointments[0]).toMatchObject({ id: r.appointmentId, day: '2027-01-14', slot: null, seat: null, exact_time: '15:00' });
  });

  it('needs a name first, and reuses the lead a door already has', () => {
    expect(() => run(door({ name: ' ' }), { kind: 'sit_down' })).toThrow('Add a name before sitting down');
    expect(() => run(door({ name: null }), { kind: 'book', day: DAY, slot: '18:00', seat: 1 })).toThrow('Add a name');
    const r = run(door({ lead_id: 'lead-1', name: null }), { kind: 'sit_down' });
    expect(r.leadId).toBe('lead-1');
    expect(r.changes.insert.leads).toHaveLength(0);
  });
});

describe("Don't knock sticks to the address", () => {
  const marked = door({ id: 'old', status: 'dont_knock', address: '1200 Cedar Avenue, Apt. B-102' });

  it('matches the same door written another way', () => {
    expect(doorKey('1200 Cedar Avenue, Apt. 102')).toBe(doorKey('1200 cedar ave #102'));
    expect(doorKey('1200 Cedar Ave, apt 102')).not.toBe(doorKey('1200 Cedar Ave, apt 103'));
  });

  it('a new row for that address comes in already marked, and refuses every result', () => {
    const place = { id: 'p2', kind: 'street' as const, name: 'Laurel Lane', address: null };
    const old = door({ id: 'old', status: 'dont_knock' });
    const row = newDoor(place, { unit: '412' }, [old], ctx());
    expect(row.status).toBe('dont_knock');
    expect(newDoor(place, { unit: '414' }, [old], ctx()).status).toBe('open');
    for (const kind of ['not_home', 'not_interested', 'come_back', 'sit_down'] as const)
      expect(() => run(door({ id: 'again' }), { kind }, [old])).toThrow(RuleError);
  });

  it('marking one row marks the others at that address, and Clear lifts them all', () => {
    const twin = door({ id: 'twin', status: 'not_home', try_again: 1 });
    const r = run(door(), { kind: 'dont_knock' }, [twin]);
    expect(r.changes.update.doors.map((d) => [d.id, d.patch.status, d.patch.try_again])).toEqual([
      ['d1', 'dont_knock', 0],
      ['twin', 'dont_knock', 0],
    ]);
    const c = run(door({ status: 'dont_knock' }), { kind: 'clear' }, [{ ...twin, status: 'dont_knock' }, marked]);
    expect(c.changes.update.doors.map((d) => [d.id, d.patch.status])).toEqual([
      ['d1', 'open'],
      ['twin', 'open'],
    ]);
  });

  it('never comes back as a door to try, even from another row', () => {
    const list = tryAgainList({
      doors: [door({ status: 'not_home', try_again: 1 }), door({ id: 'old', status: 'dont_knock' })],
      appointments: [],
      callbacks: [],
      leads: [],
    });
    expect(list).toEqual([]);
  });
});

describe('try again: not home and no-shows in one list', () => {
  const lead = (id: string, over = {}) => ({
    id, name: id, address: `${id} Oak St`, lat: 30.71, lng: -88.05, do_not_contact: 0, archived_at: null, last_met_at: null, ...over,
  });
  const appt = (id: string, lead_id: string, status: 'no_show' | 'booked' | 'done', day = '2027-01-12', kind: 'visit' | 'virtual' = 'visit') => ({
    id, lead_id, status, day, kind, exact_time: '17:30', slot: '17:00',
  });
  const base = { doors: [], callbacks: [], leads: [], appointments: [] };

  it('not home puts a door on it; any other result takes it off', () => {
    expect(run(door(), { kind: 'not_home' }).changes.update.doors[0]!.patch.try_again).toBe(1);
    expect(run(door({ try_again: 1, status: 'not_home' }), { kind: 'not_interested' }).changes.update.doors[0]!.patch.try_again).toBe(0);
  });

  it('puts the longest waiting first', () => {
    const list = tryAgainList({
      ...base,
      doors: [door({ status: 'not_home', try_again: 1, last_knock_at: '2027-01-13T20:00:00.000Z' })],
      appointments: [appt('a1', 'ana', 'no_show')],
      leads: [lead('ana')],
    });
    expect(list.map((t) => [t.from, t.how, t.since])).toEqual([
      ['no_show', 'knock', '2027-01-12T17:30'],
      ['door', 'knock', '2027-01-13T14:00'],
    ]);
  });

  it('leaves out Do not contact, anyone booked again, called back or met since', () => {
    const list = tryAgainList({
      ...base,
      leads: [lead('dnc', { do_not_contact: 1 }), lead('rebooked'), lead('calling'), lead('met', { last_met_at: '2027-01-13T20:00:00.000Z' })],
      callbacks: [{ id: 'c', lead_id: 'calling', status: 'open' }],
      appointments: [
        appt('1', 'dnc', 'no_show'),
        appt('2', 'rebooked', 'no_show'),
        appt('3', 'rebooked', 'booked', '2027-01-20'),
        appt('4', 'calling', 'no_show'),
        appt('5', 'met', 'no_show'),
      ],
    });
    expect(list).toEqual([]);
  });

  it('lists a person once, and a virtual no-show as someone to call', () => {
    const list = tryAgainList({
      ...base,
      leads: [lead('twice'), lead('phone')],
      appointments: [appt('1', 'twice', 'no_show', '2027-01-05'), appt('2', 'twice', 'no_show'), appt('3', 'phone', 'no_show', '2027-01-13', 'virtual')],
    });
    expect(list.map((t) => [t.id, t.how])).toEqual([['2', 'knock'], ['3', 'call']]);
    expect(tryAgainNear(list, { lat: 30.71, lng: -88.05 }).map((t) => t.id)).toEqual(['2']);
    expect(tryAgainNear(list, { lat: 31.5, lng: -88.05 })).toEqual([]);
  });
});

describe('knocking helpers', () => {
  it('moves to the next open door and wraps once', () => {
    const list = [door({ id: 'a' }), door({ id: 'b', status: 'not_home' }), door({ id: 'c' })];
    expect(nextOpenDoor(list, 'a')?.id).toBe('c');
    expect(nextOpenDoor(list, 'c')?.id).toBe('a');
    expect(nextOpenDoor([door({ id: 'a' })], 'a')).toBeNull();
  });

  it('counts the day', () => {
    const at = '2027-01-14T21:00:00.000Z';
    expect(
      knockStats(
        [
          door({ status: 'not_home', last_knock_at: at }),
          door({ status: 'come_back', last_knock_at: at }),
          door({ status: 'booked', last_knock_at: at }),
          door({ status: 'booked', last_knock_at: '2027-01-13T21:00:00.000Z' }),
          door(),
        ],
        '2027-01-14',
      ),
    ).toEqual({ doors: 3, talked: 2, booked: 1 });
  });
});

describe('searchPlaces', () => {
  const place = (over: Partial<Place>): Place => ({ ...door(), kind: 'street', name: 'Laurel Ln', address: null, buildings: null, archived_at: null, ...over }) as Place;
  const places = [place({ id: 'p1' }), place({ id: 'p2', kind: 'complex', name: 'Magnolia Pointe', address: '1200 Cedar Ave' })];
  const doors = [
    door(),
    door({ id: 'd2', place_id: 'p2', building: 'B', unit: '203', address: '1200 Cedar Ave, apt B203', name: 'Marcus Bell', phone: null, status: 'come_back' }),
    door({ id: 'd3', place_id: 'p2', building: 'B', unit: '204', address: '1200 Cedar Ave, apt B204', name: null, phone: null }),
  ];
  const find = (text: string) => searchPlaces(text, places, doors).map((h) => h.title);

  it('finds a complex by name or address, without listing its doors', () => {
    expect(find('magnolia')).toEqual(['Magnolia Pointe']);
    expect(find('1200 cedar')).toEqual(['Magnolia Pointe']);
  });
  it('finds a door by number, person or phone', () => {
    expect(find('b204')).toEqual(['Magnolia Pointe, apt B204']);
    expect(find('marcus')).toEqual(['Magnolia Pointe, apt B203']);
    expect(find('555-0139')).toEqual(['412 Laurel Ln']);
  });
  it('offers a house nobody has knocked on a street he has, once', () => {
    expect(searchPlaces('416 laurel', places, doors)).toMatchObject([{ kind: 'house', unit: '416', placeId: 'p1', doorId: null }]);
    expect(find('412 laurel')).toEqual(['412 Laurel Ln']);
  });
  it('leaves out archived places and finds nothing for nothing', () => {
    expect(searchPlaces('laurel', [place({ id: 'p1', archived_at: '2027-01-01T00:00:00.000Z' })], doors)).toEqual([]);
    expect(find('   ')).toEqual([]);
    expect(find('zebra')).toEqual([]);
  });
});
