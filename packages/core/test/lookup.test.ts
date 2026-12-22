import { describe, expect, it } from 'vitest';
import type { Ctx } from '../src/booking';
import { filledRow } from '../src/apply';
import { addApartments, addPlace, addPlaceFromForm, canLookUp, lookNear, lookupUrl, parseBuildings, placeByHand, readLookup } from '../src/lookup';
import type { Door, Place } from '../src/schema';

const makeCtx = (): Ctx => {
  let n = 0;
  return { ownerId: 'me', now: new Date(2027, 0, 14, 15, 0), newId: () => `id-${++n}` };
};
const place = (over: Partial<Place>): Place => ({
  id: 'p', owner_id: 'me', created_at: '', updated_at: '', kind: 'street', name: 'Laurel Ln', address: null, lat: null, lng: null, buildings: null, archived_at: null, ...over,
});
/** The shape Photon answers with. */
const feature = (osm_key: string, osm_value: string, name: string, city: string | undefined, [lng, lat] = [-88.1, 30.7], more: object = {}) => ({
  type: 'Feature', properties: { osm_key, osm_value, name, city, county: 'Baldwin', ...more }, geometry: { type: 'Point', coordinates: [lng, lat] },
});
const answer = (...features: object[]) => ({ type: 'FeatureCollection', features });

describe('what is sent to the map', () => {
  it('leaves the house number out', () => {
    const url = new URL(lookupUrl('412 Laurel Ln', { lat: 30.7, lng: -88.1 }));
    expect(url.origin).toBe('https://photon.komoot.io');
    expect(url.searchParams.get('q')).toBe('Laurel Ln');
    expect(url.search).not.toContain('412');
    expect(url.searchParams.get('bbox')).toBe('-88.9,29.9,-87.3,31.5');
  });
  it('never offers to send a phone or a lone number', () => {
    expect(['251-555-0119', '2515550119', '412', '12 a', ''].map(canLookUp)).toEqual([false, false, false, false, false]);
    expect(canLookUp('412 laurel')).toBe(true);
  });
  it('gives only the rough area', () => {
    expect(lookNear([{ lat: 30.71234, lng: -88.05678 }, { lat: null, lng: null }])).toEqual({ lat: 30.7, lng: -88.1 });
    expect(lookNear([])).toEqual({ lat: 30.7, lng: -88.1 });
  });
});

describe('reading the answer', () => {
  it('a street once, with its town and the number he typed', () => {
    const json = answer(
      feature('highway', 'residential', 'Laurel Lane', 'Daphne'),
      feature('highway', 'residential', 'Laurel Lane', 'Daphne', [-88.2, 30.6]),
      feature('highway', 'residential', 'Cherry Lane', 'Laurel'),
      feature('highway', 'residential', 'Laurel Lane', undefined, [-87.5, 30.6]),
      feature('amenity', 'place_of_worship', 'Laurel Church', 'Daphne'),
    );
    expect(readLookup(json, '412 laurel ln', []).map((p) => [p.kind, p.unit, p.name])).toEqual([
      ['street', '412', 'Laurel Ln, Daphne'],
      ['street', '412', 'Laurel Ln, Baldwin County'],
    ]);
    expect(readLookup(json, 'laurel ln daphne', [])).toHaveLength(1);
  });
  it('complexes, with an address no other complex shares', () => {
    const json = answer(
      feature('landuse', 'residential', 'Glen Arbor Apartments', 'Mobile'),
      feature('landuse', 'residential', 'Arbor View Apartments', 'Mobile', undefined, { housenumber: '10480', street: 'Auto Mall Parkway' }),
      feature('shop', 'clothes', 'Arbor Village', 'Mobile'),
    );
    expect(readLookup(json, 'arbor apartments', []).map((p) => [p.name, p.address])).toEqual([
      ['Glen Arbor Apartments', 'Glen Arbor Apartments, Mobile'],
      ['Arbor View Apartments', '10480 Auto Mall Pkwy, Mobile'],
    ]);
  });
  it('leaves out what he already has, but not the same street in another town', () => {
    const json = answer(feature('highway', 'residential', 'Laurel Lane', 'Mobile'), feature('highway', 'residential', 'Laurel Lane', 'Gulfport', [-89.05, 30.48]));
    expect(readLookup(json, 'laurel', [place({ lat: 30.71, lng: -88.1 })]).map((p) => p.name)).toEqual(['Laurel Ln, Gulfport']);
  });
  it('throws on something that is not an answer', () => {
    expect(() => readLookup({ message: 'busy' }, 'laurel', [])).toThrow();
  });
});

describe('saving a place', () => {
  it('adds it once', () => {
    const found = readLookup(answer(feature('highway', 'residential', 'Laurel Lane', 'Daphne')), '412 laurel ln', [])[0]!;
    const { changes } = addPlace(found, [], makeCtx());
    expect(changes.insert.places).toMatchObject([{ id: 'id-1', owner_id: 'me', kind: 'street', name: 'Laurel Ln, Daphne', lat: 30.7, lng: -88.1 }]);
    expect(changes.insert.leads).toHaveLength(0);
    const again = addPlace(found, [place({ id: 'have', name: 'Laurel Ln, Daphne' })], makeCtx());
    expect([again.placeId, again.changes.insert.places.length]).toEqual(['have', 0]);
  });
  it('by hand when the map does not have it', () => {
    expect(placeByHand('412 quail run court', 'street')).toMatchObject({ name: 'Quail Run Ct', unit: '412' });
    expect(placeByHand('the oaks', 'complex')).toMatchObject({ name: 'The Oaks', unit: null });
  });
});

