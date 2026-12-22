/**
 * Booking slots, exactly like his paper sheet.
 *  - Weekdays (Mon-Fri): 12-3 as one slot, then hourly 3-4 ... 8-9 pm.
 *  - Saturday: hourly 8-9 am ... 3-4 pm (closes at 4).
 *  - Sunday: no slots.
 *  - Every slot has 3 seats (he double- and triple-books on purpose).
 * A slot's key is its start time ('12:00', '15:00', ...); appointments.slot stores it.
 *
 * Those are the usual times. He can book any other time on any day too, Sunday
 * included: it gets an hour slot of its own ('09:00' on a weekday is 9-10 am),
 * which shows on the board and the printed sheet only when someone is in it.
 */
import { addDays, type HHMM, type ISODate, isHHMM, toMinutes, weekday } from './dates';
import type { AppointmentStatus } from './schema';

export const SEATS_PER_SLOT = 3;

export interface Slot {
  key: HHMM;
  start: HHMM;
  end: HHMM;
  /** Board label: '12–3', '5–6' on weekdays; '8–9 am', '11 am–12 pm' on Saturday. */
  label: string;
  /** Printed-sheet label: '12pm-3pm', '8am-9am'. */
  printLabel: string;
}

const h12 = (h: number) => (h % 12 === 0 ? 12 : h % 12);
const ap = (h: number) => (h < 12 ? 'am' : 'pm');

function makeSlot(startH: number, endH: number, saturday: boolean): Slot {
  const start = `${String(startH).padStart(2, '0')}:00`;
  const end = `${String(endH).padStart(2, '0')}:00`;
  let label: string;
  if (!saturday) label = `${h12(startH)}–${h12(endH)}`;
  else if (ap(startH) === ap(endH)) label = `${h12(startH)}–${h12(endH)} ${ap(endH)}`;
  else label = `${h12(startH)} ${ap(startH)}–${h12(endH)} ${ap(endH)}`;
  return { key: start, start, end, label, printLabel: `${h12(startH)}${ap(startH)}-${h12(endH)}${ap(endH)}` };
}

/** The hour outside the usual slots that a time falls in. Its label always says am or pm. */
function hourSlot(h: number): Slot {
  if (h < 23) return makeSlot(h, h + 1, true);
  return { key: '23:00', start: '23:00', end: '23:59', label: '11 pm–12 am', printLabel: '11pm-12am' };
}

const WEEKDAY_SLOTS: readonly Slot[] = [
  makeSlot(12, 15, false),
  ...[15, 16, 17, 18, 19, 20].map((h) => makeSlot(h, h + 1, false)),
];
const SATURDAY_SLOTS: readonly Slot[] = [8, 9, 10, 11, 12, 13, 14, 15].map((h) => makeSlot(h, h + 1, true));

export function slotsForDay(day: ISODate): readonly Slot[] {
  const wd = weekday(day);
  if (wd === 0) return [];
  if (wd === 6) return SATURDAY_SLOTS;
  return WEEKDAY_SLOTS;
}

export function isBookingDay(day: ISODate): boolean {
  return slotsForDay(day).length > 0;
}

export function findSlot(day: ISODate, key: HHMM): Slot | null {
  return slotsForDay(day).find((s) => s.key === key) ?? null;
}

/** The slot a typed time falls in ('17:30' on a weekday is the 5-6 slot), or null outside the sheet's hours. */
export function slotForTime(day: ISODate, time: HHMM): Slot | null {
  const t = toMinutes(time);
  return slotsForDay(day).find((s) => t >= toMinutes(s.start) && t < toMinutes(s.end)) ?? null;
}

/** The slot for any time at all: the usual one, or that hour's own slot outside the usual times. */
export function slotForAnyTime(day: ISODate, time: HHMM): Slot {
  return slotForTime(day, time) ?? hourSlot(Math.floor(toMinutes(time) / 60));
}

/** The slot with this key: a usual one, or an hour outside the usual times. Null for a key inside a longer slot, like 13:00 on a weekday. */
export function slotAt(day: ISODate, key: HHMM): Slot | null {
  if (!isHHMM(key)) return null;
  const slot = slotForAnyTime(day, key);
  return slot.key === key ? slot : null;
}

