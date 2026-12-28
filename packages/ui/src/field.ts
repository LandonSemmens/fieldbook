/** What the Field tab shows: the one list for the day, worked out from the records (core/day-plan.ts). */
import { formatTime, fromMinutes, type HHMM, type ISODate, toISODate, toMinutes } from '@fieldbook/core/dates';
import { type DayPlan, type PlannedStop, TIGHT_MINUTES, unmarkedBefore } from '@fieldbook/core/day-plan';
import { type TryAgain, tryAgainList, tryAgainNear } from '@fieldbook/core/knock';
import type { Appointment, AppointmentKind } from '@fieldbook/core/schema';
import { dayTotals, type Totals, weekTotals } from '@fieldbook/core/totals';
import type { ChipTone } from './components/Chip';
import type { IconName } from './components/icons';
import type { AppData } from './data';
import { dayPlan } from './field/keep';

export interface DayListRow {
  /** The booking's id, or gap-… for time to knock. */
  id: string;
  leadId: string | null;
  /** The number on its map pin. */
  number: number | null;
  time: string;
  name: string;
  sub: string;
  /** What to know about the time: "Any time 4 to 5, there about 4:10". */
  note: string | null;
  kind: string;
  icon: IconName;
  /** What to look for, like "blue Mazda". */
  hint: string | null;
  held: boolean;
  /** It has an address that isn't on the map. */
  lost: boolean;
  state: string;
  tone: ChipTone;
  /** Behind him already. */
  past: boolean;
}

/** The card at the top: the one thing to do now. */
export type NowCard =
  | { kind: 'leave'; stopId: string; name: string; time: string; inMin: number; driveMin: number }
  /** Nothing says where he is starting from, so there is no time to leave by. */
  | { kind: 'next'; stopId: string; name: string; at: string | null; placed: boolean }
  | { kind: 'late'; stopId: string; name: string; at: string; lateMin: number; moveTo: HHMM }
  | { kind: 'now'; stopId: string; name: string; until: string; overMin: number; then: string | null }
  | { kind: 'done' };

export interface FieldView {
  plan: DayPlan;
  left: number;
  done: number;
  driveMin: number;
  card: NowCard | null;
  rows: DayListRow[];
  /** From earlier days, never marked. */
  unmarked: Appointment[];
}

/** A gap worth knocking in. */
export const GAP_MINUTES = 20;

export const KIND: Record<AppointmentKind, { label: string; icon: IconName }> = {
  visit: { label: 'Visit', icon: 'car' },
  virtual: { label: 'Virtual', icon: 'video' },
  cod: { label: 'COD form to sign', icon: 'sign' },
  opai: { label: 'OPAI form to sign', icon: 'sign' },
};

/** '16:00' -> '4:00'. The list runs in order, so am and pm would only be noise. */
export const clockShort = (t: HHMM) => `${((Number(t.slice(0, 2)) + 11) % 12) + 1}${t.slice(2)}`;
const hour = (t: HHMM) => clockShort(t).replace(':00', '');
const streetOf = (t: TryAgain) => (t.address ?? '').replace(/^\d+\w*\s+/, '');
/** The next five minutes: 4:12 -> 4:15. */
const roundUp = (t: HHMM): HHMM => fromMinutes(Math.min(Math.ceil(toMinutes(t) / 5) * 5, 23 * 60 + 55));

/** Days that have something on them, with how many, soonest first. Today is always in the list. */
export function fieldDays(data: AppData, today: ISODate): { day: ISODate; count: number }[] {
  const counts = new Map<ISODate, number>([[today, 0]]);
  for (const a of data.appointments) {
    if (a.status === 'cancelled' || a.status === 'rescheduled') continue;
    counts.set(a.day, (counts.get(a.day) ?? 0) + 1);
  }
  return [...counts].map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day));
}

export function stateOf(s: PlannedStop, isToday: boolean): [string, ChipTone] {
  if (s.state === 'done') return ['Done', 'spot'];
  if (s.state === 'no_show') return ['No show', 'note'];
  if (s.state === 'tried') return ['Not signed', 'note'];
  if (s.state === 'unmarked') return ['How did it go?', 'check'];
  if (s.state === 'now') return ['Now', 'time'];
  if (s.appointment.kind === 'virtual') return ['Call', 'time'];
  if (s.lateMin > 0) return [`Late ${s.lateMin} min`, 'late'];
  if (!s.time && !s.window) return ['Any time', 'note'];
  if (s.legMin !== null && s.waitMin < TIGHT_MINUTES && s.time && (isToday || s.place > 1)) return ['Tight', 'check'];
  // Nothing to work the drive out from, so nothing is promised.
  if (!s.at || (isToday && s.legMin === null)) return ['Booked', 'note'];
  return [isToday ? 'On time' : 'Fits', 'spot'];
}

/** The driving number on top. A dash when there is somewhere to go but no way to tell how long it takes. */
export function driveStat({ plan }: FieldView): { label: string; value: string } {
  const unknown = plan.driveMin === 0 && plan.stops.some((s) => s.state === 'ahead' && s.appointment.kind !== 'virtual');
  return { label: plan.rough && plan.driveMin ? 'Rough drive' : 'Driving', value: unknown ? '–' : `${plan.driveMin} min` };
}

