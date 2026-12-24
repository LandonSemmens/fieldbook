import { describe, expect, it } from 'vitest';
import { applyChanges, emptyTables, revertChanges, type Tables } from '../src/apply';
import { type Ctx, noExisting } from '../src/booking';
import { knockStats, knockStatsBetween, knockWeek, placeProgress, readKnocks, resolveDoor, searchPlaces, tryAgainList, tryAgainOrder } from '../src/knock';
import { addApartments } from '../src/lookup';
import { addBuildings, bringBack, buildingChoices, buildingCount, removeBuilding, removeDoor, restoreDoor, takeOffList } from '../src/places-edit';
import type { Door, Place } from '../src/schema';

let n = 0;
const ctx = (now = '2027-01-14T21:00:00.000Z'): Ctx => ({ ownerId: 'me', now: new Date(now), newId: () => `id-${++n}` });

const door = (over: Partial<Door> = {}): Door => ({
  id: 'd1', owner_id: 'me', created_at: '2027-01-10T20:00:00.000Z', updated_at: '2027-01-10T20:00:00.000Z', place_id: 'p1', building: null, unit: '412',
  address: '412 Laurel Ln', lat: 30.7, lng: -88.04, name: null, phone: null, status: 'open', try_again: 0, come_back_date: null, last_knock_at: null, notes: null,
  lead_id: null, hidden_at: null, knocks: null, removed_at: null, ...over,
});
const place = (over: Partial<Place> = {}): Place => ({
  id: 'p1', owner_id: 'me', created_at: '2027-01-10T20:00:00.000Z', updated_at: '2027-01-10T20:00:00.000Z', kind: 'complex', name: 'Magnolia Pointe', address: '1200 Cedar Ave',
  lat: 30.7, lng: -88.04, buildings: 'A,B', archived_at: null, ...over,
});
const tables = (over: Partial<Tables> = {}): Tables => ({ ...emptyTables(), ...over });

describe('the knock log', () => {
  const knock = (d: Door, kind: 'not_home' | 'not_interested' | 'dont_knock', now: string) => {
    const r = resolveDoor(d, { kind }, [d], noExisting(), ctx(now));
    return { ...d, ...r.changes.update.doors[0]!.patch } as Door;
  };

  it('keeps every knock, so a later knock never moves an earlier day', () => {
    const monday = knock(door(), 'not_home', '2027-01-11T20:00:00.000Z');
    const wednesday = knock(monday, 'not_interested', '2027-01-13T20:00:00.000Z');
    expect(readKnocks(wednesday).map((k) => k.result)).toEqual(['not_home', 'not_interested']);
    expect(knockStats([wednesday], '2027-01-11')).toEqual({ doors: 1, talked: 0, booked: 0 });
    expect(knockStats([wednesday], '2027-01-13')).toEqual({ doors: 1, talked: 1, booked: 0 });
  });

  it('counts a booking or sitting down as booked, once per door and day', () => {
    const d = door({ name: 'Theo Marsh' });
    const r = resolveDoor(d, { kind: 'sit_down' }, [d], noExisting(), ctx());
    const after = { ...d, ...r.changes.update.doors[0]!.patch } as Door;
    expect(knockStats([after, after], '2027-01-14')).toEqual({ doors: 2, talked: 2, booked: 2 });
    const twice = { ...after, knocks: JSON.stringify([['2027-01-14T18:00:00.000Z', 'not_home'], ['2027-01-14T21:00:00.000Z', 'booked']]) };
    expect(knockStats([twice], '2027-01-14')).toEqual({ doors: 1, talked: 1, booked: 1 });
  });

  it('uses the last knock for a door from before the log', () => {
    const old = door({ status: 'not_home', last_knock_at: '2027-01-12T20:00:00.000Z' });
    expect(readKnocks(old)).toEqual([{ at: '2027-01-12T20:00:00.000Z', result: 'not_home' }]);
    expect(readKnocks(door({ knocks: 'not json', status: 'open' }))).toEqual([]);
  });

  it('adds up the week, Monday to Sunday, and each day', () => {
    const doors = [
      door({ id: 'a', knocks: JSON.stringify([['2027-01-11T20:00:00.000Z', 'not_home']]) }),
      door({ id: 'b', knocks: JSON.stringify([['2027-01-13T20:00:00.000Z', 'booked']]) }),
      door({ id: 'c', knocks: JSON.stringify([['2027-01-18T20:00:00.000Z', 'not_home']]) }),
    ];
    const w = knockWeek(doors, '2027-01-14');
    expect(w.total).toEqual({ doors: 2, talked: 1, booked: 1 });
    expect(w.days.map((d) => d.stats.doors)).toEqual([1, 0, 1, 0, 0, 0, 0]);
    expect(knockStatsBetween(doors, '2027-01-18', '2027-01-24').doors).toBe(1);
  });
});

