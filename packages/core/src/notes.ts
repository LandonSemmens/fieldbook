/**
 * The "type it how you'd write it" notes box on a call. Reads what he types and
 * shows it back as chips: a day and time, a callback, Possible, a do-not-call
 * flag, spot-it details (a car, a house) and plain notes. Nothing is saved from
 * a chip until a seat is picked (booking.ts) - this only reads.
 *
 *   "husband home after 5, red nissan, brick house, pos, thu 5:30"
 *     -> Time Thu 5:30 pm . Interest Possible . Spot it red nissan, brick house . Note husband home after 5
 */
import { addDays, fromMinutes, type HHMM, type ISODate, weekday } from './dates';
import { type Schedule, slotForAnyTime } from './slots';

export type ChipKind = 'Time' | 'Callback' | 'Interest' | 'Do not call' | 'Spot it' | 'Note';

export interface NoteChip {
  kind: ChipKind;
  text: string;
}

export interface TypedTime {
  /** 0 = Sunday ... 6 = Saturday, as typed. */
  weekday: number;
  time: HHMM;
}

export interface ReadNotes {
  chips: NoteChip[];
  /** The day and time he typed ("thu 5:30"), if any. */
  time: TypedTime | null;
  /** "cb mon", "call back tuesday 6": a callback day, with a time when he typed one. */
  callback: { weekday: number; time: HHMM | null } | null;
  possible: boolean;
  doNotCall: boolean;
  /** Everything that is not a time, a callback or a flag, in his words. */
  spotIt: string | null;
  notes: string | null;
}

const DAYS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_RE = /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/;
const TIME_RE = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?\b/;
const CB_RE = /^(cb|c\/b|call ?back|callback)\b/;
const POSSIBLE_RE = /^(pos|poss|possible)\.?$/;
const DNC_RE = /^(dnc|d\.n\.c\.?|do not call|don't call|dont call)$/;
const SPOT_RE =
  /\b(red|blue|white|black|gr[ae]y|silver|green|tan|gold|brown|maroon|yellow|orange)\s+[a-z]+\b|\b(house|trailer|brick|carport|porch|mobile home|fence|dog|truck|car|van|suv)\b/;

/**
 * Which hour he means. Slots are 12 to 9 pm on weekdays and 8 am to 4 pm on
 * Saturday, so "5" is 5 pm and "9" on a Saturday is 9 am. Said plainly ("5 pm",
 * "8am", "17:30") it is taken as said.
 */
export function clockFor(hour: number, minute: number, ampm: string | undefined, weekdayNo: number | null): HHMM | null {
  if (!Number.isInteger(hour) || hour < 0 || hour > 24 || minute < 0 || minute > 59) return null;
  let h = hour;
  const say = ampm?.[0];
  if (say === 'a') h = hour === 12 ? 0 : hour;
  else if (say === 'p') h = hour === 12 ? 12 : hour + 12;
  else if (hour >= 13) h = hour;
  else if (weekdayNo === 6) h = hour >= 8 && hour <= 11 ? hour : hour === 12 ? 12 : hour + 12; // 1-7 on Saturday is the afternoon
  else h = hour === 12 ? 12 : hour < 12 ? hour + 12 : hour; // weekday: 12 is noon, 1-11 is pm
  if (h > 23) return null;
  return fromMinutes(h * 60 + minute);
}

function showTime(t: HHMM): string {
  const [h, m] = t.split(':').map(Number) as [number, number];
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

/** Splits at commas, semicolons and " and then "; trims blanks. */
function pieces(text: string): string[] {
  return text
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function readNotes(text: string): ReadNotes {
  const out: ReadNotes = { chips: [], time: null, callback: null, possible: false, doNotCall: false, spotIt: null, notes: null };
  const spot: string[] = [];
  const plain: string[] = [];
  for (const piece of pieces(text)) {
    const low = piece.toLowerCase();

    if (DNC_RE.test(low)) {
      out.doNotCall = true;
      out.chips.push({ kind: 'Do not call', text: 'Do not call' });
      continue;
    }
    if (POSSIBLE_RE.test(low)) {
      out.possible = true;
      out.chips.push({ kind: 'Interest', text: 'Possible' });
      continue;
    }

    const cb = CB_RE.test(low);
    const rest = cb ? low.replace(CB_RE, '').trim() : low;
    const dm = DAY_RE.exec(rest);
    if (dm) {
      const wd = DAYS[dm[1]!]!;
      const after = rest.replace(dm[0], ' ');
      const tm = TIME_RE.exec(after);
      const time = tm ? clockFor(Number(tm[1]), Number(tm[2] ?? 0), tm[3], wd) : null;
      if (cb) {
        out.callback = { weekday: wd, time };
        out.chips.push({ kind: 'Callback', text: `${DAY_NAMES[wd]}${time ? ` ${showTime(time)}` : ''}` });
        continue;
      }
      if (time) {
        out.time = { weekday: wd, time };
        out.chips.push({ kind: 'Time', text: `${DAY_NAMES[wd]} ${showTime(time)}` });
        continue;
      }
    }

    if (SPOT_RE.test(low)) {
      spot.push(piece);
      out.chips.push({ kind: 'Spot it', text: piece });
      continue;
    }
    plain.push(piece);
    out.chips.push({ kind: 'Note', text: piece });
  }
  out.spotIt = spot.length ? spot.join(', ') : null;
  out.notes = plain.length ? plain.join(', ') : null;
  return out;
}

/** The first date on or after `from` that falls on this weekday (0 = Sunday). */
export function nextWeekday(from: ISODate, weekdayNo: number): ISODate {
  let d = from;
  for (let i = 0; i < 7 && weekday(d) !== weekdayNo; i++) d = addDays(d, 1);
  return d;
}

/**
 * The seat the typed time points at, on one of the days on the board.
 * "thu 5:30" with Tue and Thu showing is Thu, the 5-6 slot, at 5:30.
 * A time outside the usual slots ("thu 9:30am") points at an hour of its own.
 */
export function matchOnBoard(
  typed: TypedTime | null,
  boardDays: readonly ISODate[],
  schedule?: Schedule,
): { day: ISODate; slot: HHMM; exact: HHMM } | null {
  if (!typed) return null;
  const day = boardDays.find((d) => weekday(d) === typed.weekday);
  return day ? { day, slot: slotForAnyTime(day, typed.time, schedule).key, exact: typed.time } : null;
}

/** A callback day he typed ("cb monday"), as a real date after today. */
export function callbackDateFrom(cb: { weekday: number } | null, today: ISODate): ISODate | null {
  if (!cb) return null;
  const d = nextWeekday(addDays(today, 1), cb.weekday);
  return d;
}

/**
 * The exact time typed in the confirm box: "5:30", "530", "5:30 pm", "17:30".
 * Empty is allowed (no exact time). Returns null for something that is not a time.
 */
export function parseExact(text: string, day: ISODate): HHMM | null | 'bad' {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const m = /^(\d{1,2})(?::?(\d{2}))?\s*(am|pm|a|p)?$/.exec(t);
  if (!m) return 'bad';
  let hour = Number(m[1]);
  let minute = Number(m[2] ?? 0);
  // "530" reads as 5:30, not as hour 530.
  if (!m[2] && m[1]!.length === 3) {
    hour = Number(m[1]![0]);
    minute = Number(m[1]!.slice(1));
  }
  return clockFor(hour, minute, m[3], weekday(day)) ?? 'bad';
}
