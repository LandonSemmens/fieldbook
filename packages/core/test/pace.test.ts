import { describe, expect, it } from 'vitest';
import { paceOf, paceWords } from '../src/pace';
import { DEFAULT_SETTINGS } from '../src/settings';
import { goalsLeft, goalWeek } from '../src/totals';

const now = new Date('2026-12-23T12:00:00'); // Wednesday
const WORK = [1, 2, 3, 4, 5, 6];
const calls = (day: string, n: number, booked: number) => Array.from({ length: n }, (_, i) => ({ at: `${day}T10:00:00`, outcome: i < booked ? ('booked' as const) : ('no_answer' as const) }));
const signed = (day: string, n: number) => Array.from({ length: n }, () => ({ at: `${day}T18:00:00`, kind: 'new' as const }));
const PAST = calls('2026-12-10', 120, 20); // 6 calls a booking
const goals = { on: true, booked: 12, signed: 0 };

describe('what it takes to hit the goal', () => {
  it('splits what is left over the days he still works this week', () => {
    // 12 to book, 4 days left with today: 72 calls, 18 a day.
    expect(paceOf(PAST, [], goals, now, WORK)).toMatchObject({ dialsPerBooked: 6, bookedPerSigned: null, bookedLeft: 12, toGoToday: 18 });
    expect(paceOf([...PAST, ...calls('2026-12-23', 7, 1)], [], goals, now, WORK)).toMatchObject({ bookedLeft: 11, toGoToday: 11 });
  });
  it('follows the signed goal when that one asks for more', () => {
    // 20 booked for 4 signed: 5 each, so 4 signed needs 20 booked.
    expect(paceOf(PAST, signed('2026-12-11', 4), { ...goals, signed: 4 }, now, WORK)).toMatchObject({ bookedPerSigned: 5, bookedLeft: 20, toGoToday: 30 });
  });
  it('is done when he is there, and says nothing with too little to go on or no goal', () => {
    expect(paceOf([...PAST, ...calls('2026-12-22', 12, 12)], [], goals, now, WORK)).toMatchObject({ bookedLeft: 0, toGoToday: 0 });
    expect(paceOf(calls('2026-12-10', 30, 20), [], goals, now, WORK)).toBe(null);
    expect(paceOf(calls('2026-12-10', 90, 4), [], goals, now, WORK)).toBe(null);
    expect(paceOf(PAST, [], { ...goals, on: false }, now, WORK)).toBe(null);
    expect(paceOf(calls('2026-10-01', 120, 20), [], goals, now, WORK)).toBe(null);
  });
  it('in words', () => {
    expect(paceWords(paceOf(PAST, [], goals, now, WORK))).toBe('It takes you about 6 calls to book one. About 18 more calls today keeps you on track.');
    expect(paceWords(null)).toMatch(/After about 50 calls/);
  });
});

describe('his goals for the week', () => {
  const none = { call_attempts: [], sales: [], visits: [], doors: [] };
  it('count presets from calls and doors, people met, and referrals', () => {
    const week = goalWeek(
      {
        call_attempts: calls('2026-12-22', 5, 2),
        doors: [{ knocks: null, last_knock_at: '2026-12-22T15:00:00', status: 'booked' }],
        visits: [{ at: '2026-12-22T17:00:00', met: 1 }, { at: '2026-12-22T18:00:00', met: 0 }, { at: '2026-12-15T17:00:00', met: 1 }],
        sales: [{ at: '2026-12-22T17:00:00', kind: 'new', adp: 1, dc: 0, wk: 0, refs: 12, bb: 10 }],
      },
      '2026-12-23',
    );
    expect(week).toEqual({ dials: 5, booked: 3, signed: 1, met: 1, refs: 12 });
    expect(goalsLeft(week, DEFAULT_SETTINGS.goals)).toBe('To go this week: 5 booked, 9 presentations, 38 referrals');
  });
  it('says so when he is there, and nothing when they are off', () => {
    const g = { on: true, dials: 0, booked: 0, met: 0, refs: 0, signed: 0 };
    expect(goalsLeft(goalWeek(none, '2026-12-23'), { ...g, met: 1 })).toBe('To go this week: 1 presentation');
    expect(goalsLeft({ ...goalWeek(none, '2026-12-23'), met: 1 }, { ...g, met: 1 })).toBe('You hit every goal this week');
    expect([goalsLeft(goalWeek(none, '2026-12-23'), g), goalsLeft(goalWeek(none, '2026-12-23'), { ...DEFAULT_SETTINGS.goals, on: false })]).toEqual([null, null]);
  });
});
