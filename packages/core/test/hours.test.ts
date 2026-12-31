/** Hours of his own: for one day, for every day like it, and what happens to the people already booked. */
import { describe, expect, it } from 'vitest';
import { fitToHours } from '../src/appointments';
import { noExisting } from '../src/booking';
import { readWhen, whenOn } from '../src/call-line';
import { DEFAULT_SETTINGS, groupProblem, resolveSettings, scheduleOf, settingsBody, withDayHours, withUsualHours } from '../src/settings';
import { DEFAULT_SCHEDULE, hoursOn, isBookingDay, meantTime, nextBookingDays, printedRows, type Schedule, slotsForDay } from '../src/slots';
import { packFrom } from '../src/starter';

const THU = '2027-01-14';
const FRI = '2027-01-15';
const SUN = '2027-01-17';
const usual = DEFAULT_SETTINGS.schedule;
const hours = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => ({ start: `${String(from + i).padStart(2, '0')}:00`, end: `${String(from + i + 1).padStart(2, '0')}:00` }));
const stored = (schedule: typeof usual): Schedule => scheduleOf(resolveSettings(settingsBody({ ...DEFAULT_SETTINGS, schedule })));
const starts = (day: string, s: Schedule) => slotsForDay(day, s).map((x) => x.start);

describe('hours for one day', () => {
  const s = stored(withDayHours(usual, THU, hours(9, 12)));
  it('change that day and no other, and are still there after saving', () => {
    expect(starts(THU, s)).toEqual(['09:00', '10:00', '11:00']);
    expect(starts(FRI, s)).toEqual(slotsForDay(FRI).map((x) => x.start));
    expect(printedRows(THU, [], s).map((r) => r.slot.printLabel)).toEqual(['9am-10am', '10am-11am', '11am-12pm']);
  });
  it('make a Sunday a booking day, just that one', () => {
    const sun = stored(withDayHours(usual, SUN, hours(13, 15)));
    expect(isBookingDay(SUN, sun)).toBe(true);
    expect(nextBookingDays('2027-01-16', 2, sun)).toEqual([SUN, '2027-01-18']);
    expect(isBookingDay('2027-01-24', sun)).toBe(false);
    expect(hoursOn('2027-01-24', sun)).toEqual(DEFAULT_SCHEDULE.weekday);
  });
  it('go back to the usual ones, leaving nothing behind', () => {
    expect(withDayHours(withDayHours(usual, THU, hours(9, 12)), THU, null)).toEqual(usual);
    expect(settingsBody({ ...DEFAULT_SETTINGS, schedule: withDayHours(withDayHours(usual, THU, hours(9, 12)), THU, null) })).toBe('{}');
  });
  it('can’t overlap or be empty, and a bad day that was stored is left out by itself', () => {
    expect(groupProblem('schedule', withDayHours(usual, THU, [{ start: '09:00', end: '11:00' }, { start: '10:00', end: '12:00' }]))).toBe('Two slots overlap.');
    expect(groupProblem('schedule', withDayHours(usual, THU, []))).toMatch(/at least one/);
    const read = resolveSettings(JSON.stringify({ schedule: { ...usual, seats: 2, dayHours: { [THU]: hours(9, 12), [FRI]: [{ start: '10:00', end: '09:00' }], nope: hours(9, 12) } } })).schedule;
    expect(Object.keys(read.dayHours!)).toEqual([THU]);
    expect(read.seats).toBe(2);
  });
  it('are not handed to a new agent', () => {
    const rows = { scripts: [], script_steps: [], message_templates: [], profiles: [], settings: [{ id: 'a', owner_id: 'o', created_at: '', updated_at: '', body: settingsBody({ ...DEFAULT_SETTINGS, schedule: withDayHours(usual, THU, hours(9, 12)) }) }] };
    expect(packFrom(rows as never, 'Alex').schedule.dayHours).toBeUndefined();
  });
});

