/**
 * The calling-hours check: a call very early or very late asks once more
 * before it dials. Time is the phone's own clock, like everything else.
 * Calling someone marked Do not call or Do not contact is handled elsewhere
 * (the call is not offered); this is only about the hour.
 */
import { clockOf } from './dates';

export interface CallHours {
  guard: boolean;
  noCallBefore: string;
  noCallAfter: string;
}

export interface HoursCheck {
  ok: boolean;
  /** "It is 9:40 pm. You asked to be warned about calls after 9 pm." */
  words: string;
}

const twelve = (t: string) => {
  const [h, m] = t.split(':').map(Number) as [number, number];
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};

export function checkCallHours(now: Date, hours: CallHours): HoursCheck {
  if (!hours.guard) return { ok: true, words: '' };
  const t = clockOf(now);
  if (t < hours.noCallBefore) return { ok: false, words: `It is ${twelve(t)}. Calls before ${twelve(hours.noCallBefore)} are held back.` };
  if (t >= hours.noCallAfter) return { ok: false, words: `It is ${twelve(t)}. Calls after ${twelve(hours.noCallAfter)} are held back.` };
  return { ok: true, words: '' };
}
