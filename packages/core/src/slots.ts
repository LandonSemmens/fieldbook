/**
 * Booking slots, exactly like his paper sheet, as a schedule he can change in
 * Settings. The defaults are his paper:
 *  - Weekdays (Mon-Fri): 12-3 as one slot, then hourly 3-4 ... 8-9 pm.
 *  - Saturday: hourly 8-9 am ... 3-4 pm (closes at 4).
 *  - Sunday: no slots.
 *  - Every slot has 3 seats (he double- and triple-books on purpose).
 * A slot's key is its start time ('12:00', '15:00', ...); appointments.slot stores it.
 *
 * Those are the usual times. He can book any other time on any day too, Sunday
 * included: it gets an hour slot of its own ('09:00' on a weekday is 9-10 am),
 * which shows on the board and the printed sheet only when someone is in it.
 *
 * Every function takes the schedule last and uses the defaults when it is left
 * out. Changing the schedule never moves or hides a booking: one that no longer
 * sits in a usual slot shows in an hour of its own, like any odd time.
 */
import { addDays, fromMinutes, type HHMM, type ISODate, isHHMM, toMinutes, weekday } from './dates';
import type { AppointmentStatus } from './schema';

export const SEATS_PER_SLOT = 3;
/** Most seats a slot can have. The board and the sheet are laid out for this many. */
export const MOST_SEATS = 6;

/** One usual slot, as he sets it. */
export interface SlotRange {
  start: HHMM;
  end: HHMM;
}

export interface Schedule {
  /** The days he books on: 0 is Sunday, 6 is Saturday. */
  days: readonly number[];
  /** Mon to Fri. */
  weekday: readonly SlotRange[];
  /** Saturday and Sunday. */
  weekend: readonly SlotRange[];
  /** Single days with hours of their own. They win over the usual ones, and make any day a booking day. */
  dayHours?: Readonly<Record<ISODate, readonly SlotRange[]>>;
  /** People who can book the same slot. */
  seats: number;
  /** How long a visit is, until he says otherwise. */
  visitMinutes: number;
  /** Rows a slot has on the printed sheet, at least. */
  blankRows: number;
}

const hourly = (from: number, to: number): SlotRange[] =>
  Array.from({ length: to - from }, (_, i) => ({ start: fromMinutes((from + i) * 60), end: fromMinutes((from + i + 1) * 60) }));

export const DEFAULT_SCHEDULE: Schedule = {
  days: [1, 2, 3, 4, 5, 6],
  weekday: [{ start: '12:00', end: '15:00' }, ...hourly(15, 21)],
  weekend: hourly(8, 16),
  seats: SEATS_PER_SLOT,
  visitMinutes: 45,
  blankRows: 2,
};

export interface Slot {
  key: HHMM;
  start: HHMM;
  end: HHMM;
  /** Board label: '12–3', '5–6' on weekdays; '8–9 am', '11 am–12 pm' on Saturday. */
  label: string;
  /** Printed-sheet label: '12pm-3pm', '8am-9am'. */
  printLabel: string;
}

const hourOf = (t: HHMM) => Math.floor(toMinutes(t) / 60);
const minOf = (t: HHMM) => toMinutes(t) % 60;
const h12 = (h: number) => (h % 12 === 0 ? 12 : h % 12);
const ap = (h: number) => (h < 12 ? 'am' : 'pm');
/** '5', or '5:30' when it is not on the hour. */
const clock = (t: HHMM) => `${h12(hourOf(t))}${minOf(t) ? `:${String(minOf(t)).padStart(2, '0')}` : ''}`;

/** `compact`: weekday style, where an afternoon slot is just '5–6' (pm is understood). */
function makeSlot(r: SlotRange, compact: boolean): Slot {
  const [sh, eh] = [hourOf(r.start), hourOf(r.end)];
  let label: string;
  if (compact && sh >= 12) label = `${clock(r.start)}–${clock(r.end)}`;
  else if (ap(sh) === ap(eh)) label = `${clock(r.start)}–${clock(r.end)} ${ap(eh)}`;
  else label = `${clock(r.start)} ${ap(sh)}–${clock(r.end)} ${ap(eh)}`;
  return { key: r.start, start: r.start, end: r.end, label, printLabel: `${clock(r.start)}${ap(sh)}-${clock(r.end)}${ap(eh)}` };
}

