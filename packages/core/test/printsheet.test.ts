import { describe, expect, it } from 'vitest';
import { longDay, notesCell, penTime, rowHeight, sheetMeta, sheetRows, sponsorCell } from '../src/printsheet';

const lead = (name: string, extra = {}) => ({
  name,
  phone: '251-555-0142',
  address: '1180 Pinecrest Rd',
  sponsor_text: null,
  possible: 0,
  spot_it: null,
  notes: null,
  do_not_call: 0,
  ...extra,
});
const appt = (id: string, lead_id: string, slot: string | null, seat: number | null, extra = {}) => ({
  id,
  lead_id,
  day: '2027-01-14',
  slot,
  seat,
  status: 'booked' as const,
  kind: 'visit' as const,
  exact_time: null,
  address: null,
  notes: null,
  rescheduled_from: null,
  ...extra,
});
const leads = new Map([
  ['a', lead('Andrea Fuller', { sponsor_text: 'Kim Fuller, sister', possible: 1, spot_it: 'Blue Mazda', phone: '251-555-0177' })],
  ['b', lead('Gary Nolan', { sponsor_text: 'Tom Nolan', possible: 1 })],
  ['c', lead('Polly & Ed Grant', { phone: null, do_not_call: 1 })],
]);

describe('the printed rows', () => {
  it('weekday: two rows per slot, 7 slots, like the paper', () => {
    const rows = sheetRows('2027-01-14', [], leads);
    expect(rows).toHaveLength(14);
    expect(rows.filter((_, i) => i % 2 === 0).map((r) => r.time)).toEqual(['12pm-3pm', '3pm-4pm', '4pm-5pm', '5pm-6pm', '6pm-7pm', '7pm-8pm', '8pm-9pm']);
    expect(rows.every((r) => !r.name)).toBe(true);
  });
  it('Saturday: eight hourly slots from 8am to 4pm', () => {
    const rows = sheetRows('2027-01-16', [], leads);
    expect(rows).toHaveLength(16);
    expect(rows[0]!.time).toBe('8am-9am');
    expect(rows.at(-1)!.time).toBe('3pm-4pm');
  });
  it('a triple-booked slot gets a third row', () => {
    const appts = [appt('1', 'a', '17:00', 1), appt('2', 'b', '17:00', 2), appt('3', 'c', '17:00', 3)];
    const rows = sheetRows('2027-01-14', appts, leads);
    expect(rows).toHaveLength(15);
    expect(rows.filter((r) => r.time === '5pm-6pm')).toHaveLength(3);
    expect(rowHeight(15)).toBeLessThanOrEqual(43);
  });
  it('an unusual time prints in time order, with only the rows it needs', () => {
    const appts = [appt('1', 'a', '09:00', 1, { exact_time: '09:30' }), appt('2', 'b', '21:00', 1, { exact_time: '21:15' })];
    const rows = sheetRows('2027-01-14', appts, leads);
    expect(rows).toHaveLength(16);
    expect(rows[0]).toMatchObject({ time: '9am-10am', exact: '9:30', name: 'Andrea Fuller' });
    expect(rows.at(-1)).toMatchObject({ time: '9pm-10pm', exact: '9:15', name: 'Gary Nolan' });
    expect(sheetRows('2027-01-14', appts, leads, { blank: true })).toHaveLength(14);
  });
  it('Sunday prints who is booked, or his weekday rows when it is empty', () => {
    const rows = sheetRows('2027-01-17', [appt('1', 'a', '14:00', 1, { day: '2027-01-17' })], leads);
    expect(rows.map((r) => [r.time, r.name])).toEqual([['2pm-3pm', 'Andrea Fuller']]);
    expect(sheetRows('2027-01-17', [], leads)).toHaveLength(14);
  });
  it('fills a person in the way his paper reads', () => {
    const [row] = sheetRows('2027-01-14', [appt('1', 'a', '16:00', 1, { exact_time: '16:00' })], leads).filter((r) => r.name);
    expect(row).toEqual({
      time: '4pm-5pm',
      exact: '4:00',
      name: 'Andrea Fuller',
      addr: '1180 Pinecrest Rd',
      phone: '251-555-0177',
      sponsor: 'Kim Fuller, sister · Pos',
      notes: 'Blue Mazda',
    });
  });
  it('a virtual says Virtual where the address goes', () => {
    const [row] = sheetRows('2027-01-14', [appt('1', 'b', '12:00', 1, { kind: 'virtual', exact_time: '13:00' })], leads).filter((r) => r.name);
    expect(row).toMatchObject({ addr: 'Virtual', exact: '1:00', time: '12pm-3pm' });
  });
  it('writes DNC and where it moved from in Notes; keeps a blank phone blank', () => {
    const appts = [appt('old', 'c', '17:00', 1, { status: 'rescheduled', day: '2027-01-12' }), appt('1', 'c', '18:00', 1, { rescheduled_from: 'old' })];
    const rows = sheetRows('2027-01-14', appts, leads).filter((r) => r.name);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ phone: '', notes: 'Moved from Tue · DNC' });
  });
  it('a blank sheet has the same rows and nothing written, and no date', () => {
    const rows = sheetRows('2027-01-14', [appt('1', 'a', '16:00', 1)], leads, { blank: true });
    expect(rows).toHaveLength(14);
    expect(rows.every((r) => !r.name && !r.notes)).toBe(true);
    expect(sheetMeta('2027-01-14', rows, true, '2027-01-11')).toEqual({ dateLine: '', madeLine: 'Jan 11, 2027', people: 0, rows: 14 });
  });
  it('says which day the appointments are for and when it was made', () => {
    expect(sheetMeta('2027-01-14', [], false, '2026-12-31')).toMatchObject({ dateLine: 'Thursday, Jan 14, 2027', madeLine: 'Dec 31, 2026' });
  });
  it('people who never picked a time are not on it (no seat, no row)', () => {
    const rows = sheetRows('2027-01-14', [appt('1', 'a', null, null)], leads);
    expect(rows.every((r) => !r.name)).toBe(true);
  });
  it('small pieces', () => {
    expect(longDay('2027-01-14')).toBe('Thursday, Jan 14');
    expect(penTime('17:30')).toBe('5:30');
    expect(penTime('08:05')).toBe('8:05');
    expect(sponsorCell({ sponsor_text: null, possible: 1 })).toBe('Pos');
    expect(notesCell({ spot_it: 'x', notes: 'x', do_not_call: 0 }, { notes: null }, null)).toBe('x');
    expect(rowHeight(14)).toBe(43);
    expect(rowHeight(16)).toBe(40);
  });
});
