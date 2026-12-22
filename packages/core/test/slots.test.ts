import { describe, expect, it } from 'vitest';
import {
  checkSeat,
  firstOpenSeat,
  nextBookingDays,
  printedRows,
  type SeatHolder,
  seatGrid,
  SEATS_PER_SLOT,
  slotAt,
  slotForAnyTime,
  slotForTime,
  slotsForDay,
  slotText,
} from '../src/slots';

// 2027-01-11 is a Monday (the approved board's "Mon, Jan 11").
const MON = '2027-01-11';
const TUE = '2027-01-12';
const SAT = '2027-01-16';
const SUN = '2027-01-17';

const appt = (id: string, day: string, slot: string, seat: number, status: SeatHolder['status'] = 'booked'): SeatHolder => ({
  id,
  day,
  slot,
  seat,
  status,
});

describe('weekday slots', () => {
  it('are 12-3, then hourly to 9 pm', () => {
    const slots = slotsForDay(TUE);
    expect(slots.map((s) => s.label)).toEqual(['12–3', '3–4', '4–5', '5–6', '6–7', '7–8', '8–9']);
    expect(slots.map((s) => [s.start, s.end])).toEqual([
      ['12:00', '15:00'], ['15:00', '16:00'], ['16:00', '17:00'], ['17:00', '18:00'],
      ['18:00', '19:00'], ['19:00', '20:00'], ['20:00', '21:00'],
    ]);
    expect(slots.map((s) => s.printLabel)).toEqual([
      '12pm-3pm', '3pm-4pm', '4pm-5pm', '5pm-6pm', '6pm-7pm', '7pm-8pm', '8pm-9pm',
    ]);
  });

  it('are the same Monday to Friday', () => {
    for (let d = 11; d <= 15; d++) expect(slotsForDay(`2027-01-${d}`)).toHaveLength(7);
  });
});

describe('Saturday slots', () => {
  it('run 8 am to 4 pm, hourly', () => {
    const slots = slotsForDay(SAT);
    expect(slots).toHaveLength(8);
    expect(slots[0]).toMatchObject({ start: '08:00', end: '09:00', label: '8–9 am', printLabel: '8am-9am' });
    expect(slots[3]).toMatchObject({ start: '11:00', end: '12:00', label: '11 am–12 pm', printLabel: '11am-12pm' });
    expect(slots[4]).toMatchObject({ label: '12–1 pm', printLabel: '12pm-1pm' });
    expect(slots[7]).toMatchObject({ start: '15:00', end: '16:00', label: '3–4 pm', printLabel: '3pm-4pm' });
  });
});

it('Sunday has no slots', () => {
  expect(slotsForDay(SUN)).toEqual([]);
});

describe('slotForTime', () => {
  it('puts a typed time in its slot', () => {
    expect(slotForTime(TUE, '12:00')?.key).toBe('12:00');
    expect(slotForTime(TUE, '14:59')?.key).toBe('12:00');
    expect(slotForTime(TUE, '15:00')?.key).toBe('15:00');
    expect(slotForTime(TUE, '17:30')?.label).toBe('5–6');
    expect(slotForTime(SAT, '08:15')?.label).toBe('8–9 am');
  });
  it('returns null outside the sheet', () => {
    expect(slotForTime(TUE, '11:59')).toBeNull();
    expect(slotForTime(TUE, '21:00')).toBeNull();
    expect(slotForTime(SAT, '16:00')).toBeNull();
    expect(slotForTime(SAT, '07:30')).toBeNull();
    expect(slotForTime(SUN, '13:00')).toBeNull();
  });
});

