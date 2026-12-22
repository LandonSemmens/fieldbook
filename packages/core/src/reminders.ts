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
import type { Appointment, Lead } from './schema';
import { REMIND_MINUTES_BEFORE, startsAt, virtualReminders } from './virtual';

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
): PlannedReminder[] {
  const out: PlannedReminder[] = [];
  for (const a of appointments) {
    if (a.kind !== 'virtual' || a.status !== 'booked') continue;
    const lead = leadsById.get(a.lead_id);
    if (lead?.do_not_call || lead?.do_not_contact) continue;
    const start = startsAt(a);
    if (!start) continue;
    const name = lead?.name ?? 'Your virtual call';
    const time = formatTime(`${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}`);
    for (const at of virtualReminders(a, now)) {
      const before = at.getTime() < start.getTime();
      const key = `virtual:${a.id}:${at.getTime()}`;
      out.push({
        key,
        id: reminderId(key),
        at,
        title: before ? `Virtual in ${REMIND_MINUTES_BEFORE} minutes` : 'Virtual call now',
        body: before ? `${name} at ${time}` : `Call ${name.split(/\s+/)[0]} now`,
        appointmentId: a.id,
        when: before ? 'before' : 'now',
      });
    }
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