/** The hour outside the usual slots that a time falls in. Its label always says am or pm. */
function hourSlot(h: number): Slot {
  if (h < 23) return makeSlot({ start: fromMinutes(h * 60), end: fromMinutes((h + 1) * 60) }, false);
  return { key: '23:00', start: '23:00', end: '23:59', label: '11 pm–12 am', printLabel: '11pm-12am' };
}

/** A booking whose slot is not a usual one now (he changed his hours): it shows in an hour of its own, starting where it started. */
function ownSlot(key: HHMM): Slot {
  const end = Math.min(toMinutes(key) + 60, 23 * 60 + 59);
  return makeSlot({ start: key, end: fromMinutes(end) }, false);
}

/** Saturday or Sunday: the days that go by the weekend hours. */
export const isWeekend = (day: ISODate): boolean => weekday(day) === 0 || weekday(day) === 6;

const built = new WeakMap<Schedule, { weekday: readonly Slot[]; weekend: readonly Slot[]; days: ReadonlyMap<ISODate, readonly Slot[]> }>();
function slotSets(s: Schedule) {
  let sets = built.get(s);
  if (!sets) {
    const make = (list: readonly SlotRange[], compact: boolean) => [...list].sort((a, b) => a.start.localeCompare(b.start)).map((r) => makeSlot(r, compact));
    const days = new Map(Object.entries(s.dayHours ?? {}).map(([d, list]) => [d, make(list, !isWeekend(d))]));
    sets = { weekday: make(s.weekday, true), weekend: make(s.weekend, false), days };
    built.set(s, sets);
  }
  return sets;
}

export function slotsForDay(day: ISODate, schedule: Schedule = DEFAULT_SCHEDULE): readonly Slot[] {
  const sets = slotSets(schedule);
  const own = sets.days.get(day);
  if (own) return own;
  if (!schedule.days.includes(weekday(day))) return [];
  return isWeekend(day) ? sets.weekend : sets.weekday;
}

/** The hours a day's sheet shows. A day with none shows the weekday ones, like the blank paper. */
export function hoursOn(day: ISODate, schedule: Schedule = DEFAULT_SCHEDULE): SlotRange[] {
  const slots = slotsForDay(day, schedule);
  return (slots.length ? slots : slotSets(schedule).weekday).map(({ start, end }) => ({ start, end }));
}

export function isBookingDay(day: ISODate, schedule: Schedule = DEFAULT_SCHEDULE): boolean {
  return slotsForDay(day, schedule).length > 0;
}

export function findSlot(day: ISODate, key: HHMM, schedule: Schedule = DEFAULT_SCHEDULE): Slot | null {
  return slotsForDay(day, schedule).find((s) => s.key === key) ?? null;
}

/** The slot a typed time falls in ('17:30' on a weekday is the 5-6 slot), or null outside the sheet's hours. */
export function slotForTime(day: ISODate, time: HHMM, schedule: Schedule = DEFAULT_SCHEDULE): Slot | null {
  const t = toMinutes(time);
  return slotsForDay(day, schedule).find((s) => t >= toMinutes(s.start) && t < toMinutes(s.end)) ?? null;
}

/**
 * A clock time he typed without am or pm (10:30), read the usual way first. When
 * that half of the day is off the sheet and the other half is on it, he meant
 * the other one: 10:30 on a weekday that starts at 9 am is the morning.
 */
export function meantTime(day: ISODate, time: HHMM, schedule: Schedule = DEFAULT_SCHEDULE): HHMM {
  if (slotForTime(day, time, schedule)) return time;
  const other = fromMinutes((toMinutes(time) + 12 * 60) % (24 * 60));
  return slotForTime(day, other, schedule) ? other : time;
}

/** The slot for any time at all: the usual one, or that hour's own slot outside the usual times. */
export function slotForAnyTime(day: ISODate, time: HHMM, schedule: Schedule = DEFAULT_SCHEDULE): Slot {
  return slotForTime(day, time, schedule) ?? hourSlot(Math.floor(toMinutes(time) / 60));
}

/** The slot with this key: a usual one, or an hour outside the usual times. Null for a key inside a longer slot, like 13:00 on a weekday. */
export function slotAt(day: ISODate, key: HHMM, schedule: Schedule = DEFAULT_SCHEDULE): Slot | null {
  if (!isHHMM(key)) return null;
  const slot = slotForAnyTime(day, key, schedule);
  return slot.key === key ? slot : null;
}

