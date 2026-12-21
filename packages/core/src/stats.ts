/** The stats bar: Dials, Talked, Booked for one day. */
import { type ISODate, parseTimestamp, toISODate } from './dates';
import type { CallOutcome } from './schema';

export interface DayStats {
  dials: number;
  talked: number;
  booked: number;
}

/** Outcomes where nobody picked up (or it wasn't them). */
const NOT_TALKED: ReadonlySet<CallOutcome> = new Set(['no_answer', 'voicemail', 'wrong_number']);

export function dayStats(attempts: readonly { at: string; outcome: CallOutcome }[], day: ISODate): DayStats {
  let dials = 0;
  let talked = 0;
  let booked = 0;
  for (const a of attempts) {
    if (toISODate(parseTimestamp(a.at)) !== day) continue;
    dials++;
    if (!NOT_TALKED.has(a.outcome)) talked++;
    if (a.outcome === 'booked') booked++;
  }
  return { dials, talked, booked };
}
