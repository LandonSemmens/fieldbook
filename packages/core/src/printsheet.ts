/**
 * The printed end-of-day sheet, exactly like his paper (PLAN.md, DESIGN.md
 * "Printed-sheet table rules"). Columns: Time | Name | Address | Phone |
 * Sponsor | Notes. Two rows per slot, a third when the slot is triple-booked.
 * Filled in, or blank. Only people who picked a time are on it.
 */
import { type HHMM, type ISODate, parseISODate, toMinutes } from './dates';
import type { Appointment, Lead } from './schema';
import { printedRows, type Schedule, type SeatHolder } from './slots';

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

type Appt = SeatHolder & Pick<Appointment, 'lead_id' | 'kind' | 'exact_time' | 'address' | 'notes' | 'rescheduled_from'>;
type PrintLead = Pick<Lead, 'name' | 'phone' | 'address' | 'sponsor_text' | 'possible' | 'spot_it' | 'notes' | 'do_not_call'>;

const EMPTY: Omit<PrintRow, 'time'> = { exact: '', name: '', addr: '', phone: '', sponsor: '', notes: '' };

/** "Tom Nolan . Pos": who sent him, then Pos for Possible. */
export function sponsorCell(lead: Pick<Lead, 'sponsor_text' | 'possible'>): string {
  return [lead.sponsor_text?.trim(), lead.possible ? 'Pos' : null].filter(Boolean).join(' · ');
}

/** What he wrote in Notes: the car or house, then anything typed, DNC if it applies. */
export function notesCell(lead: Pick<PrintLead, 'spot_it' | 'notes' | 'do_not_call'>, appt: Pick<Appt, 'notes'>, movedFrom: string | null): string {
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

export function sheetRows<T extends Appt>(
  day: ISODate,
  appointments: readonly T[],
  leadsById: ReadonlyMap<string, PrintLead>,
  options: SheetOptions = {},
): PrintRow[] {
  const byId = new Map(appointments.map((a) => [a.id, a]));
  const rows: PrintRow[] = [];
  for (const { slot, rows: slotRows } of printedRows(day, options.blank ? [] : appointments, options.schedule)) {
    for (const a of slotRows) {
      if (!a) {
        rows.push({ time: slot.printLabel, ...EMPTY });
        continue;
      }
      const lead = leadsById.get(a.lead_id);
      const from = a.rescheduled_from ? byId.get(a.rescheduled_from) : null;
      rows.push({
        time: slot.printLabel,
        exact: a.exact_time ? penTime(a.exact_time) : '',
        name: lead?.name ?? '',
        // A virtual has no address: the sheet says so.
        addr: a.kind === 'virtual' ? 'Virtual' : (a.address ?? lead?.address ?? ''),
        phone: lead?.phone ?? '',
        sponsor: lead ? sponsorCell(lead) : '',
        notes: lead ? notesCell(lead, a, from ? WEEKDAYS[parseISODate(from.day).getDay()]!.slice(0, 3) : null) : '',
      });
    }
  }
  return rows;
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
