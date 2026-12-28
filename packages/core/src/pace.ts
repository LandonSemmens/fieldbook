/**
 * What it takes to hit his weekly goal, from his own last eight weeks: how many calls get one booking, and how many
 * bookings get one sale. With few of either the numbers would be made up, so until there are enough it says nothing.
 */
import { addDays, endOfWeek, type ISODate, parseTimestamp, startOfWeek, toISODate, weekday } from './dates';
import type { CallAttempt, Sale } from './schema';
import { myWeek } from './totals';

export const ENOUGH_DIALS = 50;
export const ENOUGH_BOOKED = 10;
export const ENOUGH_SIGNED = 3;
const DAYS_BACK = 56;

export interface Pace {
  dialsPerBooked: number;
  /** Null until he has signed enough to say. */
  bookedPerSigned: number | null;
  /** Calls still to make today to be on the way to this week's goal. 0 when he is there. */
  toGoToday: number;
  /** Bookings still to get this week. */
  bookedLeft: number;
}

export function paceOf(
  attempts: readonly Pick<CallAttempt, 'at' | 'outcome'>[],
  sales: readonly Pick<Sale, 'at' | 'kind'>[],
  goals: { on: boolean; booked: number; signed: number },
  now: Date,
  workDays: readonly number[],
  /** Booked at doors this week. They count toward the goal, not toward calls per booking. */
  atDoors = 0,
): Pace | null {
  if (!goals.on || (!goals.booked && !goals.signed)) return null;
  const today = toISODate(now);
  const from = addDays(today, -DAYS_BACK);
  const day = (at: string): ISODate => toISODate(parseTimestamp(at));
  const past = attempts.filter((a) => day(a.at) >= from && day(a.at) < today);
  const booked = past.filter((a) => a.outcome === 'booked').length;
  if (past.length < ENOUGH_DIALS || booked < ENOUGH_BOOKED) return null;
  const signed = sales.filter((s) => s.kind === 'new' && day(s.at) >= from && day(s.at) < today).length;
  const dialsPerBooked = past.length / booked;
  const bookedPerSigned = signed >= ENOUGH_SIGNED ? booked / signed : null;
  const mine = myWeek(attempts, sales, today);
  const week = { ...mine, booked: mine.booked + atDoors };
  const forSigned = goals.signed && bookedPerSigned ? Math.ceil(goals.signed * bookedPerSigned) : 0;
  // The goal that asks for more of him decides.
  const target = Math.max(goals.booked, forSigned);
  if (!target) return null;
  // Split over the days he works that are left this week, today included. Today's own calls count toward today's share.
  const calledToday = attempts.filter((a) => day(a.at) === today);
  const bookedToday = calledToday.filter((a) => a.outcome === 'booked').length;
  const leftThisMorning = Math.max(0, target - (week.booked - bookedToday));
  let days = 0;
  for (let d = today; d <= endOfWeek(startOfWeek(today)); d = addDays(d, 1)) if (workDays.includes(weekday(d))) days++;
  const share = (leftThisMorning * dialsPerBooked) / Math.max(1, days);
  const bookedLeft = Math.max(0, target - week.booked);
  return { dialsPerBooked, bookedPerSigned, bookedLeft, toGoToday: bookedLeft ? Math.max(0, Math.ceil(share) - calledToday.length) : 0 };
}

const about = (n: number) => String(Math.round(n));

/** One or two plain sentences for Numbers and goals. */
export function paceWords(p: Pace | null): string {
  if (!p) return `After about ${ENOUGH_DIALS} calls and ${ENOUGH_BOOKED} bookings, this shows how many calls it takes you to hit your goal.`;
  const how = `It takes you about ${about(p.dialsPerBooked)} calls to book one${p.bookedPerSigned ? `, and about ${about(p.bookedPerSigned)} booked to sign one` : ''}.`;
  if (!p.bookedLeft) return `${how} You have booked enough for this week’s goal.`;
  return `${how} ${p.toGoToday ? `About ${p.toGoToday} more ${p.toGoToday === 1 ? 'call' : 'calls'} today keeps you on track.` : 'You have made enough calls today to stay on track.'}`;
}
