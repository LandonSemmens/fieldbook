import { describe, expect, it } from 'vitest';
import { askTimes, decodeLine, encodeLine, legsFrom, needsRoads, readTimes, roadsOf, uniquePoints } from '../src/roads';

const A = { lat: 30.7, lng: -88.05 };
const B = { lat: 30.71, lng: -88.1 };
const grid = { min: [[0, 9], [10, 0]], km: [[0, 5], [5.2, 0]] };

describe('real road times', () => {
  it('asks with points only, each once', () => {
    expect(askTimes([A, B, A])).toEqual({ kind: 'times', points: [[30.7, -88.05], [30.71, -88.1]] });
    expect(uniquePoints([null, A, undefined]).length).toBe(1);
  });
  it('reads the answer, and turns down anything else', () => {
    const r = readTimes([A, B], grid);
    expect(legsFrom(r)!(B, A)).toEqual({ min: 10, km: 5.2, rough: false });
    for (const bad of [null, {}, { min: [[0]], km: [[0]] }, { min: [[0, 'x'], [1, 0]], km: grid.km }]) expect(() => readTimes([A, B], bad)).toThrow();
  });
  it('falls back to the guess where there is no road or no answer', () => {
    const r = readTimes([A, B], { min: [[0, null], [10, 0]], km: grid.km });
    expect(legsFrom(r)!(A, B).rough).toBe(true);
    expect(legsFrom(r)!(A, { lat: 30, lng: -88 }).rough).toBe(true);
  });
  it('knows when a stop is new', () => {
    const r = readTimes([A, B], grid);
    expect(needsRoads(r, [A, B])).toBe(false);
    expect(needsRoads(r, [A, B, { lat: 30.6, lng: -88 }])).toBe(true);
    expect(needsRoads(null, [A])).toBe(false);
  });
  it('a damaged plan reads as none', () => {
    expect(roadsOf({ plan: '{"points":[1]}' })).toBeNull();
    expect(roadsOf({ plan: 'nope' })).toBeNull();
    expect(roadsOf({ plan: JSON.stringify(readTimes([A, B], grid)) })).not.toBeNull();
  });
  it('the drawn road goes out and back the same', () => {
    expect(decodeLine(encodeLine([A, B]))).toEqual([A, B]);
    expect(decodeLine('_p~iF~ps|U_ulLnnqC_mqNvxq`@')[0]).toEqual({ lat: 38.5, lng: -120.2 });
    expect(decodeLine('~')).toEqual([]);
  });
});
