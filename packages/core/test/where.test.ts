import { describe, expect, it } from 'vitest';
import { locateHere, otherSide, readReverse, reverseUrl, savedStreet } from '../src/where';
import type { Place } from '../src/schema';

const street = (id: string, name: string, lat: number, lng: number): Place => ({ id, owner_id: 'me', created_at: '', updated_at: '', kind: 'street', name, address: null, lat, lng, buildings: null, archived_at: null });
const house = (place_id: string, unit: string, lat: number | null, lng: number | null) => ({ place_id, unit, lat, lng, removed_at: null });

describe('where he is standing', () => {
  const laurel = street('p1', 'Laurel Ln', 30.7, -88.04);
  const oak = street('p2', 'Oak St', 30.75, -88.1);

  it('finds the street and a house number from the pins of houses he has knocked', () => {
    // Numbers run east, about 0.0001 degrees (11 m) per 2 numbers.
    const doors = [house('p1', '410', 30.7001, -88.0400), house('p1', '412', 30.7001, -88.0399), house('p1', '414', 30.7001, -88.0398)];
    const s = locateHere({ lat: 30.7001, lng: -88.03981 }, [laurel, oak], doors)!;
    expect(s.place.id).toBe('p1');
    expect(s.number).toBe(414);
    expect(s.meters).toBeLessThan(15);
  });

  it('stays on the side of the street he is nearest to', () => {
    const doors = [house('p1', '410', 30.7001, -88.0400), house('p1', '420', 30.7001, -88.0390)];
    // Halfway between, on the even side: the guess is even.
    expect(locateHere({ lat: 30.7001, lng: -88.0395 }, [laurel], doors)!.number! % 2).toBe(0);
  });

  it('knows the street but not the number when it only has the middle of it', () => {
    const doors = [house('p1', '410', 30.7, -88.04), house('p1', '412', 30.7, -88.04)];
    const s = locateHere({ lat: 30.702, lng: -88.04 }, [laurel, oak], doors)!;
    expect(s).toMatchObject({ number: null, meters: null });
    expect(s.place.id).toBe('p1');
  });

  it('says nothing when none of his streets is near, and ignores streets he took off and houses he removed', () => {
    expect(locateHere({ lat: 31.5, lng: -87.5 }, [laurel, oak], [])).toBeNull();
    expect(locateHere({ lat: 30.7, lng: -88.04 }, [{ ...laurel, archived_at: 'x' }], [])).toBeNull();
    const gone = { ...house('p1', '412', 30.70005, -88.04), removed_at: 'x' };
    expect(locateHere({ lat: 30.70005, lng: -88.04 }, [laurel], [gone])!.number).toBeNull();
  });
});

describe('asking the map', () => {
  it('sends only where he is, to about a meter', () => {
    const url = reverseUrl({ lat: 30.700012345, lng: -88.040098765 });
    expect(url).toBe('https://photon.komoot.io/reverse?lat=30.70001&lon=-88.04010&lang=en&limit=5&radius=0.1');
  });
  it('reads a street and house number, and matches the street he has saved', () => {
    const json = { features: [{ properties: { name: 'Shop', osm_key: 'shop' }, geometry: { coordinates: [-88.04, 30.7] } }, { properties: { street: 'Laurel Lane', housenumber: '412', city: 'Mobile' }, geometry: { coordinates: [-88.0399, 30.7001] } }] };
    const f = readReverse(json)!;
    expect(f).toMatchObject({ number: 412, town: 'Mobile', at: { lat: 30.7001, lng: -88.0399 } });
    expect(savedStreet(f, [street('p1', 'Laurel Ln', 0, 0)])?.id).toBe('p1');
    expect(savedStreet(f, [street('p3', 'Oak St', 0, 0)])).toBeUndefined();
  });
  it('says nothing for an empty or wrong answer', () => {
    expect(readReverse({ features: [] })).toBeNull();
    expect(() => readReverse(null)).toThrow();
  });
  it('steps to the other side of the street', () => {
    expect(otherSide(412)).toBe(413);
    expect(otherSide(413)).toBe(412);
    expect(otherSide(2)).toBe(3);
  });
});