it('hours for every weekday: that day follows them too, and the weekend stays', () => {
  const s = stored(withUsualHours(withDayHours(usual, THU, hours(9, 12)), THU, hours(10, 13)));
  expect(starts(THU, s)).toEqual(['10:00', '11:00', '12:00']);
  expect(starts(FRI, s)).toEqual(['10:00', '11:00', '12:00']);
  expect(s.weekend).toEqual(DEFAULT_SCHEDULE.weekend);
});

describe('a time typed without am or pm', () => {
  const early = stored(withDayHours(usual, THU, hours(9, 17)));
  const w = { now: new Date('2027-01-13T14:00:00'), shown: [THU, FRI], active: THU, schedule: early };
  it('goes by the hours of that day', () => {
    expect(readWhen('10:30', w)).toMatchObject({ day: THU, time: '10:30' });
    expect(readWhen('fri 10:30', w)).toMatchObject({ day: FRI, time: '22:30' });
    expect(readWhen('9-10', w)).toMatchObject({ day: THU, slot: '09:00' });
    expect(readWhen('10:30 pm', w)).toMatchObject({ day: THU, time: '22:30' });
    expect(readWhen('4', w)).toMatchObject({ day: THU, time: '16:00' });
  });
  it('is written so it reads back the same, at every hour', () => {
    for (const s of [early, DEFAULT_SCHEDULE])
      for (let h = 0; h < 23; h++) {
        const at = `${String(h).padStart(2, '0')}:15`;
        expect(readWhen(whenOn(THU, { start: at, end: at }, at, s), { ...w, schedule: s })).toMatchObject({ day: THU, time: at });
      }
    for (const slot of slotsForDay(THU, early)) expect(readWhen(whenOn(THU, slot, null, early), w)).toMatchObject({ day: THU, slot: slot.key });
  });
  it('is as before with the usual hours', () => {
    for (const day of [THU, '2027-01-16', SUN]) for (let h = 0; h < 24; h++) {
      const t = `${String(h).padStart(2, '0')}:00`;
      if ((day === THU && h >= 12) || (day === '2027-01-16' && h >= 8 && h < 20) || day === SUN) expect(meantTime(day, t)).toBe(t);
    }
  });
});

describe('people already booked', () => {
  const at = (id: string, exact: string | null, more = {}) => ({ id, lead_id: `l-${id}`, kind: 'visit' as const, day: THU, slot: '12:00', seat: 1, exact_time: exact, status: 'booked' as const, ...more });
  const ctx = (schedule: Schedule) => ({ ownerId: 'o', now: new Date('2027-01-13T14:00:00'), newId: () => 'x', schedule });
  const split = stored(withUsualHours(usual, THU, hours(12, 21)));
  it('go in the slot that now holds their time, and the drive list follows', () => {
    const c = fitToHours({ ...noExisting(), appointments: [at('a', '14:30'), at('b', '14:00', { seat: 2 }), at('c', null, { seat: 3 })] as never, routeStops: [{ id: 's', route_day_id: 'r', ord: 1, appointment_id: 'a' }] }, THU, ctx(split));
    expect(c.update.appointments.map((p) => [p.id, p.patch.slot, p.patch.seat, p.patch.exact_time, p.patch.day])).toEqual([['a', '14:00', 1, '14:30', THU], ['b', '14:00', 2, '14:00', THU]]);
    expect(c.update.route_stops).toMatchObject([{ id: 's', patch: { window_start: '14:00', window_end: '15:00', arrival: '14:30' } }]);
  });
  it('stay put when it is over, passed, or that slot is full', () => {
    const full = [1, 2, 3].map((seat) => at(`f${seat}`, '14:00', { slot: '14:00', seat }));
    const c = fitToHours({ ...noExisting(), appointments: [at('a', '14:30'), at('b', '13:30', { status: 'completed', seat: 2 }), at('c', '13:30', { day: '2027-01-12' }), ...full] as never, routeStops: [] }, THU, ctx(split));
    expect(c.update.appointments).toEqual([]);
  });
});
