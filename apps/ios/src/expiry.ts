/**
 * SideStore apps stop opening after 7 days unless they are refreshed. The phone knows the day (FieldbookLive.signedUntil),
 * so Fieldbook leaves two reminders on it: the day before, and a last one three hours ahead. Each refresh moves them.
 */
import { formatDay, formatTime, clockOf, toISODate } from '@fieldbook/core/dates';

/** Outside the range the virtual and callback reminders use (core/reminders.ts), so neither clears the other's. */
export const EXPIRY_IDS = [1_300_000_001, 1_300_000_002] as const;
const HOUR = 3_600_000;

export interface Notice {
  id: number;
  at: Date;
  title: string;
  body: string;
}

export function expiryReminders(signedUntil: number | undefined, now: Date): Notice[] {
  if (!signedUntil || !Number.isFinite(signedUntil) || signedUntil <= now.getTime()) return [];
  const until = new Date(signedUntil);
  // The day before at 6 in the evening: he is home, on his own Wi-Fi.
  const evening = new Date(until.getFullYear(), until.getMonth(), until.getDate() - 1, 18);
  const body = `Fieldbook stops opening ${formatDay(toISODate(until))} at ${formatTime(clockOf(until))}. Open SideStore and press Refresh. Your clients are safe either way.`;
  return [
    { id: EXPIRY_IDS[0], at: evening, title: 'Refresh Fieldbook tonight', body },
    { id: EXPIRY_IDS[1], at: new Date(until.getTime() - 3 * HOUR), title: 'Refresh Fieldbook now', body },
  ].filter((n) => n.at > now);
}
/** Close enough to say so inside the app. */
export const soon = (signedUntil: number | undefined, now: Date): boolean => Boolean(signedUntil && signedUntil > now.getTime() && signedUntil - now.getTime() < 36 * HOUR);

let until: number | undefined;
/** When this install stops opening, once the phone has said. */
export const signedUntilNow = () => until;

/** Every time he opens the app or comes back to it: the reminders follow the last refresh. */
export function watchExpiry(phone: { status(): Promise<{ signedUntil?: number }>; allowed(ask: boolean): Promise<boolean>; cancel(ids: readonly number[]): Promise<void>; schedule(items: readonly Notice[]): Promise<void> }): void {
  let last = '';
  const look = async () => {
    until = (await phone.status()).signedUntil;
    const plan = expiryReminders(until, new Date());
    const key = plan.map((n) => n.at.getTime()).join();
    if (key === last) return;
    // Asked for only once there is something close to say. Before that, only if he already allows reminders.
    if (!(await phone.allowed(soon(until, new Date())))) return;
    await phone.cancel(EXPIRY_IDS);
    if (plan.length) await phone.schedule(plan);
    last = key;
  };
  const quietly = () => void look().catch(() => {});
  setTimeout(quietly, 3000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && quietly());
}
