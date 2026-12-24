import { describe, expect, it } from 'vitest';
import { applyChanges, emptyTables, filledRow } from '../src/apply';
import { goTo } from '../src/directions';
import { areaFrom, canFind, findAddress, geocodeUrl, judge, linesToTry, type Match, placeStop, readMatches, townOf } from '../src/geocode';
import type { Appointment, Lead } from '../src/schema';

const MOBILE = { city: 'Mobile', state: 'AL', near: { lat: 30.69, lng: -88.04 } };
const match = (address: string, lat = 30.69, lng = -88.04): Match => ({ address, lat, lng });
const answer = (...m: Match[]) => ({ result: { addressMatches: m.map((x) => ({ matchedAddress: x.address, coordinates: { x: x.lng, y: x.lat } })) } });

describe('what is sent', () => {
  it('is the street, town and state, and nothing else', () => {
    const url = new URL(geocodeUrl(linesToTry('1200 Cedar Ave, apt B102', MOBILE)[0]!));
    expect(url.origin + url.pathname).toBe('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress');
    expect(url.searchParams.get('address')).toBe('1200 Cedar Ave, Mobile, AL');
    expect([...url.searchParams.keys()].sort()).toEqual(['address', 'benchmark', 'format']);
  });
  it('is nothing for a place without a house number', () => {
    for (const a of ['Eastside Diner', 'Virtual', '', null, '251-555-0110', '12']) expect(canFind(a)).toBe(false);
    expect(linesToTry('Eastside Diner', MOBILE)).toEqual([]);
  });
  it('is nothing until the state is known', () => {
    expect(linesToTry('908 Magnolia Ct', { city: null, state: null, near: null })).toEqual([]);
    expect(linesToTry('908 Magnolia Ct, Daphne, AL', { city: null, state: null, near: null })).toEqual(['908 Magnolia Ct, Daphne, AL']);
  });
  it('reads the town from his starting address', () => {
    expect(townOf('205 Government St, Mobile, AL 36602')).toEqual({ street: '205 Government St', city: 'Mobile', state: 'AL' });
    expect(townOf('205 Government St, Mobile, Alabama')).toMatchObject({ city: 'Mobile', state: 'AL' });
    expect(townOf('908 Magnolia Ct')).toEqual({ street: '908 Magnolia Ct', city: null, state: null });
    expect(areaFrom({ startAddress: '205 Government St, Mobile, AL', startLat: null, startLng: null }, { lat: 1, lng: 2 })).toEqual({ city: 'Mobile', state: 'AL', near: { lat: 1, lng: 2 } });
  });
  it('without one, it is Alabama around Mobile and unknown anywhere else', () => {
    const none = { startAddress: '', startLat: null, startLng: null };
    expect(areaFrom(none, { lat: 30.7, lng: -88 }).state).toBe('AL');
    expect(areaFrom(none, { lat: 40, lng: -75 }).state).toBeNull();
    expect(areaFrom(none, null).state).toBeNull();
  });
});

describe('how sure it is', () => {
  it('sure: the same house number and street, close by', () => {
    expect(judge('205 Government Street', [match('205 GOVERNMENT ST, MOBILE, AL, 36602')], MOBILE).how).toBe('sure');
    expect(judge('205 Government St', [match('205 GOVERNMENT ST, MOBILE, AL, 36602'), match('205 GOVERNMENT ST, ROANOKE, AL, 36274', 33.15, -85.37)], MOBILE).how).toBe('sure');
  });
  it('unsure: another number, another street, two close by, or far away', () => {
    expect(judge('205 Government St', [match('207 GOVERNMENT ST, MOBILE, AL')], MOBILE).how).toBe('unsure');
    expect(judge('205 Government St', [match('205 GOVERNOR ST, MOBILE, AL')], MOBILE).how).toBe('unsure');
    expect(judge('10 Oak St', [match('10 OAK ST, MOBILE, AL'), match('10 OAK ST, SARALAND, AL', 30.82, -88.07)], MOBILE)).toMatchObject({ how: 'unsure', others: [{ lat: 30.82 }] });
    expect(judge('10 Oak St', [match('10 OAK ST, HUNTSVILLE, AL', 34.7, -86.6)], MOBILE).how).toBe('unsure');
  });
  it('none: nothing came back', () => expect(judge('10 Oak St', [], MOBILE)).toEqual({ how: 'none' }));
});

it('tries his town, then the state', async () => {
  const asked: string[] = [];
  const found = await findAddress('10 Oak St', MOBILE, async (line) => {
    asked.push(line);
    return asked.length === 1 ? answer() : answer(match('10 OAK ST, SARALAND, AL', 30.82, -88.07));
  });
  expect(asked).toEqual(['10 Oak St, Mobile, AL', '10 Oak St, AL']);
  expect(found.how).toBe('sure');
});
it('a broken answer is an error, not "not found"', () => expect(() => readMatches({ errors: ['down'] })).toThrow());

describe('saving the pin', () => {
  const row = { owner_id: 'me', created_at: '', updated_at: '' };
  const lead = filledRow('leads', { id: 'l', ...row, name: 'Dana Test', address: '10 Oak St' }) as unknown as Lead;
  const appt = (address: string | null) => filledRow('appointments', { id: 'a', ...row, lead_id: 'l', day: '2027-01-14', length_min: 45, address, status: 'booked' }) as unknown as Appointment;
  const ctx = { ownerId: 'me', now: new Date('2027-01-14T10:00:00Z'), newId: () => 'x' };
  it('goes with the person at their own address, and with the visit anywhere else', () => {
    const t = { ...emptyTables(), leads: [lead], appointments: [appt('10 oak st')] };
    expect(applyChanges(t, placeStop(t.appointments[0]!, lead, { lat: 30.123456, lng: -88 }, 'pin', ctx)).leads[0]).toMatchObject({ lat: 30.12346, geo_source: 'pin' });
    const c = placeStop(appt('Eastside Diner'), lead, { lat: 30.1, lng: -88 }, 'pin', ctx);
    expect(c.update.leads).toEqual([]);
    expect(c.update.appointments[0]!.patch).toMatchObject({ lat: 30.1, lng: -88 });
  });
});

describe('directions', () => {
  it('go to the pin when there is one, in the app he picked', () => {
    const stop = { address: '10 Oak St', at: { lat: 30.1, lng: -88.2 } };
    expect(goTo('apple', stop)).toBe('https://maps.apple.com/?daddr=30.1%2C-88.2&dirflg=d');
    expect(goTo('waze', stop)).toBe('https://waze.com/ul?ll=30.1%2C-88.2&navigate=yes');
    expect(goTo('google', stop)).toContain('destination=30.1%2C-88.2');
  });
  it('fall back to the address, and to nothing', () => {
    expect(goTo('waze', { address: '10 Oak St', at: null })).toBe('https://waze.com/ul?q=10%20Oak%20St&navigate=yes');
    expect(goTo('google', { address: ' ', at: null })).toBeNull();
  });
});