describe('taking things off the list', () => {
  it('a place goes off the list and comes back, and Undo takes it out', () => {
    const p = place();
    const off = takeOffList(p, ctx());
    const t = applyChanges(tables({ places: [p] }), off);
    expect(t.places[0]!.archived_at).not.toBeNull();
    expect(searchPlaces('magnolia', t.places, [])).toHaveLength(0);
    expect(applyChanges(t, bringBack(t.places[0]!, ctx())).places[0]!.archived_at).toBeNull();
    expect(revertChanges(t, off, tables({ places: [p] })).places[0]!.archived_at).toBeNull();
    expect(takeOffList({ ...p, archived_at: 'x' }, ctx()).update.places).toEqual([]);
  });

  it('doors in a place he took off are not offered to try again, and a removed door is not counted', () => {
    const d = door({ status: 'not_home', try_again: 1, last_knock_at: '2027-01-13T20:00:00.000Z' });
    const input = { doors: [d], appointments: [], callbacks: [], leads: [] };
    expect(tryAgainList(input)).toHaveLength(1);
    expect(tryAgainList({ ...input, places: [place({ archived_at: 'x' })] })).toHaveLength(0);
    expect(tryAgainList({ ...input, doors: [{ ...d, removed_at: 'x' }] })).toHaveLength(0);
    expect(placeProgress([d, { ...d, id: 'x', removed_at: 'x' }])).toEqual({ total: 1, knocked: 1, booked: 0 });
  });

  it("a removed apartment still carries Don't knock for its address", () => {
    const gone = door({ id: 'old', building: 'A', unit: '101', status: 'dont_knock', removed_at: 'x', address: '1200 Cedar Ave, apt A101' });
    const row = addApartments(place(), '101', 'A', [gone], ctx());
    // He types the number again: the old door comes back, still marked, not a second row.
    expect(row.changes.insert.doors).toHaveLength(0);
    expect(row.changes.update.doors[0]).toMatchObject({ id: 'old', patch: { removed_at: null } });
  });

  it('takes one apartment off and puts it back', () => {
    const d = door();
    const off = removeDoor(d, ctx());
    expect(off.update.doors[0]!.patch.removed_at).toBeTruthy();
    expect(restoreDoor({ ...d, removed_at: 'x' }, ctx()).update.doors[0]!.patch.removed_at).toBeNull();
    expect(removeDoor({ ...d, removed_at: 'x' }, ctx()).update.doors).toEqual([]);
  });
});

describe('buildings', () => {
  const doors = ['101', '102'].flatMap((unit) => ['A', 'B'].map((b) => door({ id: `${b}${unit}`, building: b, unit, place_id: 'p1', address: `1200 Cedar Ave, apt ${b}${unit}`, status: b === 'A' && unit === '101' ? 'not_home' : 'open' })));

  it('adds a building with its apartments', () => {
    const r = addBuildings(place(), 'C', '101-102', doors, ctx());
    expect(r.added).toEqual(['C']);
    expect(r.changes.update.places[0]!.patch.buildings).toBe('A,B,C');
    expect(r.changes.insert.doors.map((d) => [d.building, d.unit])).toEqual([['C', '101'], ['C', '102']]);
  });

  it('adds a range, refuses ones he has, and only for a complex', () => {
    expect(addBuildings(place(), 'C-D', '', doors, ctx()).changes.update.places[0]!.patch.buildings).toBe('A,B,C,D');
    expect(() => addBuildings(place(), 'A', '', doors, ctx())).toThrow('already here');
    expect(() => addBuildings(place({ kind: 'street' }), 'C', '', doors, ctx())).toThrow('Only an apartment complex');
  });

  it('removes a building with its apartments, and putting it back restores them with their history', () => {
    const p = place();
    const base = tables({ places: [p], doors });
    const off = removeBuilding(p, 'A', doors, ctx());
    const t = applyChanges(base, off);
    expect(t.places[0]!.buildings).toBe('B');
    expect(buildingCount(p, 'A', t.doors)).toEqual({ total: 0, knocked: 0 });
    expect(buildingCount(p, 'B', t.doors)).toEqual({ total: 2, knocked: 0 });
    const back = addBuildings(t.places[0]!, 'A', '', t.doors, ctx());
    const t2 = applyChanges(t, back.changes);
    expect(t2.places[0]!.buildings).toBe('B,A');
    expect(buildingCount(p, 'A', t2.doors)).toEqual({ total: 2, knocked: 1 });
    expect(() => removeBuilding(p, 'Z', doors, ctx())).toThrow('no building Z');
  });

  it('shows Main for apartments added before any building was named', () => {
    const d = [door({ building: null })];
    expect(buildingChoices(place({ buildings: null }), d)).toEqual([null]);
    expect(buildingChoices(place({ buildings: 'A,B' }), d)).toEqual([null, 'A', 'B']);
    expect(buildingChoices(place({ buildings: 'A,B' }), [])).toEqual(['A', 'B']);
  });
});

