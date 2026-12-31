/**
 * The line he fills in while someone is on the phone, and the day sheet it
 * lands on (Phase 6e). One line has the sheet's own columns: Time, Name,
 * Address, Phone, Sponsor, Notes. Pure, like the other rules: what he typed
 * goes in, and a change set or a plain sentence about what is wrong comes out.
 *
 * Nobody goes on a sheet without a time. No time means a callback or one of
 * the four outcomes, through the same rules as before (booking.ts).
 */
import { cancelAppointment, type ExistingStops, moveAppointment } from './appointments';
import { addRouteStop, type CallExtras, type ChangeSet, type Ctx, type Draft, emptyChanges, isForm, type NoTimeOutcome, resolveCall, RuleError } from './booking';
import { startVirtualNowFor } from './calls';
import { addDays, clockOf, dayShort, formatDay, formatTime, fromMinutes, type HHMM, type ISODate, isISODate, toISODate, toMinutes, weekday } from './dates';
import { normalizePhone } from './duplicates';
import { type NearHint } from './calls';
import { clockFor, parseExact, readNotes } from './notes';
import { editAppointment, editPerson, personPatch, refuseHealth } from './person-edit';
import { notesCell, type SheetAppt, type SheetLine, sheetLines, type PrintLead, sponsorCell } from './printsheet';
import type { Appointment, AppointmentKind, Lead } from './schema';
import { DEFAULT_SCHEDULE, findSlot, firstOpenSeat, holdsSeat, isBookingDay, meantTime, type Schedule, type SeatHolder, slotForAnyTime, slotsForDay, slotText } from './slots';

/** The boxes on the line, in the sheet's order. */
export const LINE_FIELDS = ['time', 'name', 'address', 'phone', 'sponsor', 'notes'] as const;
export type LineField = (typeof LINE_FIELDS)[number];

export interface CallLine extends Record<LineField, string> {
  /** Someone he already has, or null for someone new. */
  leadId: string | null;
  /** The callback this call came from. */
  callbackId: string | null;
  as: Extract<AppointmentKind, 'visit' | 'virtual'>;
  /** What the Time box means: when they are on the sheet, or when to call back. */
  mode: 'book' | 'callback';
  scriptId: string | null;
  step: number;
  /** When he started, in ms. Null until something is on the line. */
  startedAt: number | null;
  /** A number he said is someone else's: the person saved with it doesn't come up. */
  fresh: string | null;
}

export const BLANK_LINE: CallLine = { time: '', name: '', address: '', phone: '', sponsor: '', notes: '', leadId: null, callbackId: null, as: 'visit', mode: 'book', scriptId: null, step: 0, startedAt: null, fresh: null };

/** Nothing worth keeping is on it. */
export const lineEmpty = (l: CallLine): boolean => !l.leadId && LINE_FIELDS.every((f) => !l[f].trim());
/** A row was picked, but nobody is on it yet. */
export const nobodyYet = (l: CallLine): boolean => lineEmpty({ ...l, time: '' });

/** Someone he already has, written out on the line. Their own notes stay on their page; this box is for this call. */
export function lineFor(lead: Pick<Lead, 'id' | 'name' | 'address' | 'phone' | 'sponsor_text' | 'possible'>, extra: Partial<CallLine> = {}): CallLine {
  return { ...BLANK_LINE, name: lead.name, address: lead.address ?? '', phone: lead.phone ?? '', sponsor: sponsorCell(lead), leadId: lead.id, ...extra };
}

/** 2515550110 -> 251-555-0110. Anything that isn't a whole number stays as he typed it. */
export function penPhone(text: string): string {
  const n = normalizePhone(text);
  return n ? `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6)}` : text.trim();
}

// ------------------------------------------------------------------ the Time box

const DAYS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** 'Friday' */
export const dayName = (d: ISODate): string => DAY_NAMES[weekday(d)]!;