describe('seats', () => {
  it('every slot has 3 seats', () => {
    expect(SEATS_PER_SLOT).toBe(3);
    for (const row of seatGrid(TUE, [])) expect(row.seats).toEqual([null, null, null]);
  });

  it('places bookings in their seats and ignores cancelled and rescheduled ones', () => {
    const list = [
      appt('a', TUE, '17:00', 1),
      appt('b', TUE, '17:00', 3),
      appt('c', TUE, '17:00', 2, 'cancelled'),
      appt('d', TUE, '18:00', 1, 'rescheduled'),
      appt('e', MON, '17:00', 2),
    ];
    const grid = seatGrid(TUE, list);
    const five = grid.find((r) => r.slot.key === '17:00')!;
    expect(five.seats.map((s) => s?.id ?? null)).toEqual(['a', null, 'b']);
    expect(grid.find((r) => r.slot.key === '18:00')!.seats).toEqual([null, null, null]);
  });

  it('checks a seat before booking', () => {
    const list = [appt('a', TUE, '17:00', 1)];
    expect(checkSeat(TUE, '17:00', 1, list)).toMatchObject({ ok: false, reason: 'That seat is already booked.' });
    expect(checkSeat(TUE, '17:00', 2, list).ok).toBe(true);
    expect(checkSeat(TUE, '17:00', 4, list).ok).toBe(false);
    // 1 pm is inside the 12-3 slot, so it is not a slot of its own.
    expect(checkSeat(TUE, '13:00', 1, list).ok).toBe(false);
    expect(checkSeat(TUE, 'soon', 1, list).ok).toBe(false);
    // The appointment being moved does not block its own seat.
    expect(checkSeat(TUE, '17:00', 1, list, 'a').ok).toBe(true);
  });

  it('any other time gets an hour of its own', () => {
    expect(slotForAnyTime(TUE, '17:30').key).toBe('17:00');
    expect(slotForAnyTime(TUE, '14:30').key).toBe('12:00');
    expect(slotForAnyTime(TUE, '09:30')).toMatchObject({ key: '09:00', label: '9–10 am', printLabel: '9am-10am' });
    expect(slotForAnyTime(SAT, '16:15')).toMatchObject({ key: '16:00', printLabel: '4pm-5pm' });
    expect(slotForAnyTime(SUN, '13:00').key).toBe('13:00');
    expect(slotForAnyTime(TUE, '23:59')).toMatchObject({ key: '23:00', printLabel: '11pm-12am' });
    expect(slotAt(TUE, '13:00')).toBeNull();
    expect(slotText(slotForAnyTime(TUE, '17:30'))).toBe('5–6 pm');
    expect(slotText(slotForAnyTime(TUE, '09:30'))).toBe('9–10 am');
    expect(checkSeat(TUE, '09:00', 1, []).ok).toBe(true);
    expect(checkSeat(SUN, '12:00', 1, []).ok).toBe(true);
  });

  it('shows an extra hour on the board only when someone is in it, in time order', () => {
    const keys = (list: SeatHolder[], also: string[] = []) => seatGrid(TUE, list, also).map((r) => r.slot.key);
    expect(keys([])).toHaveLength(7);
    expect(keys([appt('a', TUE, '09:00', 1), appt('b', TUE, '21:00', 1)])).toEqual(['09:00', '12:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00']);
    expect(keys([appt('a', TUE, '09:00', 1, 'cancelled')])).toHaveLength(7);
    expect(keys([], ['10:00'])[0]).toBe('10:00');
    expect(seatGrid(SUN, [appt('a', SUN, '14:00', 1)]).map((r) => r.slot.key)).toEqual(['14:00']);
  });

  it('finds the first open seat, or none when triple-booked', () => {
    const list = [appt('a', TUE, '17:00', 1), appt('b', TUE, '17:00', 2)];
    expect(firstOpenSeat(TUE, '17:00', list)).toBe(3);
    expect(firstOpenSeat(TUE, '17:00', [...list, appt('c', TUE, '17:00', 3)])).toBeNull();
  });
});

describe('printed sheet rows', () => {
  it('has two rows per slot, plus a third when triple-booked', () => {
    const list = [appt('a', TUE, '17:00', 1), appt('b', TUE, '17:00', 2), appt('c', TUE, '17:00', 3), appt('d', TUE, '12:00', 2)];
    const rows = printedRows(TUE, list);
    expect(rows.map((r) => r.rows.length)).toEqual([2, 2, 2, 3, 2, 2, 2]);
    expect(rows[0]!.rows.map((r) => r?.id ?? null)).toEqual(['d', null]);
  });
  it('prints blank', () => {
    expect(printedRows(SAT, []).every((r) => r.rows.length === 2 && r.rows.every((x) => x === null))).toBe(true);
  });
});

it('nextBookingDays skips Sunday', () => {
  expect(nextBookingDays('2027-01-15', 2)).toEqual(['2027-01-16', '2027-01-18']);
  expect(nextBookingDays(MON, 2)).toEqual([TUE, '2027-01-13']);
});
