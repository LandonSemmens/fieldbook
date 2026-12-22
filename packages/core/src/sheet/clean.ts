/**
 * Sorts out what he wrote. His sheet has its own shorthand (PLAN.md, "His day
 * sheet"): the Sponsor column mixes the sponsor, "Pos", cars, houses and call
 * notes; "CB Monday" is a callback; "IDK" is a name part he doesn't know; two
 * names are one household; a restaurant can stand in for an address.
 *
 * tidyRow() makes the six fields on the review screen. meaningOf() reads those
 * same fields when he confirms, so what he sees (and fixes) is what is saved.
 * Pure text rules: no reader does any of this itself.
 */
import { addDays, type HHMM, type ISODate, formatTime, isHHMM, toMinutes, weekday } from '../dates';
import { normalizePhone } from '../duplicates';
import { refusedAs } from '../facts';
import { findSlot, type Schedule, slotAt, slotForAnyTime, slotForTime, slotsForDay, slotText } from '../slots';
import type { Quad, ReadRow, SheetReading } from './reading';

/** The six fields on the review screen. */
export const FIELDS = ['time', 'name', 'address', 'phone', 'sponsor', 'notes'] as const;
export type FieldKey = (typeof FIELDS)[number];

/** Below this a reader's field is marked "Check". */
export const CHECK_BELOW = 0.8;

/** One row on the review screen: plain text he can edit, and why a field is marked "Check". */
export interface TidyRow {
  /** Slot key ('17:00'), or null when the printed label couldn't be read. */
  slot: HHMM | null;
  fields: Record<FieldKey, string>;
  /** Field -> why it needs a look. Missing = fine. */
  check: Partial<Record<FieldKey, string>>;
  box: Quad | null;
}

export interface CallbackWish {
  /** Weekday he wrote (0 = Sunday), or null for a bare "CB". */
  weekday: number | null;
}

/** What the six fields mean, worked out when he confirms. */
export interface RowMeaning {
  slot: HHMM | null;
  exactTime: HHMM | null;
  name: string;
  /** One household, up to two names. */
  names: string[];
  address: string | null;
  phone: string | null;
  possible: boolean;
  sponsor: string | null;
  virtual: boolean;
  spotIt: string | null;
  notes: string | null;
  callback: CallbackWish | null;
  /** "DNC": no phone calls. The visit on the sheet still stands. */
  doNotCall: boolean;
}

const SEP = ' · ';
const HOUSEHOLD = 'one household, two names';

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const upperFirst = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
/** Removes ~~struck~~ or [crossed out] text a reader may have copied anyway. */
const unstruck = (s: string) => s.replace(/~~.*?~~/g, ' ').replace(/[[(](?:crossed out|scribbled|illegible|struck)[^\])]*[\])]/gi, ' ');

// ---------------------------------------------------------------- slots and times

