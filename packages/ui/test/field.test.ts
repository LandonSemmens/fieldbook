/** The Field screens' own logic: the top card, the rows, totals, the message, and the map's look. */
import { applyChanges, revertChanges } from '@fieldbook/core/apply';
import { recordVisit } from '@fieldbook/core/booking';
import { headTo } from '@fieldbook/core/day-plan';
import type { Appointment } from '@fieldbook/core/schema';
import { DEMO_OWNER_ID, buildSeed } from '@fieldbook/core/seed';
import { DEFAULT_SETTINGS, saveGroup, scheduleFor } from '@fieldbook/core/settings';
import { buildMessage } from '@fieldbook/core/messages';
import { describe, expect, it, vi } from 'vitest';
import { type AppData, makeCtx } from '../src/data';
import { driveStat, fieldView, totalsView } from '../src/field';
import { existingOf, nextCard } from '../src/field/keep';
import { type MapColors, type MapStyle, styleWith } from '../src/field/mapStyle';
import { messageFor } from '../src/field/SaleEditor';
import { askRoads, lookUp, lookOf, NO_SERVICES, roadsTrouble, roughWords } from '../src/field/services';
import { nextWords } from '../src/field/StopPage';
import { plainAddress } from '../src/field/StopParts';
import { RoadsError } from '@fieldbook/core/sync/roads';

const DAY = '2027-01-14';
const at = (t: string) => new Date(`${DAY}T${t}:00`);
const seed = buildSeed(DAY) as unknown as AppData;
const [ann, ben] = seed.leads as [AppData['leads'][number], AppData['leads'][number]];
const template = seed.appointments.find((a) => a.kind === 'visit')!;
/** Two people a few miles apart, at 4:00 and 5:30. */
function world(times: [string, string] = ['16:00', '17:30'], start = true): AppData {
  const lead = (l: typeof ann, lat: number, name: string) => ({ ...l, name, lat, lng: -88.1, address: `${Math.round(lat * 100)} Fern Ln`, do_not_call: 0, do_not_contact: 0, archived_at: null });
  const stop = (id: string, lead_id: string, t: string): Appointment => ({ ...template, id, lead_id, day: DAY, exact_time: t, slot: `${t.slice(0, 2)}:00`, seat: 1, status: 'booked', address: null, lat: null, lng: null, length_min: 45 });
  const d: AppData = { ...seed, ownerId: DEMO_OWNER_ID, leads: [lead(ann, 30.7, 'Ann Test'), lead(ben, 30.8, 'Ben Test')], appointments: [stop('a1', ann.id, times[0]), stop('b1', ben.id, times[1])], visits: [], sales: [], callbacks: [], doors: [], route_days: [], route_stops: [] };
  return start ? { ...d, settings: saveGroup(d.settings, 'driving', { ...DEFAULT_SETTINGS.driving, startLat: 30.65, startLng: -88.1 }, makeCtx(d, at('12:00'))).rows } : d;
}

describe('the card at the top says the one thing to do now', () => {
  it('leave by, then late, then how did it go, then how far over', () => {
    const d = world();
    expect(fieldView(d, at('14:00')).card).toMatchObject({ kind: 'leave', name: 'Ann Test' });
    expect(fieldView(d, at('15:58')).card).toMatchObject({ kind: 'late', at: '4 pm' });
    expect(fieldView(d, at('16:20')).card).toMatchObject({ kind: 'now', name: 'Ann Test', until: '4:45 pm', overMin: 0 });
    expect(fieldView(d, at('16:55')).card).toMatchObject({ kind: 'now', overMin: 10 });
  });
  it('being late never moves the booked time', () => {
    const late = fieldView(world(), at('15:58'));
    expect(late.rows[0]).toMatchObject({ name: 'Ann Test', time: '4:00', tone: 'late' });
  });
  it('says who is next when there is no start to work from', () => {
    expect(fieldView(world(undefined, false), at('14:00')).card).toMatchObject({ kind: 'next', name: 'Ann Test', placed: true });
  });
  it('promises nothing it can’t work out: no "On time" and no "0 min" for an address that isn’t on the map', () => {
    const d = world();
    const v = fieldView({ ...d, leads: d.leads.map((l) => ({ ...l, lat: null, lng: null })) }, at('14:00'));
    expect(v.rows[0]).toMatchObject({ state: 'Booked', lost: true });
    expect(driveStat(v)).toEqual({ label: 'Driving', value: '–' });
    expect(driveStat(fieldView(d, at('14:00'))).label).toBe('Rough drive');
  });
  it('all marked is a day done', () => {
    const d = world();
    expect(fieldView({ ...d, appointments: d.appointments.map((a) => ({ ...a, status: 'done' as const })) }, at('19:00')).card).toEqual({ kind: 'done' });
  });
});

