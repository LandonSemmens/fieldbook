/**
 * Local calendar dates and clock times, kept as plain strings so they sync
 * through PowerSync unchanged.
 *  - ISODate: 'YYYY-MM-DD' in the phone's own time zone (Central for Landon).
 *  - HHMM:    'HH:MM', 24-hour.
 */
export type ISODate = string;
export type HHMM = string;

const pad = (n: number) => String(n).padStart(2, '0');
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISODate(s: ISODate): Date {
  const m = DATE_RE.exec(s);
  if (!m) throw new Error(`Not a date: ${s}`);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function isISODate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  return toISODate(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) === s;
}

export function addDays(s: ISODate, n: number): ISODate {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekday(s: ISODate): number {
  return parseISODate(s).getDay();
}

/** The Sunday that ends the week holding `s` (weeks run Monday to Sunday). */
export function endOfWeek(s: ISODate): ISODate {
  const wd = weekday(s);
  return addDays(s, wd === 0 ? 0 : 7 - wd);
}

/** The Monday that starts the week holding `s`. */
export function startOfWeek(s: ISODate): ISODate {
  return addDays(endOfWeek(s), -6);
}

/** The same day next year. Feb 29 becomes Feb 28. */
export function addYear(s: ISODate): ISODate {
  const next = `${Number(s.slice(0, 4)) + 1}${s.slice(4)}`;
  return isISODate(next) ? next : `${next.slice(0, 8)}28`;
}

export function isHHMM(t: string): boolean {
  return TIME_RE.test(t);
}

export function toMinutes(t: HHMM): number {
  const m = TIME_RE.exec(t);
  if (!m) throw new Error(`Not a time: ${t}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

export function fromMinutes(mins: number): HHMM {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(mins)));
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function clockOf(d: Date): HHMM {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** '17:30' -> '5:30 pm', '08:00' -> '8 am' */
export function formatTime(t: HHMM): string {
  const mins = toMinutes(t);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 < 12 ? 'am' : 'pm';
  return m === 0 ? `${h} ${ampm}` : `${h}:${pad(m)} ${ampm}`;
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2027-01-12' -> 'Tue, Jan 12' */
export function formatDay(s: ISODate): string {
  const d = parseISODate(s);
  return `${DAY_SHORT[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
}

export function dayShort(s: ISODate): string {
  return DAY_SHORT[weekday(s)] ?? '';
}

/**
 * Parse a stored timestamp. JS writes '2026-12-21T18:00:00.000Z'; PowerSync
 * syncs Postgres timestamptz back as '2026-12-21 18:00:00Z', which Safari's
 * Date() rejects. Accept both.
 */
export function parseTimestamp(s: string): Date {
  return new Date(s.includes('T') ? s : s.replace(' ', 'T'));
}
