/**
 * What each key under "No time picked?" does next (the status line on the
 * approved board). Keys 1 to 5: no answer, voicemail, callback, not interested,
 * wrong number. Pure: the clock comes in.
 */
import { addDays, clockOf, dayShort, formatTime, type HHMM, type ISODate, toISODate, weekday } from './dates';
import type { CallOutcome } from './schema';

export interface OutcomeKey {
  key: '1' | '2' | '3' | '4' | '5';
  outcome: Extract<CallOutcome, 'no_answer' | 'voicemail' | 'callback' | 'not_interested' | 'wrong_number'>;
  label: string;
}

export const OUTCOME_KEYS: readonly OutcomeKey[] = [
  { key: '1', outcome: 'no_answer', label: 'No answer' },
  { key: '2', outcome: 'voicemail', label: 'Voicemail' },
  { key: '3', outcome: 'callback', label: 'Callback' },
  { key: '4', outcome: 'not_interested', label: 'Not interested' },
  { key: '5', outcome: 'wrong_number', label: 'Wrong number' },
];

/** The next day he calls: never a Sunday. */
export function callDayAfter(day: ISODate, days: number): ISODate {
  let d = addDays(day, days);
  if (weekday(d) === 0) d = addDays(d, 1);
  return d;
}

export interface NextTry {
  date: ISODate;
  time: HHMM;
}

/**
 * No answer: try again tomorrow at the same time. Voicemail: two days later,
 * same time. "Same time" is the time the callback was set for, or the time he
 * just called when there was none.
 */
export function nextTry(outcome: 'no_answer' | 'voicemail', now: Date, dueTime?: HHMM | null): NextTry {
  const today = toISODate(now);
  return { date: callDayAfter(today, outcome === 'no_answer' ? 1 : 2), time: dueTime || clockOf(now) };
}

/** The line shown once a key is chosen, in his words. `known` is false for a blank card that saves nothing. */
export function outcomeStatus(outcome: OutcomeKey['outcome'], now: Date, known: boolean, dueTime?: HHMM | null): string {
  switch (outcome) {
    case 'no_answer':
    case 'voicemail': {
      if (!known) return 'Nothing saved. They were never booked or asked for a callback.';
      const t = nextTry(outcome, now, dueTime);
      const day = t.date === callDayAfter(toISODate(now), 1) && outcome === 'no_answer' ? 'tomorrow' : dayShort(t.date);
      return outcome === 'no_answer'
        ? `Trying again ${day}, same time (${formatTime(t.time)})`
        : `Voicemail logged. Next try ${day}, ${formatTime(t.time)}`;
    }
    case 'callback':
      return 'Pick a day for the callback';
    case 'not_interested':
      return known ? 'Off the list. Sponsor kept' : 'Nothing saved';
    case 'wrong_number':
      return known ? 'Number flagged. Kept for a door knock' : 'Nothing saved';
  }
}