describe('after an outcome', () => {
  const d = world();
  const [a] = d.appointments as [Appointment];
  const done = (outcome: 'closed' | 'no_show') => applyChanges(d, recordVisit({ lead: d.leads[0]!, appointment: a, outcome, ...(outcome === 'closed' ? { sale: { adp: 1, bb: 13.15 } } : {}) }, existingOf(d), makeCtx(d, at('16:40'))));
  it('says what it set in motion, and the totals follow', () => {
    const closed = done('closed');
    expect(nextWords(closed.appointments[0]!, closed.leads[0]!, 'closed', closed)).toBe('Now a client. 1-year check-in set for Fri, Jan 14, 2028.');
    expect(totalsView(closed, DAY).line).toBe('1 met, 1 closed, 13.15 bb');
    const ns = done('no_show');
    expect(nextWords(ns.appointments[0]!, ns.leads[0]!, 'no_show', ns)).toBe('On your try-again list.');
    expect(totalsView(ns, DAY).line).toBe('0 met, 0 closed');
    expect(fieldView(closed, at('16:41')).card).toMatchObject({ name: 'Ben Test' });
  });
  it('Undo puts the day back as it was', () => {
    const changes = recordVisit({ lead: d.leads[0]!, appointment: a, outcome: 'closed', sale: {} }, existingOf(d), makeCtx(d, at('16:40')));
    expect(fieldView(revertChanges(applyChanges(d, changes), changes, d), at('16:40')).rows).toEqual(fieldView(d, at('16:40')).rows);
  });
  it('the Closed message has no time slot or virt, and leaves zeros out', () => {
    expect(buildMessage({ ...messageFor('closed', a, DEFAULT_SETTINGS, scheduleFor(DEFAULT_SETTINGS), true), adp: 1, dc: 0, refs: 5, paper: true, bb: 13.15 })).toBe('1 adp\n5 paper referrals\n13.15 bb\nottn');
  });
  it('No show still says the slot', () => {
    expect(buildMessage(messageFor('no_show', a, DEFAULT_SETTINGS, scheduleFor(DEFAULT_SETTINGS), false))).toBe('4-5 ns');
  });
});

describe('the live card', () => {
  it('is the real next stop and its leave-by time', () => {
    const d = world();
    const v = fieldView(d, at('14:00'));
    const card = nextCard(v.plan)!;
    expect(card).toMatchObject({ name: 'Ann Test', stopsAfter: 1 });
    expect(new Date(card.startsAt)).toEqual(at('16:00'));
    expect(card.leaveAt).toBe(card.startsAt - card.driveMin * 60_000);
  });
  it('follows where he said he is going', () => {
    const d = world();
    const gone = applyChanges(d, headTo(DAY, 'a1', existingOf(d), makeCtx(d, at('15:00'))));
    expect(fieldView(gone, at('15:00')).plan).toMatchObject({ started: true, next: { id: 'a1' } });
  });
  it('is empty when nothing is left to drive to', () => {
    expect(nextCard(fieldView({ ...world(), appointments: [] }, at('14:00')).plan)).toBeNull();
  });
});

describe('outside services', () => {
  const area = { city: 'Mobile', state: 'AL', near: { lat: 30.7, lng: -88.1 } };
  it('asks once per address, and sends the address line and nothing else', async () => {
    const find = vi.fn(async (_line: string) => ({ result: { addressMatches: [{ coordinates: { x: -88.04, y: 30.69 }, matchedAddress: '205 GOVERNMENT ST, MOBILE, AL, 36602' }] } }));
    expect((await lookUp('205 Government St', area, find))?.state).toBe('sure');
    await lookUp('205 government st ', area, find);
    expect(find.mock.calls).toEqual([['205 Government St, Mobile, AL']]);
  });
  it('no signal is not "not found"', async () => {
    await lookUp('9 Nowhere Rd', area, async () => Promise.reject(new Error('offline')));
    expect(lookOf('9 Nowhere Rd')).toEqual({ state: 'offline' });
  });
  it('says plainly why the times are rough', async () => {
    const roads = { ...NO_SERVICES, roads: async () => null };
    expect(roughWords(NO_SERVICES, { unplaced: [] })).toMatch(/^Rough/);
    await askRoads('k', async () => Promise.reject(new RoadsError('not-set-up')));
    expect(roadsTrouble()).toBe('not-set-up');
    expect(roughWords(roads, { unplaced: [] })).toContain('isn’t set up yet');
  });
  it('writes a Census address the way people do', () => {
    expect(plainAddress('205 GOVERNMENT ST, MOBILE, AL, 36602')).toBe('205 Government St, Mobile, AL, 36602');
  });
});

describe('the map in our colors', () => {
  const colors: MapColors = { land: 'L', water: 'W', green: 'G', road: 'R', roadEdge: 'E', label: 'M', town: 'T', way: 'B', wayEdge: 'S' };
  const streets: MapStyle = { version: 8, sources: { openmaptiles: {}, spare: {} }, layers: [{ id: 'background', type: 'background' }, { id: 'water', type: 'fill', source: 'openmaptiles', paint: { 'fill-color': 'x' } }, { id: 'highway_minor', type: 'line', source: 'openmaptiles', paint: { 'line-width': 2 } }, { id: 'label_city', type: 'symbol', source: 'openmaptiles', paint: { 'text-color': 'x' } }] };
  it('recolors the streets and puts the drive under the names', () => {
    const s = styleWith(streets, colors, [{ lat: 1, lng: 2 }], true);
    expect(s.layers.map((l) => l.id)).toEqual(['background', 'water', 'highway_minor', 'way-edge', 'way', 'label_city']);
    expect(s.layers[1]!.paint).toEqual({ 'fill-color': 'W' });
    expect(s.layers[2]!.paint).toEqual({ 'line-width': 2, 'line-color': 'R' });
    expect(Object.keys(s.sources)).toEqual(['openmaptiles', 'way']);
  });
  it('with no signal it is plain land with the stops’ line, dashed because it isn’t a road', () => {
    const s = styleWith(null, colors, [], false);
    expect(s.layers.map((l) => l.id)).toEqual(['background', 'way-edge', 'way']);
    expect(s.layers.at(-1)!.paint).toMatchObject({ 'line-dasharray': [1, 1.4] });
  });
});
