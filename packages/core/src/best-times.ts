/**
 * Which days and times end in a sale, and which in a no-show. Only visits that
 * were booked for a time and then happened (or didn't) count. With few visits
 * a share means nothing, so a row says "too few to say" until it has enough.
 */
import { addDays, formatTime, fromMinutes, type ISODate, toMinutes, weekday } from './dates';
import type { Appointment, Sale, Visit } from './schema';

/** Under this many, a day or a time is not compared with the others. */
export const ENOUGH = 8;
/** Under this many in all, nothing is called best. */
export const ENOUGH_IN_ALL = 20;
const DAYS_BACK = 365;

export interface TimeRow {
  id: string;
  label: string;
  visits: number;
  sold: number;
  noShow: number;
  /** Whole percents. Null when there are too few to say. */
  soldPct: number | null;
  noShowPct: number | null;
}
export interface BestTimes {
  visits: number;
  days: TimeRow[];
  times: TimeRow[];
  /** One plain sentence, or two. */
  say: string;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function row(id: string, label: string, all: readonly { sold: boolean; noShow: boolean }[]): TimeRow {
  const visits = all.length;
  const sold = all.filter((v) => v.sold).length;
  const noShow = all.filter((v) => v.noShow).length;
  const pct = (n: number) => (visits >= ENOUGH ? Math.round((n / visits) * 100) : null);
  return { id, label, visits, sold, noShow, soldPct: pct(sold), noShowPct: pct(noShow) };
}

export function bestTimes(appointments: readonly Appointment[], visits: readonly Visit[], sales: readonly Sale[], today: ISODate): BestTimes {
  const byAppt = new Map(visits.filter((v) => v.appointment_id).map((v) => [v.appointment_id!, v]));
  const soldVisits = new Set(sales.filter((s) => s.kind === 'new' && s.visit_id).map((s) => s.visit_id!));
  const from = addDays(today, -DAYS_BACK);
  const seen = appointments.flatMap((a) => {
    // A form to sign is not a sales visit. A knock he sat down on had no slot, so it says nothing about booking times.
    if (a.day > today || a.day < from || (a.kind !== 'visit' && a.kind !== 'virtual') || !a.slot) return [];
    const v = byAppt.get(a.id);
    const noShow = a.status === 'no_show' || v?.outcome === 'no_show';
    if (!v && !noShow) return [];
    if (v?.outcome === 'reschedule') return [];
    return [{ day: weekday(a.day), hour: Math.floor(toMinutes(a.exact_time ?? a.slot) / 60), sold: Boolean(v && (v.outcome === 'closed' || soldVisits.has(v.id))), noShow }];
  });
  const days = [1, 2, 3, 4, 5, 6, 0].map((d) => row(`d${d}`, DAY_NAMES[d]!, seen.filter((s) => s.day === d))).filter((r) => r.visits);
  const hours = [...new Set(seen.map((s) => s.hour))].sort((a, b) => a - b);
  const times = hours.map((h) => row(`h${h}`, `${formatTime(fromMinutes(h * 60))} to ${formatTime(fromMinutes((h + 1) * 60))}`, seen.filter((s) => s.hour === h)));
  return { visits: seen.length, days, times, say: sentence(seen.length, days, times) };
}

function sentence(total: number, days: readonly TimeRow[], times: readonly TimeRow[]): string {
  if (total === 0) return 'Nothing to go on yet. Once visits have an outcome, the days and times that work best show here.';
  if (total < ENOUGH_IN_ALL) return `Only ${total} ${total === 1 ? 'visit' : 'visits'} so far. That is too few to say which days or times are better. About ${ENOUGH_IN_ALL} is a start.`;
  const rows = [...days, ...times].filter((r) => r.soldPct !== null);
  const top = [...rows].sort((a, b) => b.soldPct! - a.soldPct! || b.visits - a.visits)[0];
  const worst = [...rows].sort((a, b) => b.noShowPct! - a.noShowPct! || b.visits - a.visits)[0];
  if (!top || rows.length < 2) return `${total} visits, but no two days or times with at least ${ENOUGH} each, so there is nothing fair to compare yet.`;
  const said = [`${top.label} has the most sales for its visits so far: ${top.sold} of ${top.visits}.`];
  if (worst && worst.noShow > 0) said.push(`${worst.label} has the most no-shows: ${worst.noShow} of ${worst.visits}.`);
  said.push('It is what happened, not a promise.');
  return said.join(' ');
}