describe('the try-again order', () => {
  const near = { lat: 30.7, lng: -88.04 };
  const row = (id: string, over: Partial<Door> = {}) => door({ id, status: 'not_home', try_again: 1, last_knock_at: '2027-01-12T20:00:00.000Z', ...over });

  it('lists come-backs with a day, and no-shows, with the not-home doors', () => {
    const list = tryAgainList({
      doors: [row('nh'), door({ id: 'cb', status: 'come_back', come_back_date: '2027-01-15', last_knock_at: '2027-01-13T20:00:00.000Z' })],
      appointments: [{ id: 'a1', lead_id: 'ana', kind: 'visit', day: '2027-01-10', status: 'no_show', exact_time: '17:30', slot: '17:00' }],
      callbacks: [],
      leads: [{ id: 'ana', name: 'Ana Reed', address: '9 Oak St', lat: 30.9, lng: -88.1, do_not_contact: 0, archived_at: null, last_met_at: null }],
    });
    expect(list.map((t) => [t.id, t.from, t.due])).toEqual([['a1', 'no_show', null], ['nh', 'door', null], ['cb', 'come_back', '2027-01-15']]);
  });

  it('puts a come-back that is due before everything else, then the nearest, then the longest waiting', () => {
    const list = tryAgainList({
      doors: [
        row('far', { lat: 30.8, lng: -88.1 }),
        row('close', { lat: 30.701, lng: -88.041, last_knock_at: '2027-01-13T20:00:00.000Z' }),
        door({ id: 'due', status: 'come_back', come_back_date: '2027-01-14', lat: 30.9, lng: -88.2, last_knock_at: '2027-01-13T20:00:00.000Z' }),
        door({ id: 'later', status: 'come_back', come_back_date: '2027-01-20', lat: 30.701, lng: -88.041, last_knock_at: '2027-01-13T20:00:00.000Z' }),
      ],
      appointments: [],
      callbacks: [],
      leads: [],
    });
    expect(tryAgainOrder(list, '2027-01-14', near).map((r) => [r.id, r.dueState])).toEqual([['due', 'today'], ['close', 'none'], ['far', 'none'], ['later', 'soon']]);
    // With no next stop it is the order of waiting, oldest first.
    expect(tryAgainOrder(list, '2027-01-14', null).map((r) => r.id)).toEqual(['due', 'far', 'close', 'later']);
  });

  it('an overdue day comes before today', () => {
    const list = tryAgainList({
      doors: [door({ id: 'today', status: 'come_back', come_back_date: '2027-01-14' }), door({ id: 'late', status: 'come_back', come_back_date: '2027-01-12' })],
      appointments: [],
      callbacks: [],
      leads: [],
    });
    expect(tryAgainOrder(list, '2027-01-14').map((r) => [r.id, r.dueState])).toEqual([['late', 'overdue'], ['today', 'today']]);
  });
});

describe('small helpers', () => {
  it("knows an address is Don't knock whatever way it is written, even on a removed door", async () => {
    const { isDontKnock, stopTrying, byDoorOrder } = await import('../src/knock');
    const doors = [door({ status: 'dont_knock', removed_at: 'x', address: '1200 Cedar Avenue, Apt. 102' })];
    expect(isDontKnock('1200 cedar ave #102', doors)).toBe(true);
    expect(isDontKnock('1200 cedar ave #103', doors)).toBe(false);
    expect(stopTrying({ id: 'd', status: 'not_home' }, ctx()).update.doors[0]!.patch).toMatchObject({ try_again: 0 });
    expect(stopTrying({ id: 'd', status: 'come_back' }, ctx()).update.doors[0]!.patch).toMatchObject({ status: 'not_home', try_again: 0, come_back_date: null });
    expect([{ building: 'B', unit: '12' }, { building: 'A', unit: '101' }, { building: 'B', unit: '4' }, { building: 'A', unit: '99' }].sort(byDoorOrder).map((d) => d.building + d.unit)).toEqual(['A99', 'A101', 'B4', 'B12']);
  });
});
