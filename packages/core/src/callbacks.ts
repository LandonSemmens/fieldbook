/**
 * The Call Clinic list holds only callbacks: the ones due today (and any
 * overdue), then the ones later this week. Same order as the approved board:
 * today's by time, then overdue, oldest first.
 */
import { clockOf, endOfWeek, type ISODate, toISODate } from './dates';
import type { CallbackStatus } from './schema';

export interface CallbackLike {
  id: string;
  lead_id: string;
  due_date: ISODate;
  due_time: string | null;
  status: CallbackStatus;
}

/**
 * - today:   due today, time not reached yet (or no time).
 * - late:    due today and its time has passed.
 * - overdue: due on an earlier day and still open.
 */
export type DueState = 'today' | 'late' | 'overdue';

export interface DueCallback<T> {
  callback: T;
  state: DueState;
}

export interface CallbackList<T> {
  due: DueCallback<T>[];
  /** Later this week. */
  later: T[];
  /** After this week: still upcoming, so a callback he set for next Tuesday is not lost from view. */
  beyond: T[];
}

export function dueState(cb: CallbackLike, now: Date): DueState | null {
  if (cb.status !== 'open') return null;
  const today = toISODate(now);
  if (cb.due_date < today) return 'overdue';
  if (cb.due_date > today) return null;
  return cb.due_time && cb.due_time < clockOf(now) ? 'late' : 'today';
}

/** True when the callback belongs in "Callbacks due". */
export function isCallbackDue(cb: CallbackLike, now: Date): boolean {
  return dueState(cb, now) !== null;
}

const byTime = (a: CallbackLike, b: CallbackLike) => {
  // Timed callbacks first, in time order; untimed ones after.
  if (a.due_time && b.due_time) return a.due_time.localeCompare(b.due_time);
  if (a.due_time) return -1;
  if (b.due_time) return 1;
  return 0;
};

export function callbackList<T extends CallbackLike>(callbacks: readonly T[], now: Date): CallbackList<T> {
  const today = toISODate(now);
  const weekEnd = endOfWeek(today);
  const dueToday: DueCallback<T>[] = [];
  const overdue: DueCallback<T>[] = [];
  const later: T[] = [];
  const beyond: T[] = [];
  for (const cb of callbacks) {
    const state = dueState(cb, now);
    if (state === 'overdue') overdue.push({ callback: cb, state });
    else if (state) dueToday.push({ callback: cb, state });
    else if (cb.status === 'open' && cb.due_date > today) (cb.due_date <= weekEnd ? later : beyond).push(cb);
  }
  dueToday.sort((a, b) => byTime(a.callback, b.callback));
  overdue.sort((a, b) => a.callback.due_date.localeCompare(b.callback.due_date) || byTime(a.callback, b.callback));
  later.sort((a, b) => a.due_date.localeCompare(b.due_date) || byTime(a, b));
  beyond.sort((a, b) => a.due_date.localeCompare(b.due_date) || byTime(a, b));
  return { due: [...dueToday, ...overdue], later, beyond };
}

/**
 * Callbacks he can actually make: nobody marked Do not call or Do not contact
 * (their visit stays, the phone does not ring), nobody hidden. A callback for
 * someone we no longer know is kept, so it is never silently lost.
 */
export function callableCallbacks<T extends CallbackLike>(
  callbacks: readonly T[],
  leads: ReadonlyMap<string, { do_not_call?: number | null; do_not_contact?: number | null; archived_at?: string | null }>,
): T[] {
  return callbacks.filter((cb) => {
    const lead = leads.get(cb.lead_id);
    return !lead || !(lead.do_not_call || lead.do_not_contact || lead.archived_at);
  });
}