export type When =
  | { kind: 'empty' }
  /** Half typed, or not a time. `say` is what is still missing, in plain words. */
  | { kind: 'part'; day: ISODate | null; say: string }
  | { kind: 'now' }
  | { kind: 'when'; day: ISODate; /** Empty when he typed only a slot, like 5-6. */ time: HHMM | null; slot: HHMM | null; /** "cb mon 4" */ callback: boolean };

export interface WhenInput {
  now: Date;
  /** The days on the screen. A weekday he types means one of these when it can. */
  shown: readonly ISODate[];
  /** The day a time without a day goes to. */
  active: ISODate;
  schedule?: Schedule;
  /** Reading a callback: a day alone is enough, and 8 to 11 is the morning. */
  callback?: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The next time this month and day come around, today included. */
function monthDay(m: number, d: number, today: ISODate): ISODate | null {
  const y = Number(today.slice(0, 4));
  for (const year of [y, y + 1]) {
    const iso = `${year}-${pad(m)}-${pad(d)}`;
    if (isISODate(iso) && iso >= today) return iso;
  }
  return null;
}

/**
 * What he typed in the Time box: "fri 5:30", "5:30", "530", "sat 9",
 * "tomorrow 4", "12/28 3pm", "dec 28 3", "fri 5-6" (a slot, no exact time),
 * "now" (a virtual), "cb mon 4" (a callback).
 */
export function readWhen(text: string, w: WhenInput): When {
  const today = toISODate(w.now);
  const nowClock = clockOf(w.now);
  let t = text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/,/g, ' ');
  if (!t) return { kind: 'empty' };
  let callback = w.callback ?? false;
  const cb = /^(cb|c\/b|call ?back)\b\s*/.exec(t);
  if (cb) {
    callback = true;
    t = t.slice(cb[0].length);
    if (!t) return { kind: 'part', day: null, say: 'Call back which day?' };
  }
  if (t === 'now') return callback ? { kind: 'part', day: null, say: 'Call back when?' } : { kind: 'now' };

  // The day.
  let day: ISODate | null = null;
  let wd: number | null = null;
  const take = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(t);
    if (m) t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();
    return m;
  };
  let m: RegExpExecArray | null;
  if (take(/\b(today|tonight)\b/)) day = today;
  else if (take(/\b(tomorrow|tmrw|tmw|tom)\b/)) day = addDays(today, 1);
  else if ((m = take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/))) {
    const exact = m[3] ? `${m[3].padStart(4, '20')}-${pad(Number(m[1]))}-${pad(Number(m[2]))}` : null;
    day = exact ? (isISODate(exact) ? exact : null) : monthDay(Number(m[1]), Number(m[2]), today);
    if (!day) return { kind: 'part', day: null, say: `${m[0]} isn't a day.` };
  } else if ((m = take(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?\b(?!:)/))) {
    day = monthDay(MONTHS.indexOf(m[1]!) + 1, Number(m[2]), today);
    if (!day) return { kind: 'part', day: null, say: `${m[0]} isn't a day.` };
  } else if ((m = take(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b\.?/))) wd = DAYS[m[1]!]!;

  t = t.replace(/\b(at|around|about|by)\b|[@~]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^noon$/, '12pm');

  const dayFor = (time: HHMM | null): ISODate => {
    if (day) return day;
    if (wd === null) return w.active;
    const onScreen = callback ? undefined : w.shown.find((d) => weekday(d) === wd);
    if (onScreen) return onScreen;
    // Said on that same weekday it is today while the time is still ahead, next week otherwise. "Call me Monday" on a Monday is always next week.
    let d = today;
    if (weekday(d) === wd && (callback || time === null || time <= nowClock)) d = addDays(d, 1);
    while (weekday(d) !== wd) d = addDays(d, 1);
    return d;
  };
  const named = day !== null || wd !== null;
  /** The day and time he means by a time typed without am or pm, going by that day's own hours. */
  const settle = (time: HHMM): [ISODate, HHMM] => {
    const d = dayFor(time);
    if (/[ap]m?\b/.test(t) || !/^(0?[1-9]|1[0-2])(\D|\d\d$|$)/.test(t)) return [d, time];
    const meant = meantTime(d, time, w.schedule);
    return meant === time ? [d, time] : [dayFor(meant), meant];
  };

  if (!t) {
    const d = dayFor(null);
    if (callback) return { kind: 'when', day: d, time: null, slot: null, callback };
    return { kind: 'part', day: d, say: `What time ${dayName(d)}?` };
  }

  const guess = wd ?? (day ? weekday(day) : weekday(w.active));
  // A callback for "9" is the morning, like a Saturday slot.
  const clockDay = callback ? 6 : guess;

  // A slot, the way the sheet writes it: 5-6, 12-3, 5pm-6pm.
  const range = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?\s*[-–]\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/.exec(t);
  if (range) {
    const start = clockFor(Number(range[1]), Number(range[2] ?? 0), range[3] ?? (range[6] && Number(range[1]) <= Number(range[4]) && Number(range[4]) !== 12 ? range[6] : undefined), clockDay);
    if (!start) return { kind: 'part', day: named ? dayFor(null) : null, say: 'Type the time like 5:30.' };
    if (callback) return { kind: 'when', day: dayFor(start), time: start, slot: null, callback };
    const [d, from] = settle(start);
    return { kind: 'when', day: d, time: null, slot: slotForAnyTime(d, from, w.schedule).key, callback };
  }

  const anySat = '2027-01-16'; // a Saturday: parseExact only looks at the weekday
  const time = parseExact(t, callback ? anySat : wd !== null ? addDays('2027-01-10', wd) : (day ?? w.active));
  if (time === 'bad' || time === null) return { kind: 'part', day: named ? dayFor(null) : null, say: 'Type the time like 5:30.' };
  if (!callback) {
    const [day, at] = settle(time);
    return { kind: 'when', day, time: at, slot: null, callback };
  }
  let d = dayFor(time);
  // "6" for a callback with no day is tonight, or tomorrow once six has passed.
  if (!named) d = time > nowClock ? today : addDays(today, 1);
  return { kind: 'when', day: d, time, slot: null, callback };
}

