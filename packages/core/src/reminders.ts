/**
 * Reminders for virtual calls: 10 minutes before and at the time (PLAN.md).
 *
 * Under SideStore there is no push, so the phone schedules these itself. That
 * part cannot be proven from the PC. What can be: which reminders should exist
 * (reminderPlan) and what to change on the device to match (syncReminders),
 * both tested here against a stand-in device. The real device is one small
 * file in the iPhone shell (apps/ios/src/reminders.ts) that only translates.
 *
 * iPhone allows 64 waiting reminders per app, so only the nearest are
 * scheduled and the rest are filled in each time the app opens.
 */
import { formatTime } from './dates';
import type { Appointment, Callback, Lead } from './schema';
import { atTime } from './dates';
import { REMIND_MINUTES_BEFORE, startsAt, virtualReminders } from './virtual';

/** What he wants reminders for. Today's behavior: virtuals only, 10 minutes ahead. */
export interface ReminderOptions {
  minutes: number;
  virtuals: boolean;
  callbacks: boolean;
  visits: boolean;
  /** A PIN is on: the reminder says a client, not who. */
  hideNames?: boolean;
  /** Open callbacks with a time. Only used when `callbacks` is on. */
  callbackRows?: readonly Pick<Callback, 'id' | 'lead_id' | 'status' | 'due_date' | 'due_time'>[];
}
export const DEFAULT_REMINDER_OPTIONS: ReminderOptions = { minutes: REMIND_MINUTES_BEFORE, virtuals: true, callbacks: false, visits: false };

export const MAX_WAITING_REMINDERS = 64;
/** Left for the other kinds (callbacks, 1-year check-ins), so virtuals never use all 64. */
export const VIRTUAL_REMINDER_BUDGET = 40;

export interface PlannedReminder {
  /** Same appointment, same minute, same key. A moved virtual gets a new one. */
  key: string;
  /** Whole number the device needs. Always in OUR_ID_RANGE. */
  id: number;
  at: Date;
  title: string;
  body: string;
  /** The booking or callback it is for. */
  appointmentId: string;
  when: 'before' | 'now';
}

/** Ids this app owns, so syncing never touches a reminder some other part of the app set. */
export const OUR_ID_RANGE = { min: 1_000_000_000, max: 1_199_999_999 } as const;
export const isOurReminderId = (id: number) => id >= OUR_ID_RANGE.min && id <= OUR_ID_RANGE.max;

/** FNV-1a, folded into OUR_ID_RANGE. The same key always gives the same id. */
export function reminderId(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return OUR_ID_RANGE.min + (h % (OUR_ID_RANGE.max - OUR_ID_RANGE.min + 1));
}

type ApptLike = Pick<Appointment, 'id' | 'lead_id' | 'kind' | 'status' | 'day' | 'exact_time' | 'slot' | 'length_min'>;

/**
 * Every reminder that should be waiting right now, soonest first, at most
 * `limit`. Only booked virtuals that have not started; someone marked Do not
 * call has none (the phone call will not happen).
 */
export function reminderPlan(
  appointments: readonly ApptLike[],
  leadsById: ReadonlyMap<string, Pick<Lead, 'name' | 'do_not_call' | 'do_not_contact'>>,
  now: Date,
  limit = VIRTUAL_REMINDER_BUDGET,
  options: ReminderOptions = DEFAULT_REMINDER_OPTIONS,
): PlannedReminder[] {
  const out: PlannedReminder[] = [];
  const minutes = options.minutes;
  const ahead = minutes === 1 ? '1 minute' : `${minutes} minutes`;
  for (const a of appointments) {
    const isVirtual = a.kind === 'virtual';
    if (a.status !== 'booked' || !(isVirtual ? options.virtuals : options.visits && a.kind === 'visit')) continue;
    const lead = leadsById.get(a.lead_id);
    if (lead?.do_not_call || lead?.do_not_contact) continue;
    const start = startsAt(a);
    if (!start) continue;
    const name = options.hideNames ? 'A client' : (lead?.name ?? 'Your virtual call');
    const time = formatTime(`${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`);
    // A visit is not a phone call: it has one reminder, ahead of the time (or at it, with 0 minutes).
    const times = isVirtual ? virtualReminders(a, now, minutes) : [new Date(start.getTime() - minutes * 60_000)].filter((d) => d > now);
    for (const at of times) {
      const before = at.getTime() < start.getTime();
      const key = `${isVirtual ? 'virtual' : 'visit'}:${a.id}:${at.getTime()}${options.hideNames ? ':private' : ''}`;
      out.push({
        key,
        id: reminderId(key),
        at,
        title: isVirtual ? (before ? `Virtual in ${ahead}` : 'Virtual call now') : before ? `Visit in ${ahead}` : 'Visit now',
        body: isVirtual ? (before ? `${name} at ${time}` : options.hideNames ? 'Open Fieldbook to call' : `Call ${name.split(/\s+/)[0]} now`) : `${name} at ${time}`,
        appointmentId: a.id,
        when: before ? 'before' : 'now',
      });
    }
  }
  if (options.callbacks)
    for (const c of options.callbackRows ?? []) {
      if (c.status !== 'open' || !c.due_time) continue;
      const lead = leadsById.get(c.lead_id);
      if (lead?.do_not_call || lead?.do_not_contact) continue;
      const due = atTime(c.due_date, c.due_time);
      const at = new Date(due.getTime() - minutes * 60_000);
      if (at <= now) continue;
      const key = `callback:${c.id}:${at.getTime()}${options.hideNames ? ':private' : ''}`;
      const who = options.hideNames ? 'A client' : (lead?.name ?? 'A callback');
      const first = options.hideNames ? 'them' : (lead?.name ?? 'them').split(/\s+/)[0];
      out.push({ key, id: reminderId(key), at, title: minutes > 0 ? `Call back in ${ahead}` : 'Call back now', body: `${who} at ${formatTime(c.due_time)}${minutes > 0 ? '' : `: call ${first}`}`, appointmentId: c.id, when: minutes > 0 ? 'before' : 'now' });
    }
  return out.sort((x, y) => x.at.getTime() - y.at.getTime()).slice(0, Math.max(0, limit));
}

/** What the phone (or the PC) has to be able to do. The iPhone shell wraps LocalNotifications; the PC wraps timers. */
export interface ReminderDevice {
  /** Ids of everything waiting on the device, ours or not. */
  pending(): Promise<number[]>;
  schedule(items: readonly { id: number; at: Date; title: string; body: string }[]): Promise<void>;
  cancel(ids: readonly number[]): Promise<void>;
}

export interface SyncResult {
  scheduled: number;
  cancelled: number;
  kept: number;
}

/**
 * Makes the device match the plan: cancels our waiting reminders that are no
 * longer wanted (the virtual moved, was cancelled, or is over), schedules the
 * new ones, and leaves everything else alone. Safe to run every time the app
 * opens and after every change.
 */
export async function syncReminders(device: ReminderDevice, plan: readonly PlannedReminder[]): Promise<SyncResult> {
  const waiting = new Set((await device.pending()).filter(isOurReminderId));
  const wanted = new Map(plan.map((p) => [p.id, p]));
  const stale = [...waiting].filter((id) => !wanted.has(id));
  const fresh = plan.filter((p) => !waiting.has(p.id));
  if (stale.length) await device.cancel(stale);
  if (fresh.length) await device.schedule(fresh.map(({ id, at, title, body }) => ({ id, at, title, body })));
  return { scheduled: fresh.length, cancelled: stale.length, kept: plan.length - fresh.length };
}