describe('adding apartments', () => {
  const oaks = place({ id: 'oaks', kind: 'complex', name: 'The Oaks', address: null });
  const add = (text: string, doors: Door[] = []) => addApartments(oaks, text, null, doors, makeCtx());
  it('one, a list or a range', () => {
    expect(add('12').changes.insert.doors.map((d) => d.address)).toEqual(['The Oaks, apt 12']);
    expect(add('101, b4').changes.insert.doors.map((d) => d.unit)).toEqual(['101', 'B4']);
    expect(add('101-112').changes.insert.doors).toHaveLength(12);
  });
  it('opens one he has instead of adding it twice, and keeps Do not knock', () => {
    const doors = [{ id: 'd1', place_id: 'oaks', building: null, unit: '12', address: 'The Oaks, apt 12', status: 'open' }, { id: 'x', place_id: 'old', building: null, unit: '14', address: 'The Oaks apt 14', status: 'dont_knock' }] as Door[];
    expect(add('12', doors)).toMatchObject({ openId: 'd1', changes: { insert: { doors: [] } } });
    expect(add('14', doors).changes.insert.doors[0]!.status).toBe('dont_knock');
  });
  it('refuses nonsense and huge ranges', () => {
    for (const t of ['', '???', '112-101', '1-500']) expect(() => add(t)).toThrow();
  });
});

describe('the Add a complex or street form', () => {
  const ctx = (): Ctx => ({ ownerId: 'me', now: new Date('2027-01-12T18:00:00Z'), newId: (() => { let n = 0; return () => `f-${++n}`; })() });

  it('saves a complex with its buildings and every apartment in each', () => {
    const r = addPlaceFromForm({ kind: 'complex', name: 'magnolia pointe apartments', address: '120 magnolia dr', buildings: 'A-C', units: '101-103' }, [], [], ctx());
    expect(r.existed).toBe(false);
    expect(r.changes.insert.places[0]).toMatchObject({ kind: 'complex', buildings: 'A,B,C' });
    expect(r.changes.insert.doors).toHaveLength(9);
    expect(r.changes.insert.doors.every((d) => d.place_id === r.placeId)).toBe(true);
    expect(r.changes.insert.doors.map((d) => `${d.building}${d.unit}`)).toContain('B102');
    expect(r.changes.insert.doors[0]!.address).toContain('apt A101');
  });

  it('saves a street with house numbers, and a complex with nothing but a name', () => {
    const street = addPlaceFromForm({ kind: 'street', name: 'Laurel Ln', units: '410, 412, 414', address: 'ignored' }, [], [], ctx());
    expect(street.changes.insert.places[0]).toMatchObject({ kind: 'street', address: null });
    expect(street.changes.insert.doors.map((d) => d.address)).toEqual(['410 Laurel Ln', '412 Laurel Ln', '414 Laurel Ln']);
    const bare = addPlaceFromForm({ kind: 'complex', name: 'Oak Court' }, [], [], ctx());
    expect(bare.changes.insert.doors).toEqual([]);
  });

  it('opens a place he already has instead of saving it twice, and adds the new numbers to it', () => {
    const first = addPlaceFromForm({ kind: 'complex', name: 'Oak Court', address: '5 Oak St', units: '1-2' }, [], [], ctx());
    const place = filledRow('places', { ...first.changes.insert.places[0]! }) as unknown as Place;
    const doors = first.changes.insert.doors.map((d) => filledRow('doors', d) as unknown as Door);
    const again = addPlaceFromForm({ kind: 'complex', name: 'oak court', address: '5 Oak St', units: '1-4' }, [place], doors, ctx());
    expect(again).toMatchObject({ existed: true, placeId: place.id, doors: 2 });
    expect(again.changes.insert.places).toEqual([]);
  });

  it('says what is wrong in plain words', () => {
    expect(() => addPlaceFromForm({ kind: 'complex', name: '  ' }, [], [], ctx())).toThrow('complex’s name');
    expect(() => addPlaceFromForm({ kind: 'street', name: ' ' }, [], [], ctx())).toThrow('street’s name');
    expect(() => addPlaceFromForm({ kind: 'complex', name: 'X Apts', buildings: 'D-A' }, [], [], ctx())).toThrow('lowest to the highest');
    expect(() => addPlaceFromForm({ kind: 'complex', name: 'X Apts', buildings: 'A, ??' }, [], [], ctx())).toThrow("isn't a building");
    expect(() => addPlaceFromForm({ kind: 'complex', name: 'X Apts', units: 'abc def!!' }, [], [], ctx())).toThrow('apartment number');
    expect(parseBuildings('1-3, 5')).toEqual(['1', '2', '3', '5']);
  });

  it("a house marked Don't knock stays marked when it comes in again", () => {
    const first = addPlaceFromForm({ kind: 'street', name: 'Laurel Ln', units: '412' }, [], [], ctx());
    const place = filledRow('places', first.changes.insert.places[0]!) as unknown as Place;
    const door = { ...filledRow('doors', first.changes.insert.doors[0]!), status: 'dont_knock' } as unknown as Door;
    const again = addPlaceFromForm({ kind: 'street', name: 'Laurel Ln', units: '412, 414' }, [place], [door], ctx());
    // 412 is already there (not added twice); the new one is a plain open door.
    expect(again.changes.insert.doors.map((d) => d.unit)).toEqual(['414']);
  });
});