/** A slot the way he would type it: 'fri 5-6'. readWhen reads it back to the same slot. */
export function whenText(day: ISODate, slot: { start: HHMM; end: HHMM }, exact?: HHMM | null, schedule?: Schedule): string {
  const say = (t: HHMM) => {
    const [h, m] = t.split(':').map(Number) as [number, number];
    return `${h % 12 || 12}${m ? `:${pad(m)}` : ''}`;
  };
  const d = dayShort(day).toLowerCase();
  if (exact) {
    const plain = say(exact).includes(':') ? say(exact) : `${say(exact)}:00`;
    const read = parseExact(plain, day);
    return read && read !== 'bad' && meantTime(day, read, schedule) === exact ? `${d} ${plain}` : `${d} ${formatTime(exact)}`;
  }
  const read = clockFor(Number(say(slot.start).split(':')[0]), Number(slot.start.slice(3)), undefined, weekday(day));
  return read && meantTime(day, read, schedule) === slot.start ? `${d} ${say(slot.start)}-${say(slot.end)}` : `${d} ${formatTime(slot.start)}-${formatTime(slot.end)}`;
}

/** The same with the whole date, so it means that one day and no other: '1/9/27 5-6'. For what is kept, not what he reads. */
export const whenOn = (day: ISODate, slot: { start: HHMM; end: HHMM }, exact?: HHMM | null, schedule?: Schedule): string => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}/${day.slice(2, 4)} ${timeText(day, slot, exact, schedule)}`;
/** A time the way he writes it in the box, with no day: '5:30', or '5-6' for a slot. */
export const timeText = (day: ISODate, slot: { start: HHMM; end: HHMM }, exact?: HHMM | null, schedule?: Schedule): string => whenText(day, slot, exact, schedule).split(' ').slice(1).join(' ');

// ------------------------------------------------------------------ where they land

export interface Landing {
  day: ISODate;
  slot: HHMM;
  seat: number;
  exact: HHMM | null;
}
export type Aim =
  | { kind: 'none' }
  | { kind: 'say'; day: ISODate | null; say: string }
  | { kind: 'now' }
  | { kind: 'callback'; day: ISODate; time: HHMM | null }
  | ({ kind: 'land' } & Landing);

/** A slot in words, with its day: "5–6 pm Friday". */
const slotDay = (day: ISODate, slot: HHMM, schedule?: Schedule) => `${slotText(slotForAnyTime(day, slot, schedule))} ${dayName(day)}`;

/**
 * Where Enter would put this line. The Time box decides. With nothing in it, a
 * time typed in Notes ("fri 5:30", "cb mon") counts, the way he writes it.
 */
export function aim(line: CallLine, appointments: readonly SeatHolder[], w: Omit<WhenInput, 'callback'>): Aim {
  const callback = line.mode === 'callback';
  let when = readWhen(line.time, { ...w, callback });
  if (when.kind === 'empty') {
    const typed = readNotes(line.notes);
    if (typed.callback) when = readWhen(`cb ${dayWord(typed.callback.weekday)}${typed.callback.time ? ` ${typed.callback.time}` : ''}`, w);
    else if (typed.time) when = readWhen(`${dayWord(typed.time.weekday)} ${typed.time.time}`, { ...w, callback });
  }
  if (when.kind === 'empty') return callback ? { kind: 'say', day: null, say: 'Which day? Type it like mon 4.' } : { kind: 'none' };
  if (when.kind === 'part') return { kind: 'say', day: when.day, say: when.say };
  if (when.kind === 'now') return { kind: 'now' };
  const today = toISODate(w.now);
  if (when.day < today) return { kind: 'say', day: when.day, say: `${formatDay(when.day)} has passed.` };
  if (when.callback) return { kind: 'callback', day: when.day, time: when.time };
  const slot = when.slot ?? slotForAnyTime(when.day, when.time!, w.schedule).key;
  const seat = firstOpenSeat(when.day, slot, appointments, w.schedule);
  if (seat === null) return { kind: 'say', day: when.day, say: `${slotDay(when.day, slot, w.schedule)} is full. Pick another time.` };
  return { kind: 'land', day: when.day, slot, seat, exact: when.time };
}
const dayWord = (n: number) => DAY_NAMES[n]!.slice(0, 3).toLowerCase();

// ------------------------------------------------------------------ what the line says about them

const POS_END = /(^|[\s·,;]+)(pos|poss|possible)\.?\s*$/i;
/** The Sponsor column holds both: "Kim Fuller, sister · Pos". */
export function readSponsor(text: string): { sponsor: string | null; possible: boolean } {
  const possible = POS_END.test(text.trim());
  const sponsor = text.trim().replace(POS_END, '').trim();
  return { sponsor: sponsor || null, possible };
}

const isVirtual = (text: string) => /^virtual$/i.test(text.trim());

/** What the Notes box holds, sorted: the car or house, the flags, and everything else in his words. */
function sortNotes(line: CallLine) {
  const typed = readNotes(line.notes);
  // A day and time in the notes is the booking only when the Time box is empty. Otherwise it is a note, and it is kept.
  const kept = line.time.trim() ? typed.chips.filter((c) => c.kind === 'Time' || c.kind === 'Callback').map((c) => (c.kind === 'Callback' ? `CB ${c.text}` : c.text)) : [];
  return { spotIt: typed.spotIt, notes: [typed.notes, ...kept].filter(Boolean).join(', ') || null, possible: typed.possible, doNotCall: typed.doNotCall };
}

export type LineAction = { kind: 'book'; to: Landing } | { kind: 'callback'; day: ISODate; time: HHMM | null } | { kind: 'now' } | { kind: 'outcome'; outcome: NoTimeOutcome };

export interface Finished {
  changes: ChangeSet;
  leadId: string | null;
  /** The new appointment, when there is one. */
  appointmentId: string | null;
}

export const joinPatches = (a: ChangeSet, b: ChangeSet): ChangeSet => {
  const out = emptyChanges();
  for (const part of ['insert', 'update'] as const)
    for (const k of Object.keys(out[part])) (out[part] as Record<string, unknown[]>)[k] = [...(a[part] as Record<string, unknown[]>)[k]!, ...(b[part] as Record<string, unknown[]>)[k]!];
  return out;
};

/**
 * The call is over: put them on the sheet, set the callback, or log how it
 * ended. For someone he already has, what he fixed on the line is fixed on
 * them too, and what he typed in Notes goes where it belongs.
 */
export function finishLine(line: CallLine, action: LineAction, leads: readonly Lead[], existing: ExistingStops, ctx: Ctx, extras: CallExtras = {}): Finished {
  const { sponsor, possible } = readSponsor(line.sponsor);
  const said = sortNotes(line);
  const as = isVirtual(line.address) ? 'virtual' : line.as;
  const address = isVirtual(line.address) ? null : line.address.trim() || null;
  const phone = line.phone.trim() ? penPhone(line.phone) : null;
  refuseHealth(line.name, address, line.sponsor, line.notes);

  const lead = line.leadId ? leads.find((l) => l.id === line.leadId) : undefined;
  if (line.leadId && !lead) throw new RuleError('That person isn’t on your list any more.');
  const name = line.name.trim().replace(/\s+/g, ' ');
  if (!name && action.kind !== 'outcome') throw new RuleError('Add a name first.');

  // What changed about someone he already has.
  let edits = emptyChanges();
  let now: Lead | undefined = lead;
  if (lead) {
    const spot = said.spotIt && !(lead.spot_it ?? '').toLowerCase().includes(said.spotIt.toLowerCase()) ? [lead.spot_it, said.spotIt].filter(Boolean).join(', ') : undefined;
    const edit = {
      ...(name ? { name } : {}),
      phone,
      // A virtual has no address on the line, and that must not wipe the one they have.
      ...(as === 'virtual' && !address ? {} : { address }),
      sponsor,
      possible: possible || said.possible,
      ...(spot !== undefined ? { spotIt: spot } : {}),
      ...(said.doNotCall ? { doNotCall: true } : {}),
    };
    if (normalizePhone(edit.phone) === normalizePhone(lead.phone)) edit.phone = lead.phone;
    const patch = personPatch(lead, edit);
    edits = editPerson(lead, edit, existing, ctx);
    // Do not call typed just now stops the phone, not the visit he is booking. The rules below check the mark they had, and a phone booking against the new one.
    now = { ...lead, ...patch, do_not_call: lead.do_not_call };
  }
  if (said.doNotCall && ((action.kind === 'book' && as === 'virtual') || action.kind === 'callback' || action.kind === 'now')) throw new RuleError(`You typed DNC, so no ${action.kind === 'callback' ? 'callback' : 'phone call'}. A visit is fine.`);

  const draft: Draft = { name, phone, address, sponsor, possible: possible || said.possible, spotIt: said.spotIt, notes: said.notes };
  const who = now ? { lead: now } : { draft };

  if (action.kind === 'now') {
    const r = startVirtualNowFor(who, ctx);
    if (now && said.notes) r.changes.insert.appointments[0]!.notes = said.notes;
    return { changes: joinPatches(edits, r.changes), leadId: r.leadId, appointmentId: r.changes.insert.appointments[0]!.id };
  }
  const r =
    action.kind === 'book'
      ? resolveCall(who, { kind: 'book', as, day: action.to.day, slot: action.to.slot, seat: action.to.seat, exactTime: action.to.exact, address }, existing, ctx, extras)
      : action.kind === 'callback'
        ? resolveCall(who, { kind: 'callback', dueDate: action.day, dueTime: action.time, note: now ? said.notes : null }, existing, ctx, extras)
        : resolveCall(who, { kind: 'outcome', outcome: action.outcome, notes: line.notes.trim() || null }, existing, ctx, extras);
  const booked = r.changes.insert.appointments[0];
  // This visit's notes stay with the visit. Someone new has them on their page, like everything else about them.
  if (booked && now && said.notes) booked.notes = said.notes;
  if (said.doNotCall) for (const l of r.changes.insert.leads) l.do_not_call = 1;
  return { changes: joinPatches(edits, r.changes), leadId: r.leadId, appointmentId: booked?.id ?? null };
}

// ------------------------------------------------------------------ the sheet on the screen

/** The id the line has while it is only a preview on the sheet. */
export const LINE_ID = 'line';

/** The sheet as it prints, with the row where the line would land when there is one. */
export function liveSheet<T extends SheetAppt>(day: ISODate, appointments: readonly T[], leadsById: ReadonlyMap<string, PrintLead>, line: CallLine | null, to: Landing | null, schedule: Schedule = DEFAULT_SCHEDULE): SheetLine[] {
  if (!line || !to || to.day !== day) return sheetLines(day, appointments, leadsById, { schedule });
  const said = sortNotes(line);
  const { sponsor, possible } = readSponsor(line.sponsor);
  const had = line.leadId ? leadsById.get(line.leadId) : undefined;
  const person: PrintLead = {
    name: line.name.trim() || ' ',
    phone: line.phone.trim() ? penPhone(line.phone) : null,
    address: line.address.trim() || null,
    sponsor_text: sponsor,
    possible: possible || said.possible ? 1 : 0,
    spot_it: [had?.spot_it, said.spotIt].filter(Boolean).join(', ') || null,
    notes: had?.notes ?? null,
    do_not_call: said.doNotCall || had?.do_not_call ? 1 : 0,
  };
  const preview: SheetAppt = {
    id: LINE_ID,
    lead_id: LINE_ID,
    day,
    slot: to.slot,
    seat: to.seat,
    status: 'booked',
    kind: isVirtual(line.address) ? 'virtual' : line.as,
    exact_time: to.exact,
    address: line.address.trim() || null,
    notes: said.notes,
    rescheduled_from: null,
  };
  return sheetLines<SheetAppt>(day, [...appointments, preview], new Map([...leadsById, [LINE_ID, person]]), { schedule });
}

/** How many people are on that day's sheet. */
export const peopleOn = (day: ISODate, appointments: readonly SeatHolder[]): number => appointments.filter((a) => a.day === day && holdsSeat(a)).length;

// ------------------------------------------------------------------ fixing a box on the sheet

const DOT = /\s*·\s*/;

/** What he typed over the Notes column: each part goes back where it came from, and what is new goes on this visit. */
function editNotes(a: Appointment, lead: Lead, text: string): { lead: { spotIt?: string | null; notes?: string | null; doNotCall?: boolean }; notes: string | null } {
  let parts = text.split(DOT).map((p) => p.trim()).filter((p) => p && !/^moved from /i.test(p));
  const dnc = parts.some((p) => /^(dnc|do not call)$/i.test(p));
  parts = parts.filter((p) => !/^(dnc|do not call)$/i.test(p));
  const pull = (old: string | null | undefined): boolean => {
    if (!old?.trim()) return false;
    const i = parts.indexOf(old.trim());
    if (i >= 0) parts.splice(i, 1);
    return i >= 0;
  };
  // Something he typed himself can hold a dot, so try the whole of each before its parts.
  const spotKept = pull(lead.spot_it);
  const visitKept = pull(a.notes);
  const leadKept = pull(lead.notes);
  let spotIt = spotKept ? lead.spot_it : null;
  if (!spotKept && lead.spot_it && parts[0] && readNotes(parts[0]).spotIt) spotIt = parts.shift()!;
  let mine = leadKept ? lead.notes : null;
  if (!leadKept && lead.notes && (visitKept || !a.notes) && parts.length) mine = parts.splice(0).join(', ');
  const notes = [visitKept ? a.notes : null, ...parts].filter(Boolean).join(', ') || null;
  return { lead: { spotIt, notes: mine, ...(dnc && !lead.do_not_call ? { doNotCall: true } : {}) }, notes };
}

/** What a box on the sheet holds when he taps it: the same words as on the sheet, and the time the way he types it. */
export function cellText(a: Appointment, lead: Lead, field: LineField, schedule?: Schedule): string {
  switch (field) {
    case 'time':
      return a.exact_time ? timeText(a.day, { start: a.exact_time, end: a.exact_time }, a.exact_time, schedule) : '';
    case 'name':
      return lead.name;
    case 'address':
      return a.kind === 'virtual' ? 'Virtual' : (a.address ?? lead.address ?? '');
    case 'phone':
      return lead.phone ?? '';
    case 'sponsor':
      return sponsorCell(lead);
    case 'notes':
      return notesCell(lead, a, null);
  }
}

/** Fixes one box on the sheet. An empty change set when nothing changed; a plain sentence when it can't be. */
export function editCell(a: Appointment, lead: Lead, field: LineField, text: string, existing: ExistingStops, w: Omit<WhenInput, 'active' | 'callback'>, ctx: Ctx): ChangeSet {
  if (text.trim() === cellText(a, lead, field, w.schedule).trim()) return emptyChanges();
  switch (field) {
    case 'time': {
      if (!text.trim()) return editAppointment(a, { time: null }, existing, ctx);
      const when = readWhen(text, { ...w, shown: [a.day, ...w.shown], active: a.day });
      if (when.kind === 'part') throw new RuleError(when.say);
      if (when.kind !== 'when') throw new RuleError('Type the time like 5:30.');
      if (when.callback) throw new RuleError('They are on the sheet. Take them off, then set the callback.');
      if (when.day < toISODate(w.now)) throw new RuleError(`${formatDay(when.day)} has passed.`);
      if (when.time) return editAppointment(a, { day: when.day, time: when.time }, existing, ctx);
      const others = existing.appointments.filter((b) => b.id !== a.id);
      const seat = when.day === a.day && when.slot === a.slot && a.seat ? a.seat : firstOpenSeat(when.day, when.slot!, others, ctx.schedule);
      if (seat === null) throw new RuleError(`${slotDay(when.day, when.slot!, ctx.schedule)} is full. Pick another time.`);
      return moveAppointment(a, { day: when.day, slot: when.slot, seat, exactTime: null }, existing, ctx);
    }
    case 'name':
      return editPerson(lead, { name: text }, existing, ctx);
    case 'phone':
      return editPerson(lead, { phone: penPhone(text) || null }, existing, ctx);
    case 'sponsor':
      return editPerson(lead, readSponsor(text), existing, ctx);
    case 'notes': {
      refuseHealth(text);
      const to = editNotes(a, lead, text);
      const changes = editPerson(lead, to.lead, existing, ctx);
      if (to.notes !== (a.notes ?? null)) changes.update.appointments.push({ id: a.id, patch: { notes: to.notes, updated_at: ctx.now.toISOString() } });
      return changes;
    }
    case 'address': {
      refuseHealth(text);
      const iso = ctx.now.toISOString();
      if (isVirtual(text)) {
        if (a.status !== 'booked') throw new RuleError('Only a booking that hasn’t happened yet can be changed.');
        if (lead.do_not_call) throw new RuleError(`${lead.name} is marked Do not call, so it can’t be a phone call.`);
        const changes = emptyChanges();
        changes.update.appointments.push({ id: a.id, patch: { kind: 'virtual', address: null, lat: null, lng: null, updated_at: iso } });
        for (const s of existing.routeStops) if (s.appointment_id === a.id && s.status !== 'done') changes.update.route_stops.push({ id: s.id, patch: { status: 'skipped', updated_at: iso } });
        return changes;
      }
      const address = text.trim() || null;
      // The person's own address follows, unless this visit was somewhere else to begin with.
      const same = !lead.address || (a.kind !== 'virtual' && (a.address === null || a.address === lead.address));
      const changes = same ? editPerson(lead, { address }, existing, ctx) : emptyChanges();
      if (a.kind === 'virtual') {
        changes.update.appointments.push({ id: a.id, patch: { kind: 'visit', address, updated_at: iso } });
        const slot = a.slot ? slotForAnyTime(a.day, a.slot, ctx.schedule) : null;
        addRouteStop({ leadId: lead.id, appointmentId: a.id, day: a.day, arrival: a.exact_time, start: slot?.start, end: slot?.end }, existing, ctx, changes);
      } else changes.update.appointments.push({ id: a.id, patch: { address, lat: null, lng: null, updated_at: iso } });
      return changes;
    }
  }
}

/** Their bookings that are still to come, soonest first. Forms don't count, and a time today that has passed doesn't either: he may have been there. */
export function bookingsAhead<T extends Pick<Appointment, 'lead_id' | 'status' | 'kind' | 'day' | 'slot' | 'exact_time'>>(leadId: string | null, appointments: readonly T[], now: Date): T[] {
  if (!leadId) return [];
  const today = toISODate(now);
  const at = (a: T) => a.exact_time ?? a.slot ?? '23:59';
  return appointments
    .filter((a) => a.lead_id === leadId && a.status === 'booked' && !isForm(a.kind) && (a.day > today || (a.day === today && at(a) > clockOf(now))))
    .sort((a, b) => a.day.localeCompare(b.day) || at(a).localeCompare(at(b)));
}

/** Off the sheet. The seat is free again; the person and their history stay. */
export const takeOff = (a: Appointment, existing: ExistingStops, ctx: Ctx): ChangeSet => cancelAppointment(a, existing, ctx);

// ------------------------------------------------------------------ the phone's time buttons

export interface OpenTime extends Landing {
  exact: HHMM;
  near: NearHint | null;
}

/**
 * One time to offer in each slot that still has room: the start, or the next
 * half hour nobody has. Times close to a stop come first, then the clock.
 */
export function openTimes(day: ISODate, appointments: readonly (SeatHolder & { exact_time?: HHMM | null })[], near: ReadonlyMap<HHMM, NearHint>, now: Date, schedule: Schedule = DEFAULT_SCHEDULE): OpenTime[] {
  const past = day === toISODate(now) ? toMinutes(clockOf(now)) : -1;
  const out: OpenTime[] = [];
  for (const slot of slotsForDay(day, schedule)) {
    const seat = firstOpenSeat(day, slot.key, appointments, schedule);
    if (seat === null) continue;
    const [from, to] = [toMinutes(slot.start), toMinutes(slot.end)];
    const taken = appointments.filter((a) => a.day === day && a.slot === slot.key && holdsSeat(a));
    const used = new Set(taken.map((a) => (a.exact_time ? toMinutes(a.exact_time) : from)));
    const tries: number[] = [];
    for (let t = from; t < to; t += 30) if (t > past) tries.push(t);
    const pick = tries.find((t) => !used.has(t)) ?? tries[0];
    if (pick === undefined) continue;
    out.push({ day, slot: slot.key, seat, exact: fromMinutes(pick), near: near.get(slot.key) ?? null });
  }
  return out.sort((a, b) => (a.near ? a.near.minutes : 999) - (b.near ? b.near.minutes : 999) || a.exact.localeCompare(b.exact));
}

/** Two times to offer out loud: the first two open ones, for the script's "would 5:30 or 7:00 work". */
export function offerTimes(day: ISODate, appointments: readonly (SeatHolder & { exact_time?: HHMM | null })[], near: ReadonlyMap<HHMM, NearHint>, now: Date, schedule?: Schedule): [HHMM, HHMM] | null {
  const open = openTimes(day, appointments, near, now, schedule);
  if (open.length < 2) return null;
  const two = [open[0]!.exact, open[1]!.exact].sort() as [HHMM, HHMM];
  return two;
}

/** The days on the screen: the next two he books on, plus one he picked or typed. */
export function shownDays(today: ISODate, next: readonly ISODate[], extra: ISODate | null): ISODate[] {
  return [...new Set([...next.slice(0, 2), ...(extra && extra >= today ? [extra] : [])])].sort();
}

export { findSlot, isBookingDay };