/** "Any time 4 to 5, there about 4:10", for a stop with no exact time. */
export function timeNote(s: PlannedStop): string | null {
  if (s.state !== 'ahead' && s.state !== 'now') return null;
  const about = s.arrival && s.legMin !== null ? `there about ${clockShort(s.arrival)}` : null;
  if (s.from) return ['Still to sign', about].filter(Boolean).join(', ');
  if (s.time) return null;
  if (s.window) return [`Any time ${hour(s.window.start)} to ${hour(s.window.end)}`, about].filter(Boolean).join(', ');
  return about;
}

export const nameOf = (s: PlannedStop) => s.lead?.name ?? 'Unknown';

/** The one list for a day. Today by default; any other day shows what is on it, without the things that only mean something right now ("Leave by"). */
export function fieldView(data: AppData, now: Date, onDay?: ISODate, known?: DayPlan): FieldView {
  const today = toISODate(now);
  const plan = known ?? dayPlan(data, now, onDay ?? today);
  const tryAgain = tryAgainList(data);

  const rows: DayListRow[] = [];
  plan.stops.forEach((s, i) => {
    const a = s.appointment;
    // Time open before this stop, with doors near it to try.
    if (s.state === 'ahead' && s.arrival && s.at && i > 0 && s.waitMin >= GAP_MINUTES) {
      const near = tryAgainNear(tryAgain, s.at);
      if (near.length)
        rows.push({
          id: `gap-${a.id}`,
          leadId: null,
          number: null,
          time: clockShort(fromMinutes(toMinutes(s.arrival) - (s.legMin ?? 0) - s.waitMin)),
          name: near.length === 1 ? '1 door to try' : `${near.length} doors to try`,
          sub: `${s.waitMin} min open near ${streetOf(near[0]!)}`,
          note: null,
          kind: 'Knock',
          icon: 'knock',
          hint: null,
          held: false,
          lost: false,
          state: 'Gap',
          tone: 'time',
          past: false,
        });
    }
    const past = s.state !== 'ahead' && s.state !== 'now';
    const [state, tone] = stateOf(s, plan.isToday);
    const time = s.time ?? s.window?.start ?? s.arrival;
    rows.push({
      id: a.id,
      leadId: s.lead?.id ?? null,
      number: s.number,
      time: time ? clockShort(time) : '',
      name: nameOf(s),
      sub: a.kind === 'virtual' ? `Phone presentation, ${a.length_min} min` : (a.address ?? s.lead?.address ?? 'No address yet'),
      note: timeNote(s),
      kind: KIND[a.kind].label,
      icon: KIND[a.kind].icon,
      hint: past ? null : (s.lead?.spot_it ?? null),
      held: s.held && !past,
      lost: !past && a.kind !== 'virtual' && !s.at,
      state,
      tone,
      past,
    });
  });

  return { plan, left: plan.left, done: plan.done, driveMin: plan.driveMin, card: cardOf(plan), rows, unmarked: plan.isToday ? unmarkedBefore(data.appointments, today) : [] };
}

function cardOf(plan: DayPlan): NowCard | null {
  if (!plan.isToday || !plan.stops.length) return null;
  const { current, next, leaveBy } = plan;
  if (current) {
    const begins = current.time ?? current.window?.end ?? '00:00';
    return {
      kind: 'now',
      stopId: current.id,
      name: nameOf(current),
      until: formatTime(fromMinutes(Math.min(toMinutes(begins) + current.appointment.length_min, 24 * 60 - 1))),
      overMin: plan.overMin,
      then: next && leaveBy && next.lateMin > 0 ? `${nameOf(next)} is next. You’d be ${next.lateMin} min late.` : next && leaveBy ? `Leave by ${formatTime(leaveBy.time)} for ${nameOf(next)}, ${next.legMin} min drive.` : null,
    };
  }
  if (next && leaveBy) {
    const target = next.time ?? next.window?.end;
    if (next.lateMin > 0 && target && next.arrival) return { kind: 'late', stopId: next.id, name: nameOf(next), at: formatTime(target), lateMin: next.lateMin, moveTo: roundUp(next.arrival) };
    return { kind: 'leave', stopId: next.id, name: nameOf(next), time: formatTime(leaveBy.time), inMin: leaveBy.inMin, driveMin: next.legMin ?? 0 };
  }
  if (next) return { kind: 'next', stopId: next.id, name: nameOf(next), at: next.time ? formatTime(next.time) : timeNote(next), placed: next.at !== null };
  return plan.stops.every((s) => s.state === 'done' || s.state === 'no_show' || s.state === 'tried') ? { kind: 'done' } : null;
}

// ---------------------------------------------------------------- totals

const TOTAL_ROWS: [keyof Totals, string][] = [
  ['met', 'Met'],
  ['closed', 'Closed'],
  ['adp', 'Accidental death policies'],
  ['dc', 'Discount cards'],
  ['wk', 'Will kits'],
  ['refs', 'Referrals'],
  ['codSigned', 'COD signed'],
  ['opaiSigned', 'OPAI signed'],
  ['bb', 'Sales (bb)'],
];

export interface TotalsView {
  line: string;
  rows: { label: string; day: string; week: string }[];
}

const money = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

/** The day and its week, Monday to Sunday, from what he marked. */
export function totalsView(data: AppData, day: ISODate): TotalsView {
  const d = dayTotals(data.sales, data.visits, day);
  const w = weekTotals(data.sales, data.visits, day).total;
  return {
    line: `${d.met} met, ${d.closed} closed${d.bb ? `, ${money(d.bb)} bb` : ''}`,
    rows: TOTAL_ROWS.map(([k, label]) => ({ label, day: money(d[k]), week: money(w[k]) })),
  };
}