/** The slot a booking sits in, whatever the schedule says now. Never null for a key that was saved. */
export function slotOfBooking(day: ISODate, key: HHMM, schedule: Schedule = DEFAULT_SCHEDULE): Slot {
  return slotAt(day, key, schedule) ?? ownSlot(key);
}

/** The slot in words with am or pm: '5–6 pm', '9–10 am'. */
export function slotText(slot: Slot): string {
  return /[ap]m/.test(slot.label) ? slot.label : `${slot.label} pm`;
}

/** The day's usual slots, plus the extra hours in `keys`, in order. */
function slotsWith(day: ISODate, keys: Iterable<HHMM>, schedule: Schedule): Slot[] {
  const out = new Map(slotsForDay(day, schedule).map((s) => [s.key, s]));
  for (const key of keys) if (!out.has(key)) out.set(key, slotOfBooking(day, key, schedule));
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** The next `count` days that have slots, starting the day after `from`. Gives up after a year if no day is ever a booking day. */
export function nextBookingDays(from: ISODate, count: number, schedule: Schedule = DEFAULT_SCHEDULE): ISODate[] {
  const out: ISODate[] = [];
  let d = from;
  for (let i = 0; i < 400 && out.length < count; i++) {
    d = addDays(d, 1);
    if (isBookingDay(d, schedule)) out.push(d);
  }
  return out;
}

export interface SeatHolder {
  id: string;
  day: ISODate;
  /** Empty (with seat) when it is on the day without a seat: sat down on the spot, or a form to sign. */
  slot: HHMM | null;
  seat: number | null;
  status: AppointmentStatus;
}

/** Cancelled and rescheduled appointments free their seat. A no-show still held it. */
export function holdsSeat<T extends Pick<SeatHolder, 'slot' | 'seat' | 'status'>>(a: T): a is T & { slot: HHMM; seat: number } {
  return a.slot !== null && a.seat !== null && a.status !== 'cancelled' && a.status !== 'rescheduled';
}

export interface SlotSeats<T> {
  slot: Slot;
  /** At least the schedule's seats long (longer if someone sits past them after he cut the seats); null = open. */
  seats: (T | null)[];
}

/**
 * The two-day booking board's column for one day: the usual slots, plus any
 * other hour someone is booked in. `also` adds an hour he is about to book.
 */
export function seatGrid<T extends SeatHolder>(day: ISODate, appointments: readonly T[], also: readonly HHMM[] = [], schedule: Schedule = DEFAULT_SCHEDULE): SlotSeats<T>[] {
  const bySlot = new Map<string, T[]>();
  for (const a of appointments) {
    if (a.day !== day || !holdsSeat(a)) continue;
    const list = bySlot.get(a.slot);
    if (list) list.push(a);
    else bySlot.set(a.slot, [a]);
  }
  return slotsWith(day, [...bySlot.keys(), ...also], schedule).map((slot) => {
    const held = bySlot.get(slot.key) ?? [];
    const length = Math.max(schedule.seats, ...held.map((a) => a.seat ?? 0));
    const seats: (T | null)[] = Array.from({ length }, () => null);
    for (const a of held) if (a.seat !== null && a.seat >= 1) seats[a.seat - 1] = a;
    return { slot, seats };
  });
}

export type SeatCheck = { ok: true; slot: Slot } | { ok: false; reason: string };

export function checkSeat(
  day: ISODate,
  slotKey: HHMM,
  seat: number,
  appointments: readonly SeatHolder[],
  ignoreId?: string,
  schedule: Schedule = DEFAULT_SCHEDULE,
): SeatCheck {
  const slot = slotAt(day, slotKey, schedule);
  if (!slot) return { ok: false, reason: `No ${slotKey} slot on ${day}.` };
  if (!Number.isInteger(seat) || seat < 1 || seat > schedule.seats)
    return { ok: false, reason: `Seat must be 1 to ${schedule.seats}.` };
  const taken = appointments.some(
    (a) => a.id !== ignoreId && a.day === day && a.slot === slotKey && a.seat === seat && holdsSeat(a),
  );
  if (taken) return { ok: false, reason: 'That seat is already booked.' };
  return { ok: true, slot };
}

export function firstOpenSeat(day: ISODate, slotKey: HHMM, appointments: readonly SeatHolder[], schedule: Schedule = DEFAULT_SCHEDULE): number | null {
  for (let seat = 1; seat <= schedule.seats; seat++)
    if (checkSeat(day, slotKey, seat, appointments, undefined, schedule).ok) return seat;
  return null;
}

export interface PrintedSlot<T> {
  slot: Slot;
  /** At least `blankRows` rows per slot (two on his paper), more when it is full. An hour outside the usual times gets only the rows it needs. null = blank row. */
  rows: (T | null)[];
}

/**
 * The printed sheet's rows, matching his paper. Pass [] for a blank sheet.
 * Anyone booked outside the usual times prints in time order with the rest.
 * A day with no slots prints his weekday rows, so there is something to write on.
 */
export function printedRows<T extends SeatHolder>(day: ISODate, appointments: readonly T[], schedule: Schedule = DEFAULT_SCHEDULE): PrintedSlot<T>[] {
  const grid = seatGrid(day, appointments, [], schedule);
  if (grid.length === 0) return slotSets(schedule).weekday.map((slot) => ({ slot, rows: Array.from({ length: schedule.blankRows }, () => null) }));
  return grid.map(({ slot, seats }) => {
    const booked = seats.filter((s): s is T => s !== null);
    const rows: (T | null)[] = [...booked];
    while (rows.length < schedule.blankRows && findSlot(day, slot.key, schedule)) rows.push(null);
    return { slot, rows };
  });
}

/** Why these slots can't be used together, in plain words, or null. `name` goes before the word slot. */
export function rangesProblem(list: readonly SlotRange[], name = ''): string | null {
  const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start));
  for (const [i, r] of sorted.entries()) {
    if (!isHHMM(r.start) || !isHHMM(r.end)) return `A ${name}time isn't a time.`;
    if (toMinutes(r.end) <= toMinutes(r.start)) return `A ${name}slot has to end after it starts.`;
    if (i > 0 && toMinutes(r.start) < toMinutes(sorted[i - 1]!.end)) return `Two ${name}slots overlap.`;
  }
  return null;
}

