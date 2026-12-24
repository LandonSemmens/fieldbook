import { describe, expect, it } from 'vitest';
import { driveMinutes, haversineKm, type RouteInput, roughRoute } from '../src/route';

// Fictional points around Mobile, AL.
const HOME = { lat: 30.6954, lng: -88.0399 };
const WEST = { lat: 30.6954, lng: -88.2 }; // ~15 km west
const WEST_NEAR = { lat: 30.70, lng: -88.19 };
const EAST = { lat: 30.6954, lng: -87.9 }; // ~13 km east

describe('distance helpers', () => {
  it('haversine is about right', () => {
    expect(haversineKm(HOME, WEST)).toBeGreaterThan(14);
    expect(haversineKm(HOME, WEST)).toBeLessThan(17);
    expect(haversineKm(HOME, HOME)).toBe(0);
  });
  it('drive time has a floor of 2 minutes', () => {
    expect(driveMinutes(0)).toBe(2);
    expect(driveMinutes(55 / 1.3)).toBe(60);
  });
});

describe('roughRoute', () => {
  it('is always labeled rough and keeps appointments in time order', () => {
    const stops: RouteInput[] = [
      { id: 'late', at: EAST, fixedTime: '18:00', lengthMin: 45 },
      { id: 'early', at: WEST, fixedTime: '13:00', lengthMin: 45 },
      { id: 'slot', at: HOME, windowStart: '15:00', windowEnd: '16:00', lengthMin: 45 },
    ];
    const r = roughRoute({ start: HOME, startTime: '12:00', stops });
    expect(r.rough).toBe(true);
    expect(r.stops.map((s) => s.id)).toEqual(['early', 'slot', 'late']);
    expect(r.stops[0]!.arrival).toBe('13:00');
    expect(r.stops[0]!.waitMin).toBeGreaterThan(0);
    expect(r.lateCount).toBe(0);
  });

  it('slots a door knock in where it adds the fewest miles', () => {
    const stops: RouteInput[] = [
      { id: 'west', at: WEST, fixedTime: '13:00', lengthMin: 30 },
      { id: 'east', at: EAST, fixedTime: '17:00', lengthMin: 30 },
      { id: 'knock', at: WEST_NEAR, lengthMin: 15 },
    ];
    const r = roughRoute({ start: HOME, startTime: '12:00', stops });
    expect(r.stops.map((s) => s.id)).toEqual(['west', 'knock', 'east']);
  });

  it('never makes an appointment late to fit a door knock', () => {
    // An hour-long knock out west fits neither before 'a' nor between 'a' and 'b'.
    const stops: RouteInput[] = [
      { id: 'a', at: HOME, fixedTime: '13:00', lengthMin: 30 },
      { id: 'b', at: EAST, fixedTime: '14:00', lengthMin: 30 },
      { id: 'knock', at: WEST_NEAR, lengthMin: 60 },
    ];
    const r = roughRoute({ start: HOME, startTime: '12:30', stops });
    expect(r.stops.map((s) => s.id)).toEqual(['a', 'b', 'knock']);
    expect(r.lateCount).toBe(0);
  });

  it('flags late appointments', () => {
    const r = roughRoute({
      start: HOME,
      startTime: '12:00',
      stops: [
        { id: 'a', at: WEST, fixedTime: '12:30', lengthMin: 60 },
        { id: 'b', at: EAST, fixedTime: '13:00', lengthMin: 30 },
      ],
    });
    expect(r.stops.find((s) => s.id === 'b')!.late).toBe(true);
    expect(r.lateCount).toBe(1);
  });

  it('keeps a timed stop with no location in time order, and puts an untimed one last, flagged', () => {
    const r = roughRoute({
      start: HOME,
      startTime: '12:00',
      stops: [
        { id: 'nowhere', lengthMin: 15 },
        { id: 'virtual', fixedTime: '14:00', lengthMin: 30 },
        { id: 'a', at: WEST, fixedTime: '13:00', lengthMin: 30 },
      ],
    });
    expect(r.stops.map((s) => s.id)).toEqual(['a', 'virtual', 'nowhere']);
    expect(r.stops.find((s) => s.id === 'nowhere')).toMatchObject({ unplaced: true, legKm: null });
  });

  it('handles an empty day', () => {
    expect(roughRoute({ stops: [] })).toEqual({ rough: true, stops: [], totalKm: 0, driveMin: 0, lateCount: 0 });
  });
});

describe('his extra time between stops', () => {
  it('adds to every drive and moves the later arrivals', () => {
    const stops = [
      { id: 'a', at: { lat: 30.7, lng: -88.1 }, fixedTime: '10:00' as const, lengthMin: 30 },
      { id: 'b', at: { lat: 30.75, lng: -88.1 }, fixedTime: '12:00' as const, lengthMin: 30 },
    ];
    const none = roughRoute({ start: { lat: 30.6, lng: -88.1 }, startTime: '09:00', stops });
    const five = roughRoute({ start: { lat: 30.6, lng: -88.1 }, startTime: '09:00', stops, extraMinutes: 5 });
    expect(five.stops[0]!.legMin).toBe(none.stops[0]!.legMin! + 5);
    expect(five.stops[1]!.legMin).toBe(none.stops[1]!.legMin! + 5);
  });
});