/** "5pm-6pm", "5-6 pm", "11am–12pm" -> the slot's start, '17:00'. */
export function parseSlotLabel(label: string): { start: HHMM; saturday: boolean | null } | null {
  const m = /(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?\s*(?:-|–|—|to)\s*(\d{1,2})(?::[0-5]\d)?\s*(am|pm)?/i.exec(label);
  if (!m) return null;
  const from = Number(m[1]);
  const to = Number(m[4]);
  const minutes = m[2] ?? '00';
  if (from < 1 || from > 12 || to < 1 || to > 12) return null;
  const endAp = (m[5] ?? m[3])?.toLowerCase();
  const startAp = (m[3] ?? (from === 11 && to === 12 && endAp === 'pm' ? 'am' : endAp))?.toLowerCase();
  // No am or pm at all: 8 to 11 only exist in the morning on his Saturday sheet; "8-9" is the exception and stays pm.
  const pm = startAp ? startAp === 'pm' : !(from >= 9 && from <= 11);
  const hour = (from % 12) + (pm ? 12 : 0);
  const saturday = hour < 12 || (hour === 12 && to === 1) || hour === 13 || hour === 14 ? true : hour >= 16 || (hour === 12 && to === 3) ? false : null;
  return { start: `${String(hour).padStart(2, '0')}:${minutes}`, saturday };
}

/** Which of his two sheets this is, from its printed labels. Null when they don't say. */
export function sheetKind(rows: readonly Pick<ReadRow, 'slot'>[]): 'weekday' | 'saturday' | null {
  let sat = 0;
  let week = 0;
  for (const r of rows) {
    const s = parseSlotLabel(r.slot)?.saturday;
    if (s === true) sat++;
    else if (s === false) week++;
  }
  return sat === week ? null : sat > week ? 'saturday' : 'weekday';
}

/**
 * A time as he writes it, next to its slot: "5:30", "530", "5 30", "7pm", or
 * just the minutes written over the label (":30", "30"). Null if it isn't one.
 */
export function parseWrittenTime(text: string, slot: HHMM | null): HHMM | null {
  const t = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (slot) {
    const mins = /^:?([0-5][05])$/.exec(t);
    if (mins && Number(mins[1]) > 12) return `${slot.slice(0, 2)}:${mins[1]}`;
  }
  const m = /^(\d{1,2})(?:[:. ]?([0-5]\d))?\s*(a|p|am|pm|a\.m\.|p\.m\.)?$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  if (h < 1 || h > 12) return null;
  const mm = m[2] ?? '00';
  const base = h % 12;
  let hour: number;
  if (m[3]) hour = base + (m[3].startsWith('p') ? 12 : 0);
  else if (slot) {
    // No am or pm: whichever is closer to the printed slot.
    const at = toMinutes(slot);
    hour = Math.abs(base * 60 - at) <= Math.abs((base + 12) * 60 - at) ? base : base + 12;
  } else hour = h >= 8 && h <= 11 ? base : base + 12;
  const out = `${String(hour).padStart(2, '0')}:${mm}`;
  return isHHMM(out) ? out : null;
}

/** What the Time box shows: the exact time, or the slot when he wrote none. */
export function timeText(day: ISODate, slot: HHMM | null, exact: HHMM | null, schedule?: Schedule): string {
  if (exact) {
    const t = formatTime(exact);
    return t.includes(':') ? t : t.replace(' ', ':00 ');
  }
  const s = slot ? slotAt(day, slot, schedule) : null;
  return s ? slotText(s) : '';
}

/** Reads the Time box back: a clock time, or a slot like "4–5 pm". */
export function parseTimeField(day: ISODate, text: string, near: HHMM | null = null, schedule?: Schedule): { slot: HHMM | null; exactTime: HHMM | null } {
  const label = slotsForDay(day, schedule).find((s) => slotText(s) === text.trim());
  if (label) return { slot: label.key, exactTime: null };
  const asSlot = parseSlotLabel(text);
  if (asSlot) return { slot: slotAt(day, asSlot.start, schedule)?.key ?? null, exactTime: null };
  const exact = parseWrittenTime(text, near ?? slotsForDay(day, schedule)[0]?.key ?? null);
  // Outside the usual times he has to say am or pm, so a slip doesn't book the middle of the night.
  const slot = exact ? (/[ap]\.?m?\.?$/i.test(text.trim()) ? slotForAnyTime(day, exact, schedule) : slotForTime(day, exact, schedule)) : null;
  return slot ? { slot: slot.key, exactTime: exact } : { slot: null, exactTime: null };
}

function tidyTime(day: ISODate, printed: HHMM | null, written: string, schedule?: Schedule): { slot: HHMM | null; text: string; why?: string } {
  const own = printed ? slotAt(day, printed, schedule) : null;
  const exact = parseWrittenTime(written, printed);
  // The app prints a row for an unusual hour, so one can come back in a photo. Always marked to check.
  if (own && !findSlot(day, own.key, schedule)) {
    const at = exact && slotForAnyTime(day, exact, schedule).key === own.key ? exact : null;
    return { slot: own.key, text: timeText(day, own.key, at, schedule), why: `${slotText(own)} is outside the usual times.` };
  }
  if (!written.trim()) return own ? { slot: own.key, text: timeText(day, own.key, null, schedule) } : { slot: null, text: '', why: 'No time found for this row.' };
  if (!exact) return { slot: own?.key ?? null, text: own ? timeText(day, own.key, null, schedule) : '', why: `"${squash(written)}" is written by the time.` };
  const slot = slotForTime(day, exact, schedule);
  if (!slot) return { slot: own?.key ?? null, text: own ? timeText(day, own.key, null, schedule) : '', why: `${formatTime(exact)} is written, but the sheet has no slot then.` };
  if (own && slot.key !== own.key) return { slot: slot.key, text: timeText(day, slot.key, exact, schedule), why: `Written in the ${slotText(own)} row.` };
  return { slot: slot.key, text: timeText(day, slot.key, exact, schedule) };
}

// ---------------------------------------------------------------- names, phones, addresses

const UNKNOWN_PART = /^(?:idk|i\.d\.k\.?|\?+|unknown)$/i;

/** "Polly/Ed Grant", "Polly + Ed Grant" -> "Polly & Ed Grant". IDK stays, in capitals. */
export function tidyName(text: string): { name: string; names: string[] } {
  const parts = squash(text)
    .replace(/\s*(?:\/|\+|&|\band\b)\s*/gi, ' & ')
    .split(' & ')
    .map((p) => p.split(' ').map((w) => (UNKNOWN_PART.test(w) ? 'IDK' : upperFirst(w))).join(' ').trim())
    .filter(Boolean);
  return { name: parts.join(' & '), names: parts };
}

const phoneLike = /\+?\d[\d\s().-]*\d|\d/g;

/** Area code 251 is added to a 7-digit number. With two numbers in the box, the last one is the rewrite. */
export function tidyPhone(text: string): { phone: string; why?: string } {
  const raw = squash(unstruck(text));
  if (!raw) return { phone: '', why: 'None written.' };
  const pieces = raw.split(/\s\/\s|\n|,|;/).flatMap((p) => p.match(phoneLike) ?? []);
  const good = pieces.map((p) => normalizePhone(p)).filter((p): p is string => p !== null);
  const digits = normalizePhone(raw) ?? good.at(-1) ?? null;
  if (!digits) return { phone: raw, why: `That has ${raw.replace(/\D/g, '').length} digits, not 10.` };
  const phone = `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (new Set(good).size > 1) return { phone, why: 'Two numbers are written here.' };
  if (!digits.startsWith('251')) return { phone, why: 'Not a 251 number.' };
  return { phone };
}

const ROAD_WORDS: Record<string, string> = {
  rd: 'Rd', road: 'Rd', st: 'St', street: 'St', dr: 'Dr', drive: 'Dr', ln: 'Ln', lane: 'Ln', ct: 'Ct', court: 'Ct', cir: 'Cir',
  circle: 'Cir', ave: 'Ave', avenue: 'Ave', blvd: 'Blvd', hwy: 'Hwy', pl: 'Pl', pkwy: 'Pkwy', trl: 'Trl', ter: 'Ter',
  highway: 'Hwy', parkway: 'Pkwy', trail: 'Trl', terrace: 'Ter', way: 'Way', loop: 'Loop',
};
const COMPASS = new Set(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']);

/** Capitals and short road words. No city or ZIP is ever added, and a place name ("Eastside Diner") is fine as it is. */
export function tidyAddress(text: string): string {
  return squash(text.replace(/\s\/\s/g, ' '))
    .split(' ')
    .map((w, i) => {
      const key = w.toLowerCase().replace(/[.,]$/, '');
      if (i > 0 && ROAD_WORDS[key]) return ROAD_WORDS[key];
      if (i > 0 && COMPASS.has(key)) return key.toUpperCase();
      return upperFirst(w);
    })
    .join(' ');
}

// ---------------------------------------------------------------- the mixed columns

const POSSIBLE = /(?<![a-z])p\.?\s?o\.?\s?s(?:sible)?(?![a-z])\.?/gi;
const VIRTUAL = /(?<![a-z])virt(?:ual)?(?![a-z])\.?/gi;
/** "DNC", "do not call". "Don't call before 5" is only a note. */
const DO_NOT_CALL = /(?<![a-z])(?:d\.?n\.?c\.?|(?:do not|don['’]?t) (?:call|phone)(?: back)?)(?![a-z])(?! (?:before|after|until|till|at|on|in|from|during|today|tonight|tomorrow|this|her|him|his|the)\b)/gi;
const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY_WORD = 'sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?';
const CALLBACK = new RegExp(`(?<![a-z])(?:c\\.?b\\.?|call\\s?back)(?![a-z])(?:\\s*(?:on\\s+)?(${DAY_WORD})(?![a-z]))?`, 'gi');

const RELATIONS: Record<string, string> = {
  sis: 'sister', bro: 'brother', hubby: 'husband', gma: 'grandma', gpa: 'grandpa', bff: 'friend',
};
const RELATION_WORDS = new Set([
  'dad', 'mom', 'mother', 'father', 'sister', 'brother', 'wife', 'husband', 'son', 'daughter', 'cousin', 'aunt', 'uncle', 'niece', 'nephew',
  'grandma', 'grandpa', 'grandson', 'granddaughter', 'friend', 'neighbor', 'boss', 'coworker', 'boyfriend', 'girlfriend', 'roommate', 'stepdad', 'stepmom',
  'parents', 'fiance', 'fiancee', 'ex', ...Object.keys(RELATIONS),
]);

const COLORS = 'black|white|gray|grey|silver|red|blue|green|tan|brown|gold|yellow|orange|maroon|beige|dark|light';
const MAKES =
  'acura|audi|bmw|buick|cadillac|chevy|chevrolet|chrysler|dodge|ford|gmc|honda|hyundai|infiniti|jeep|kia|lexus|lincoln|mazda|mercedes|mitsubishi|nissan|pontiac|ram|subaru|tesla|toyota|volkswagen|vw|volvo|' +
  'altima|camry|civic|corolla|accord|tahoe|silverado|f-?150|mustang|charger|tacoma|tundra|explorer|wrangler|rogue|sentra|malibu|impala';
const VEHICLES = 'car|truck|suv|van|minivan|jeep|motorcycle|trailer|camper|rv|boat|sedan|pickup';
const HOMES = 'house|home|trailer|apartment|apt|duplex|mobile home|porch|fence|gate|mailbox|driveway|garage|shutters|door|roof|yard|pool|flag|ramp|deck|carport';
const HOME_LOOKS = 'brick|wood|wooden|big|small|little|corner|end|two[- ]story|2[- ]story|single|double|wide|new|old|metal|tin|chain[- ]link|century|vinyl|stone';
const WORD = new RegExp(`^(?:${COLORS}|${MAKES}|${VEHICLES}|${HOMES}|${HOME_LOOKS}|w|with|and|&|in|the|on|a|front)$`, 'i');
const ANCHOR = new RegExp(`^(?:${MAKES}|${VEHICLES}|${HOMES})$`, 'i');
/** A vehicle word followed by one of these is a job or a sentence, not something to look for: "truck driver". */
const NOT_SPOT_AFTER = /^(?:driver|driving|salesman|payment|insurance|call|phone|alone|owner|tomorrow|today|later|for)$/i;
const CALL_WORDS =
  /\b(?:seen|see|resch?ed\w*|res?ced\w*|call|called|text|texted|shoot|answer|voicemail|vm|show|home|ready|works?|working|after|before|kids?|insurance|agent|policy|asked|wants?|needs?|has|have|bring|first|later|tomorrow|today|not|no|wasn'?t|didn'?t|don'?t|can'?t|driver|retired|married|single|only|early|late|busy|sick|dnc|start|head)\b/i;

/** Splits a box into what sits apart on the paper: " / ", new lines, semicolons, middle dots. Commas stay ("Kim Fuller, sister"). */
const pieces = (s: string) => s.split(/\s*(?:\n|;|·|\s\/\s)\s*/).map(squash).filter(Boolean);

interface Sorted {
  possible: boolean;
  virtual: boolean;
  callback: CallbackWish | null;
  doNotCall: boolean;
  sponsor: string[];
  spot: string[];
  notes: string[];
  /** Something about health was written. It is dropped here and never kept (PLAN.md, "Hard rules"). */
  health: boolean;
}

function tidySponsor(text: string): string {
  const words = text.replace(/\.$/, '').split(' ');
  const last = words.at(-1)!.toLowerCase().replace(/[.,]$/, '');
  if (!RELATION_WORDS.has(last)) return words.map(upperFirst).join(' ');
  const relation = RELATIONS[last] ?? last;
  const who = words.slice(0, -1).map((w) => upperFirst(w.replace(/,$/, ''))).join(' ');
  return who ? `${who}, ${relation}` : upperFirst(relation);
}

/** Pulls car and house words out of a piece: "red Nissan", "brick house", "big trailer". The rest comes back. */
function takeSpot(piece: string): { spot: string[]; rest: string } {
  const words = piece.split(' ');
  const spot: string[] = [];
  const rest: string[] = [];
  let run: string[] = [];
  const close = (next: string | undefined) => {
    // Little words at the end belong to what follows.
    const tail: string[] = [];
    while (run.length && /^(?:w|with|and|&|in|the|on|a|front)$/i.test(run.at(-1)!)) tail.unshift(run.pop()!);
    if (run.some((w) => ANCHOR.test(bare(w))) && !(next && NOT_SPOT_AFTER.test(bare(next)) && !tail.length)) spot.push(run.join(' '));
    else rest.push(...run);
    rest.push(...tail);
    run = [];
  };
  for (const w of words) {
    if (WORD.test(bare(w)) || /^(?:house|home)\/\S+/i.test(w)) run.push(w);
    else {
      close(w);
      rest.push(w);
    }
  }
  close(undefined);
  return { spot, rest: squash(rest.join(' ')) };
}
const bare = (w: string) => w.replace(/^[^\w&]+|[^\w&]+$/g, '');

function sort(text: string, column: 'sponsor' | 'notes', into: Sorted) {
  // Before callbacks, or "do not call back" would ask for one.
  let left = unstruck(text).replace(DO_NOT_CALL, () => {
    into.doNotCall = true;
    return ' / ';
  });
  left = left.replace(CALLBACK, (_, day: string | undefined) => {
    const wd = day ? DAY_NAMES.findIndex((d) => d.startsWith(day.toLowerCase().slice(0, 3))) : null;
    if (!into.callback || (into.callback.weekday === null && wd !== null)) into.callback = { weekday: wd };
    return ' / ';
  });
  left = left.replace(POSSIBLE, () => {
    into.possible = true;
    return ' / ';
  });
  left = left.replace(VIRTUAL, () => {
    into.virtual = true;
    return ' / ';
  });
  for (const piece of pieces(left)) {
    const words = piece.replace(/^[\s.,/-]+|[\s,/-]+$/g, '');
    if (!/[a-z0-9]/i.test(words)) continue;
    if (refusedAs(words) === 'health') {
      into.health = true;
      continue;
    }
    const { spot, rest } = takeSpot(words);
    into.spot.push(...spot);
    const said = rest.replace(/^[\s.,/-]+|[\s,/-]+$/g, '');
    if (!/[a-z0-9]/i.test(said)) continue;
    const list = said.split(' ');
    const hasRelation = list.some((w) => RELATION_WORDS.has(bare(w).toLowerCase()));
    const nameLike = list.length <= 3 && list.every((w) => /^[A-Z][\w'’.-]*,?$/.test(w)) && !CALL_WORDS.test(said);
    if (column === 'sponsor' && !/\d/.test(said) && !CALL_WORDS.test(said) && (hasRelation || nameLike)) into.sponsor.push(tidySponsor(said));
    else into.notes.push(said);
  }
}

/** Sponsor, Notes and stray words by the name, sorted into what each one is. */
export function sortCells(sponsor: string, notes: string): Sorted {
  const into: Sorted = { possible: false, virtual: false, callback: null, doNotCall: false, sponsor: [], spot: [], notes: [], health: false };
  sort(sponsor, 'sponsor', into);
  sort(notes, 'notes', into);
  return into;
}

const callbackText = (cb: CallbackWish) => (cb.weekday === null ? 'Callback' : `Callback ${upperFirst(DAY_NAMES[cb.weekday]!)}`);

/** Takes "DNC" and "CB Monday" off a name, an address or a phone number. */
function splitName(text: string): { name: string; extra: string } {
  let extra = '';
  const take = (m: string) => {
    extra += ` / ${m}`;
    return ' ';
  };
  const name = unstruck(text)
    .replace(DO_NOT_CALL, take)
    .replace(CALLBACK, take)
    .replace(/\s\/\s*(?=$)|^\s*\/\s/g, ' ');
  return { name: squash(name), extra };
}

// ---------------------------------------------------------------- one row

/** One read row -> the six fields on the review screen, with unsure ones marked. */
export function tidyRow(row: ReadRow, day: ISODate, schedule?: Schedule): TidyRow {
  const check: TidyRow['check'] = {};
  const c = row.cells;
  const unsure = (field: FieldKey) => {
    if (c[field].text.trim() && c[field].confidence < CHECK_BELOW) check[field] = 'The reader wasn’t sure.';
  };
  FIELDS.forEach(unsure);

  const printed = parseSlotLabel(row.slot);
  const time = tidyTime(day, printed?.start ?? null, c.time.text, schedule);
  if (time.why) check.time = time.why;

  const split = splitName(c.name.text);
  const { name, names } = tidyName(split.name);
  if (!name) check.name = 'No name found.';

  const place = splitName(c.address.text);
  const number = splitName(c.phone.text);
  const address = tidyAddress(place.name);
  const phone = tidyPhone(number.name);
  if (phone.why) check.phone = phone.why;

  const s = sortCells(c.sponsor.text, `${c.notes.text}${split.extra}${place.extra}${number.extra}`);
  if (!address && !s.virtual) check.address = 'None written.';
  if (s.callback && s.callback.weekday === null) check.notes ??= 'Callback, but no day is written.';
  if (s.doNotCall && (s.callback || s.virtual)) check.notes = 'Do not call, but a call is written here too.';
  if (s.health) check.notes = 'Something about health was left out.';

  const notes = [
    ...(s.doNotCall ? ['Do not call'] : []),
    ...(s.virtual ? ['Virtual'] : []),
    ...s.spot.map(upperFirst),
    ...s.notes.map(upperFirst),
    ...(s.callback ? [callbackText(s.callback)] : []),
    ...(names.length > 1 ? [HOUSEHOLD] : []),
  ];
  return {
    slot: time.slot,
    fields: {
      time: time.text,
      name,
      address,
      phone: phone.phone,
      sponsor: [...s.sponsor, ...(s.possible ? ['Possible'] : [])].join(SEP),
      notes: notes.join(SEP),
    },
    check,
    box: row.box,
  };
}

export const tidySheet = (reading: Pick<SheetReading, 'rows'>, day: ISODate, schedule?: Schedule): TidyRow[] => reading.rows.map((r) => tidyRow(r, day, schedule));

/** Reads the six fields back, after any fixing. The same rules, so an edit counts the same as what was read. */
export function meaningOf(fields: Record<FieldKey, string>, day: ISODate, near: HHMM | null = null, schedule?: Schedule): RowMeaning {
  const { name, names } = tidyName(fields.name);
  const s = sortCells(fields.sponsor, fields.notes);
  const phone = normalizePhone(fields.phone);
  return {
    ...parseTimeField(day, fields.time, near, schedule),
    name,
    names,
    address: squash(fields.address) || null,
    phone: phone ? `${phone.slice(0, 3)}-${phone.slice(3, 6)}-${phone.slice(6)}` : squash(fields.phone) || null,
    possible: s.possible,
    sponsor: s.sponsor.join(SEP) || null,
    virtual: s.virtual,
    spotIt: s.spot.join(', ') || null,
    notes: s.notes.filter((n) => n.toLowerCase() !== HOUSEHOLD).join(SEP) || null,
    callback: s.callback,
    doNotCall: s.doNotCall,
  };
}

/** The first such weekday after the sheet's day. "CB Monday" on a Thursday sheet is the coming Monday. */
export function callbackDay(sheetDay: ISODate, wish: CallbackWish): ISODate | null {
  if (wish.weekday === null) return null;
  let d = addDays(sheetDay, 1);
  while (weekday(d) !== wish.weekday) d = addDays(d, 1);
  return d;
}