/** Why a schedule can't be used, in plain words, or null. */
export function scheduleProblem(s: Schedule): string | null {
  if (s.days.length === 0) return 'Pick at least one day you book on.';
  if (!Number.isInteger(s.seats) || s.seats < 1 || s.seats > MOST_SEATS) return `Seats per slot can be 1 to ${MOST_SEATS}.`;
  if (!Number.isInteger(s.visitMinutes) || s.visitMinutes < 5 || s.visitMinutes > 480) return 'A visit can be 5 minutes to 8 hours long.';
  if (!Number.isInteger(s.blankRows) || s.blankRows < 1 || s.blankRows > 6) return 'Rows per slot on the sheet can be 1 to 6.';
  for (const [name, list] of [['weekday', s.weekday], ['Saturday and Sunday', s.weekend]] as const) {
    const problem = rangesProblem(list, `${name} `);
    if (problem) return problem;
  }
  for (const list of Object.values(s.dayHours ?? {})) {
    const problem = list.length ? rangesProblem(list) : 'Keep at least one time slot.';
    if (problem) return problem;
  }
  const usesWeekday = s.days.some((d) => d >= 1 && d <= 5);
  const usesWeekend = s.days.some((d) => d === 0 || d === 6);
  if (usesWeekday && s.weekday.length === 0) return 'Weekdays need at least one time slot.';
  if (usesWeekend && s.weekend.length === 0) return 'Saturday and Sunday need at least one time slot.';
  return null;
}

/** The day's hours in a few words: '12–9 pm', '8 am–4 pm'. Empty when there are no slots. */
export function hoursText(day: ISODate, schedule: Schedule = DEFAULT_SCHEDULE): string {
  const slots = slotsForDay(day, schedule);
  if (!slots.length) return '';
  const [from, to] = [slots[0]!.start, slots.at(-1)!.end];
  const [fh, th] = [hourOf(from), hourOf(to)];
  return ap(fh) === ap(th) ? `${clock(from)}–${clock(to)} ${ap(th)}` : `${clock(from)} ${ap(fh)}–${clock(to)} ${ap(th)}`;
}
