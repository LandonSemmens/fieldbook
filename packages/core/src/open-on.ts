/** Which page the app opens on when he lets it decide: a visit that is near, his calling hours, then whatever is left today. */
import { type HHMM, toISODate, toMinutes } from './dates';
import type { Appointment } from './schema';

export interface CallingHours {
  /** 0 is Sunday. Empty: he has no set hours. */
  days: number[];
  start: HHMM;
  end: HHMM;
}

/** From this long before a visit until it would be over. */
const NEAR_MINUTES = 90;

export function openOn(hours: CallingHours, appts: readonly Pick<Appointment, 'day' | 'status' | 'kind' | 'exact_time' | 'slot' | 'length_min'>[], now: Date, device: 'phone' | 'desktop'): 'calls' | 'field' {
  const today = toISODate(now);
  const at = now.getHours() * 60 + now.getMinutes();
  const calling = hours.days.includes(now.getDay()) && at >= toMinutes(hours.start) && at < toMinutes(hours.end);
  const visits = appts.filter((a) => a.day === today && a.status === 'booked' && a.kind !== 'virtual');
  const near = visits.some((a) => {
    const t = a.exact_time ?? a.slot;
    return t !== null && at >= toMinutes(t) - NEAR_MINUTES && at <= toMinutes(t) + a.length_min;
  });
  // The PC sits where he calls from. The phone is with him on the road.
  if (device === 'desktop') return calling || !near ? 'calls' : 'field';
  if (near) return 'field';
  return calling || !visits.length ? 'calls' : 'field';
}