/** The slot in words with am or pm: '5–6 pm', '9–10 am'. */
export function slotText(slot: Slot): string {
  return /[ap]m/.test(slot.label) ? slot.label : `${slot.label} pm`;
}

/** The day's usual slots, plus the extra hours in `keys`, in order. */
function slotsWith(day: ISODate, keys: Iterable<HHMM>): Slot[] {
  const out = new Map(slotsForDay(day).map((s) => [s.key, s]));
  for (const key of keys) {
    const slot = out.has(key) ? null : slotAt(day, key);
    if (slot) out.set(key, slot);
  }
  return [...out.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/** The next `count` days that have slots, starting the day after `from`. */
export function nextBookingDays(from: ISODate, count: number): ISODate[] {
  const out: ISODate[] = [];
  for (let d = addDays(from, 1); out.length < count; d = addDays(d, 1)) if (isBookingDay(d)) out.push(d);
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
  /** Always SEATS_PER_SLOT long; null = open. */
  seats: (T | null)[];
}

/**
 * The two-day booking board's column for one day: the usual slots, plus any
 * other hour someone is booked in. `also` adds an hour he is about to book.
 */
export function seatGrid<T extends SeatHolder>(day: ISODate, appointments: readonly T[], also: readonly HHMM[] = []): SlotSeats<T>[] {
  const bySlot = new Map<string, T[]>();
  for (const a of appointments) {
    if (a.day !== day || !holdsSeat(a)) continue;
    const list = bySlot.get(a.slot);
    if (list) list.push(a);
    else bySlot.set(a.slot, [a]);
  }
  return slotsWith(day, [...bySlot.keys(), ...also]).map((slot) => {
    const seats: (T | null)[] = Array.from({ length: SEATS_PER_SLOT }, () => null);
    for (const a of bySlot.get(slot.key) ?? []) if (a.seat !== null && a.seat >= 1 && a.seat <= SEATS_PER_SLOT) seats[a.seat - 1] = a;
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
): SeatCheck {
  const slot = slotAt(day, slotKey);
  if (!slot) return { ok: false, reason: `No ${slotKey} slot on ${day}.` };
  if (!Number.isInteger(seat) || seat < 1 || seat > SEATS_PER_SLOT)
    return { ok: false, reason: `Seat must be 1 to ${SEATS_PER_SLOT}.` };
  const taken = appointments.some(
    (a) => a.id !== ignoreId && a.day === day && a.slot === slotKey && a.seat === seat && holdsSeat(a),
  );
  if (taken) return { ok: false, reason: 'That seat is already booked.' };
  return { ok: true, slot };
}

export function firstOpenSeat(day: ISODate, slotKey: HHMM, appointments: readonly SeatHolder[]): number | null {
  for (let seat = 1; seat <= SEATS_PER_SLOT; seat++)
    if (checkSeat(day, slotKey, seat, appointments).ok) return seat;
  return null;
}

export interface PrintedSlot<T> {
  slot: Slot;
  /** Two rows per slot, plus a third when the slot is triple-booked. An hour outside the usual times gets only the rows it needs. null = blank row. */
  rows: (T | null)[];
}

/**
 * The printed sheet's rows, matching his paper. Pass [] for a blank sheet.
 * Anyone booked outside the usual times prints in time order with the rest.
 * An empty Sunday prints his weekday rows, so there is something to write on.
 */
export function printedRows<T extends SeatHolder>(day: ISODate, appointments: readonly T[]): PrintedSlot<T>[] {
  const grid = seatGrid(day, appointments);
  if (grid.length === 0) return WEEKDAY_SLOTS.map((slot) => ({ slot, rows: [null, null] }));
  return grid.map(({ slot, seats }) => {
    const booked = seats.filter((s): s is T => s !== null);
    const rows: (T | null)[] = [...booked];
    while (rows.length < 2 && findSlot(day, slot.key)) rows.push(null);
    return { slot, rows };
  });
}
