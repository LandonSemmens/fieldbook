/**
 * The morning line: what today holds, in one sentence (stops, callbacks,
 * virtual calls, forms to sign, check-ins), and the reminder that says the
 * same at the hour he chose. Counts only, no names, so it is safe on a locked
 * screen. It is shown on Today and sent as a reminder; nothing else.
 */
import { addDays, atTime, clockOf, type ISODate, toISODate } from './dates';
import { callableCallbacks, callbackList } from './callbacks';
import { checkinList } from './checkin';
import { isForm } from './booking';
import { type PlannedReminder, reminderId } from './reminders';
import type { Appointment, Callback, Lead } from './schema';

export interface Briefing {
  day: ISODate;
  stops: number;
  callbacks: number;
  virtuals: number;
  forms: number;
  checkins: number;
  /** Everything is zero. */
  empty: boolean;
  /** "6 stops, 3 callbacks, 1 virtual, 1 form to sign, 2 check-ins". */
  line: string;
}

type Appt = Pick<Appointment, 'kind' | 'status' | 'day' | 'lead_id'>;
type CallbackRow = Pick<Callback, 'id' | 'lead_id' | 'due_date' | 'due_time' | 'status'>;
type LeadRow = Pick<Lead, 'id' | 'last_met_at' | 'checkin_later_until' | 'do_not_contact' | 'do_not_call' | 'archived_at'>;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The day's numbers. Callbacks: due that day or earlier and still open, only
 * people he can call. Forms: waiting on that day or before (one from an earlier
 * day still waits). Check-ins: due on that day, by his "days early" choice.
 */
export function briefing(
  day: ISODate,
  appointments: readonly Appt[],
  callbacks: readonly CallbackRow[],
  leads: readonly LeadRow[],
  checkinDays = 0,
): Briefing {
  const byId = new Map(leads.map((l) => [l.id, l]));
  let stops = 0;
  let virtuals = 0;
  let forms = 0;
  for (const a of appointments) {
    if (a.status !== 'booked') continue;
    if (isForm(a.kind)) {
      if (a.day <= day) forms++;
    } else if (a.day === day) {
      if (a.kind === 'virtual') virtuals++;
      else stops++;
    }
  }
  // Noon on that day, so "due today" and "overdue" are worked out for that day, not for the moment it is asked.
  const asOf = atTime(day, '12:00');
  const cb = callbackList(callableCallbacks(callbacks, byId), asOf).due.length;
  const checkins = checkinList(leads, day, checkinDays).due.length;
  const parts = [
    stops && plural(stops, 'stop'),
    cb && plural(cb, 'callback'),
    virtuals && plural(virtuals, 'virtual'),
    forms && `${plural(forms, 'form')} to sign`,
    checkins && plural(checkins, 'check-in'),
  ].filter(Boolean) as string[];
  return { day, stops, callbacks: cb, virtuals, forms, checkins, empty: parts.length === 0, line: parts.length ? parts.join(', ') : 'Nothing booked' };
}

/**
 * Whether the line shows on Today: today's list, before anything is marked
 * done, in the first part of the day, and he hasn't turned it off.
 */
export function showBriefing(opts: { on: boolean; isToday: boolean; marked: number; now: Date }): boolean {
  if (!opts.on || !opts.isToday || opts.marked > 0) return false;
  return clockOf(opts.now) < '17:00';
}

/**
 * The reminders for the next two mornings. The numbers are the ones known now;
 * the phone sets these again each time the app opens, so they follow changes.
 * A moved briefing time or changed numbers give a new key, so the old one goes.
 */
export function briefingPlan(
  appointments: readonly Appt[],
  callbacks: readonly CallbackRow[],
  leads: readonly LeadRow[],
  now: Date,
  opts: { on: boolean; at: string; checkinDays?: number },
): PlannedReminder[] {
  if (!opts.on) return [];
  const out: PlannedReminder[] = [];
  for (const day of [toISODate(now), addDays(toISODate(now), 1)]) {
    const at = atTime(day, opts.at);
    if (at <= now) continue;
    const b = briefing(day, appointments, callbacks, leads, opts.checkinDays ?? 0);
    const key = `briefing:${day}:${opts.at}:${b.line}`;
    out.push({
      key,
      id: reminderId(key),
      at,
      title: 'Your day',
      body: b.empty ? 'Nothing booked yet. Open Fieldbook to plan it.' : b.line,
      appointmentId: day,
      when: 'now',
    });
  }
  return out;
}
