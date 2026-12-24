/**
 * The printed end-of-day sheet, exactly like his paper (PLAN.md, DESIGN.md
 * "Printed-sheet table rules"). Columns: Time | Name | Address | Phone |
 * Sponsor | Notes. Two rows per slot, a third when the slot is triple-booked.
 * Filled in, or blank. Only people who picked a time are on it.
 */
import { type HHMM, type ISODate, parseISODate, toMinutes } from './dates';
import type { Appointment, Lead } from './schema';
import { printedRows, type Schedule, type SeatHolder, type Slot } from './slots';

export interface PrintRow {
  /** '5pm-6pm'. Repeated on each row of the slot, like the paper. */
  time: string;
  /** '5:30' for "at 5:30", or ''. */
  exact: string;
  name: string;
  addr: string;
  phone: string;
  sponsor: string;
  notes: string;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2027-01-14' -> 'Thursday, Jan 14' */
export function longDay(day: ISODate): string {
  const d = parseISODate(day);
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

/** '17:30' -> '5:30' (no am or pm, like his pen). */
export function penTime(t: HHMM): string {
  const mins = toMinutes(t);
  const h = Math.floor(mins / 60) % 12 || 12;
  return `${h}:${String(mins % 60).padStart(2, '0')}`;
}

export type SheetAppt = SeatHolder & Pick<Appointment, 'lead_id' | 'kind' | 'exact_time' | 'address' | 'notes' | 'rescheduled_from'>;
export type PrintLead = Pick<Lead, 'name' | 'phone' | 'address' | 'sponsor_text' | 'possible' | 'spot_it' | 'notes' | 'do_not_call'>;

const EMPTY: Omit<PrintRow, 'time'> = { exact: '', name: '', addr: '', phone: '', sponsor: '', notes: '' };

/** "Tom Nolan . Pos": who sent him, then Pos for Possible. */
export function sponsorCell(lead: Pick<Lead, 'sponsor_text' | 'possible'>): string {
  return [lead.sponsor_text?.trim(), lead.possible ? 'Pos' : null].filter(Boolean).join(' · ');
}

/** What he wrote in Notes: the car or house, then anything typed, DNC if it applies. */
export function notesCell(lead: Pick<PrintLead, 'spot_it' | 'notes' | 'do_not_call'>, appt: Pick<SheetAppt, 'notes'>, movedFrom: string | null): string {
  const parts = [lead.spot_it, appt.notes, lead.notes, movedFrom ? `Moved from ${movedFrom}` : null, lead.do_not_call ? 'DNC' : null]
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p));
  return [...new Set(parts)].join(' · ');
}

export interface SheetOptions {
  /** A blank sheet: the same rows, nothing written. */
  blank?: boolean;
  /** His hours and rows per slot. */
  schedule?: Schedule;
}

/** One row on the sheet, and who is in it, so a row on the screen can be tapped and fixed. */
export interface SheetLine {
  row: PrintRow;
  /** The appointment in this row, or null for a blank one. */
  id: string | null;
  slot: Slot;
  /** Which row of its slot this is, from 0. */
  nth: number;
}

/** The rows of the sheet with who is in each. sheetRows() is the same rows with only the words. */
export function sheetLines<T extends SheetAppt>(
  day: ISODate,
  appointments: readonly T[],
  leadsById: ReadonlyMap<string, PrintLead>,
  options: SheetOptions = {},
): SheetLine[] {
  const byId = new Map(appointments.map((a) => [a.id, a]));
  const lines: SheetLine[] = [];
  for (const { slot, rows: slotRows } of printedRows(day, options.blank ? [] : appointments, options.schedule)) {
    slotRows.forEach((a, nth) => {
      if (!a) {
        lines.push({ row: { time: slot.printLabel, ...EMPTY }, id: null, slot, nth });
        return;
      }
      const lead = leadsById.get(a.lead_id);
      const from = a.rescheduled_from ? byId.get(a.rescheduled_from) : null;
      const row: PrintRow = {
        time: slot.printLabel,
        exact: a.exact_time ? penTime(a.exact_time) : '',
        name: lead?.name ?? '',
        // A virtual has no address: the sheet says so.
        addr: a.kind === 'virtual' ? 'Virtual' : (a.address ?? lead?.address ?? ''),
        phone: lead?.phone ?? '',
        sponsor: lead ? sponsorCell(lead) : '',
        notes: lead ? notesCell(lead, a, from ? WEEKDAYS[parseISODate(from.day).getDay()]!.slice(0, 3) : null) : '',
      };
      lines.push({ row, id: a.id, slot, nth });
    });
  }
  return lines;
}

export function sheetRows<T extends SheetAppt>(
  day: ISODate,
  appointments: readonly T[],
  leadsById: ReadonlyMap<string, PrintLead>,
  options: SheetOptions = {},
): PrintRow[] {
  return sheetLines(day, appointments, leadsById, options).map((l) => l.row);
}

export interface SheetMeta {
  /** The day the appointments are for: 'Thursday, Jan 14, 2027'. Empty on a blank sheet, to write in. */
  dateLine: string;
  /** The day the sheet was made: 'Jan 11, 2027'. */
  madeLine: string;
  people: number;
  rows: number;
}

export function sheetMeta(day: ISODate, rows: readonly PrintRow[], blank: boolean, made: ISODate): SheetMeta {
  return { dateLine: blank ? '' : `${longDay(day)}, ${day.slice(0, 4)}`, madeLine: `${longDay(made).split(', ')[1]}, ${made.slice(0, 4)}`, people: rows.filter((r) => r.name).length, rows: rows.length };
}

/**
 * Row height in px on the 1056 x 816 page (Letter landscape at 96 dpi):
 * 43 for a weekday, 40 for Saturday (16 rows), smaller if a triple-booked slot
 * adds rows, so the sheet always stays on one page.
 */
export function rowHeight(rowCount: number): number {
  return Math.max(26, Math.min(43, Math.floor(646 / Math.max(1, rowCount))));
}
