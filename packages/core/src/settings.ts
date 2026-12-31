/**
 * His settings: how Fieldbook is set up for him, one row per person, synced.
 *
 * Every default is what the app did before settings existed, so nothing
 * changes until he changes it. A group that can't be read (an older version,
 * a typo) falls back to its default and the rest are kept: opening the app
 * never fails on a setting.
 *
 * Settings belong to the signed-in agent. They are never something an AI app
 * can read through a write tool or change: the connector has no tool for them
 * and the database refuses an AI app's write (limit_ai_apps).
 */
import type { CallingHours } from './open-on';
import { isHHMM, type ISODate, isISODate, toMinutes } from './dates';
import { DEFAULT_REBUTTALS, REBUTTAL_KINDS, type RebuttalKind, type RebuttalSettings } from './rebuttals';
import type { ReminderOptions } from './reminders';
import { type Setting, TEXT_STYLES, type TextStyle, type VisitOutcome } from './schema';
import { isWeekend, MOST_SEATS, rangesProblem, type Schedule, scheduleProblem, type SlotRange } from './slots';

export const GROUPS = ['schedule', 'messages', 'reminders', 'look', 'menus', 'lists', 'outcomes', 'driving', 'printed', 'confirm', 'goals', 'recording', 'rebuttals', 'history', 'callScreen'] as const;
export type GroupId = (typeof GROUPS)[number];

export const GROUP_WORDS: Record<GroupId, { title: string; line: string }> = {
  schedule: { title: 'Schedule', line: 'The days you book, your time slots, and how many people share a slot.' },
  messages: { title: 'GroupMe messages', line: 'How the message you copy reads: wording, line order, short words, and ottn.' },
  reminders: { title: 'Reminders', line: 'How early Fieldbook reminds you, what about, and the morning line.' },
  look: { title: 'Look', line: 'Light or dark, text size, the color of buttons, and how tight the lists are.' },
  menus: { title: 'Menus', line: 'Which tabs show, their order, and where Fieldbook opens.' },
  lists: { title: 'Lists and stats', line: 'Which columns and which numbers you see.' },
  outcomes: { title: 'Outcomes', line: 'The buttons for how a visit went: rename them, hide them, or add your own.' },
  driving: { title: 'Driving', line: 'Which map app Directions opens, where your day starts, and time between stops.' },
  printed: { title: 'Printed sheet', line: 'Your name and “Your why” on the sheet, and the blank rows in each slot.' },
  confirm: { title: 'Texts', line: 'Reminders, thank yous and first drafts: which ones, when they are ready, and what they say.' },
  goals: { title: 'Goals and numbers', line: 'What to aim for each week, and which numbers show. Only you see them.' },
  recording: { title: 'Call recording', line: 'It records when you press Record. What to know about asking people first.' },
  rebuttals: { title: 'Rebuttals', line: 'What to say when someone pushes back on a call, and the AI line.' },
  history: { title: 'Numbers you called', line: 'How long Fieldbook remembers people who never booked, and clearing one number.' },
  callScreen: { title: 'Call screen', line: 'What shows around the day sheet while you call.' },
};

// ---------------------------------------------------------------- the shape

export interface ScheduleSettings {
  /** 0 is Sunday, 6 is Saturday. */
  days: number[];
  weekday: SlotRange[];
  weekend: SlotRange[];
  /** Single days with hours of their own. Left out when there are none. */
  dayHours?: Record<ISODate, SlotRange[]>;
  seats: number;
  visitMinutes: number;
}
export interface MessageSettings {
  /** Whether "ottn" is on when the message starts. */
  ottn: 'ask' | 'always' | 'never';
  /** The short words that stand in for {virt} and {ottn}. */
  virtWord: string;
  ottnWord: string;
  /** The GroupMe page, in More. Off: the message is still there to copy after a visit. */
  page: boolean;
}
export interface ReminderSettings {
  minutes: number;
  virtuals: boolean;
  callbacks: boolean;
  visits: boolean;
  /** Days before the 1-year date that someone already shows as due for a check-in. 0 is on the date. */
  checkinDays: number;
  /** The morning line on Today, and a reminder with the day's numbers at `briefingAt`. */
  briefing: boolean;
  briefingAt: string;
  /** A late or early call asks once more before it dials. Off: it never asks. */
  guard: boolean;
  noCallBefore: string;
  noCallAfter: string;
}
export const TEXT_SIZES = ['small', 'normal', 'large', 'larger'] as const;
export const DENSITIES = ['roomy', 'compact'] as const;
/** paper: the usual. navy is dark whatever the light or dark choice is. */
export const STYLES = ['paper', 'clean', 'navy', 'sun'] as const;
export type LookStyle = (typeof STYLES)[number];
export const ACCENTS = ['blue', 'teal', 'purple', 'graphite'] as const;
/** Light or dark is kept on each device (theme.ts): the phone in the sun and the PC at night can differ. */
export interface LookSettings {
  textSize: (typeof TEXT_SIZES)[number];
  accent: (typeof ACCENTS)[number];
  density: (typeof DENSITIES)[number];
  style: LookStyle;
}
/** "Opens first" when the app picks: by his calling hours and the visits near now (open-on.ts). */
export const OPENS_BY_TIME = 'auto';
export const PHONE_TAB_IDS = ['field', 'calls', 'knock', 'leads'] as const;
export const DESKTOP_SECTION_IDS = ['calls', 'field', 'knock', 'leads', 'review', 'scripts', 'groupme', 'ask', 'more', 'settings'] as const;
export interface MenuSettings {
  /** The phone's tabs, in order. More is always last. */
  phoneOrder: string[];
  phoneHidden: string[];
  phoneFirst: string;
  desktopOrder: string[];
  desktopHidden: string[];
  desktopFirst: string;
  /** When he sits down to call. */
  calling: CallingHours;
}
export const LEAD_COLUMNS = ['phone', 'where', 'status', 'has', 'ask'] as const;
export const STAT_IDS = ['dials', 'talked', 'booked'] as const;
export interface ListSettings {
  leadColumns: string[];
  stats: string[];
}
export interface ExtraOutcome {
  id: string;
  label: string;
  /** Lines with {slot} {virt} {day} {bb} {ottn}, like the built-in wording. */
  body: string;
}
export interface OutcomeSettings {
  names: Partial<Record<VisitOutcome, string>>;
  hidden: VisitOutcome[];
  extra: ExtraOutcome[];
}
export const MAP_APPS = ['google', 'apple', 'waze'] as const;
export interface DrivingSettings {
  mapApp: (typeof MAP_APPS)[number];
  startAddress: string;
  startLat: number | null;
  startLng: number | null;
  extraMinutes: number;
}
export interface PrintedSettings {
  name: string;
  why: string;
  blankRows: number;
}

export const TEXT_BODIES = ['reschedule', 'confirm', 'remind', 'thanks', 'draftSoon', 'draftDay'] as const;
export type TextBody = (typeof TEXT_BODIES)[number];
/** The texts he sends (texts.ts). Saved under "confirm", the name it had when there was only one. */
export interface ConfirmSettings {
  /** The reminder the evening before a visit. */
  on: boolean;
  /** The reminder the morning of it. */
  dayOf: boolean;
  thanks: boolean;
  draft: boolean;
  /** What each reminder asks for, until he changes one person's. */
  before: TextStyle;
  of: TextStyle;
  /** How many days ahead the first draft text goes. 0: only on the day. */
  draftDays: number;
  morningAt: string;
  eveningAt: string;
  /** Tell him when they are ready. */
  alerts: boolean;
  /** With {first} {me} {visit} {when} {day} {time} {address} (confirm.ts). */
  words: Record<TextBody, string>;
}
export interface GoalSettings {
  on: boolean;
  dials: number;
  /** Presets, from calls and from doors. */
  booked: number;
  /** Presentations: people he met. */
  met: number;
  refs: number;
  signed: number;
  /** The day's numbers at the top of each page. */
  numbers: boolean;
  /** The Best times page, in More. */
  best: boolean;
}
/**
 * A call is recorded when he presses Record for that call, and at no other time, unless he turns this on. Call Review
 * is told the same, so it doesn't start one by itself either.
 */
export interface RecordingSettings {
  /** Every call he starts in Fieldbook, by itself. */
  auto: boolean;
}

/** What is around the day sheet on the Calls page. */
export const CALL_PIECES = ['pushback', 'record', 'script', 'list'] as const;
export type CallPiece = (typeof CALL_PIECES)[number];
export type CallScreenSettings = Record<CallPiece, boolean>;

/** The private call history (called-before.ts). Only you ever see it. */
export interface HistorySettings {
  /** Months after which a call to someone who never booked loses its number, name and note. 0 is never. Dials stay counted. */
  forgetMonths: number;
  /** "Someone else has this number now": the number (10 digits) and when he said so. What came before it is not brought up again. */
  released: Record<string, string>;
}

export const FORGET_CHOICES = [3, 6, 12, 0] as const;

export interface Settings {
  schedule: ScheduleSettings;
  messages: MessageSettings;
  reminders: ReminderSettings;
  look: LookSettings;
  menus: MenuSettings;
  lists: ListSettings;
  outcomes: OutcomeSettings;
  driving: DrivingSettings;
  printed: PrintedSettings;
  confirm: ConfirmSettings;
  goals: GoalSettings;
  recording: RecordingSettings;
  rebuttals: RebuttalSettings;
  history: HistorySettings;
  callScreen: CallScreenSettings;
}

/** What the reminder said before there were three kinds. */
const OLD_BODY = 'Hi {first}, this is {me}. Just confirming our visit {day} at {time}, {address}. See you then!';
const REMINDER = 'Hi {first}, it’s {me}. A reminder about our {visit} {when} at {address}.';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Exactly what the app did before settings existed. */
export const DEFAULT_SETTINGS: Settings = {
  schedule: { days: [1, 2, 3, 4, 5, 6], weekday: [{ start: '12:00', end: '15:00' }, ...[15, 16, 17, 18, 19, 20].map((h) => ({ start: `${h}:00`, end: `${h + 1}:00` }))], weekend: [8, 9, 10, 11, 12, 13, 14, 15].map((h) => ({ start: `${String(h).padStart(2, '0')}:00`, end: `${String(h + 1).padStart(2, '0')}:00` })), seats: 3, visitMinutes: 45 },
  messages: { ottn: 'ask', virtWord: 'virt', ottnWord: 'ottn', page: false },
  reminders: { minutes: 10, virtuals: true, callbacks: true, visits: true, checkinDays: 0, briefing: true, briefingAt: '07:30', guard: true, noCallBefore: '08:00', noCallAfter: '21:00' },
  look: { textSize: 'normal', accent: 'blue', density: 'roomy', style: 'paper' },
  menus: {
    phoneOrder: [...PHONE_TAB_IDS],
    phoneHidden: [],
    phoneFirst: OPENS_BY_TIME,
    desktopOrder: [...DESKTOP_SECTION_IDS],
    // One tap further, in More.
    desktopHidden: ['scripts', 'groupme', 'ask', 'settings'],
    desktopFirst: OPENS_BY_TIME,
    calling: { days: [1, 4], start: '12:00', end: '21:00' },
  },
  lists: { leadColumns: [...LEAD_COLUMNS], stats: [...STAT_IDS] },
  outcomes: { names: {}, hidden: [], extra: [] },
  driving: { mapApp: 'google', startAddress: '', startLat: null, startLng: null, extraMinutes: 0 },
  printed: { name: '', why: '', blankRows: 2 },
  confirm: {
    on: true,
    dayOf: true,
    thanks: true,
    draft: true,
    before: 'confirm',
    of: 'remind',
    draftDays: 3,
    morningAt: '08:00',
    eveningAt: '20:30',
    alerts: true,
    words: {
      reschedule: `${REMINDER} If that time doesn’t work anymore, text me back and we’ll find a better one.`,
      confirm: `${REMINDER} Text me back YES if that still works for you.`,
      remind: `${REMINDER} See you then!`,
      thanks: 'Hi {first}, it’s {me}. Thank you for having me over today. If you ever need anything, this is my number.',
      draftSoon: 'Hi {first}, it’s {me}. A quick heads up that your first payment comes out {day}.',
      draftDay: 'Hi {first}, it’s {me}. Just letting you know your first payment comes out today. Text me if you have any questions.',
    },
  },
  // The week the training asks for. 0 leaves one out.
  goals: { on: true, dials: 0, booked: 8, met: 10, refs: 50, signed: 0, numbers: true, best: true },
  recording: { auto: false },
  rebuttals: DEFAULT_REBUTTALS,
  history: { forgetMonths: 12, released: {} },
  callScreen: { pushback: true, record: true, script: false, list: true },
};
// The schedule's defaults live in slots.ts too. Settings must equal them.
export const defaultsOf = (group: GroupId): Settings[GroupId] => clone(DEFAULT_SETTINGS[group]);

// ---------------------------------------------------------------- reading what is stored

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number, fallback: string) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const clockText = (v: unknown, fallback: string) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const int = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback);
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback);
const ids = (v: unknown, allowed: readonly string[]): string[] | null => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && allowed.includes(x)))] : null);
const ranges = (v: unknown): SlotRange[] | null =>
  Array.isArray(v) && v.every((r) => isObj(r) && typeof r.start === 'string' && typeof r.end === 'string' && isHHMM(r.start) && isHHMM(r.end))
    ? (v as SlotRange[]).map((r) => ({ start: r.start, end: r.end })).sort((a, b) => toMinutes(a.start) - toMinutes(b.start))
    : null;

/** Days with their own hours. A year of them is plenty; the oldest go first. */
const MOST_OWN_DAYS = 370;
function ownDays(v: unknown): Record<ISODate, SlotRange[]> | undefined {
  if (!isObj(v)) return undefined;
  const good = Object.keys(v)
    .filter(isISODate)
    .sort()
    .flatMap((d) => {
      const list = ranges(v[d]);
      return list?.length && !rangesProblem(list) ? [[d, list] as const] : [];
    });
  return good.length ? Object.fromEntries(good.slice(-MOST_OWN_DAYS)) : undefined;
}

/** An order that holds every id exactly once: his order first, anything he left out at the end. */
export function completeOrder(order: unknown, all: readonly string[]): string[] {
  const got = ids(order, all) ?? [];
  return [...got, ...all.filter((x) => !got.includes(x))];
}

/** What each after-visit button says until he renames it. */
export const OUTCOME_NAMES: Record<VisitOutcome, string> = {
  closed: 'Closed',
  no_show: 'No show',
  thinking: 'Thinking',
  reschedule: 'Reschedule',
  cod_signed: 'COD signed',
  opai_signed: 'OPAI signed',
};
export const outcomeName = (s: OutcomeSettings, o: VisitOutcome): string => s.names[o] ?? OUTCOME_NAMES[o];

const readers: { [G in GroupId]: (raw: unknown) => Settings[G] } = {
  schedule(raw) {
    const d = DEFAULT_SETTINGS.schedule;
    const o = isObj(raw) ? raw : {};
    const days = Array.isArray(o.days) ? [...new Set(o.days.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 6))].sort() : null;
    const dayHours = ownDays(o.dayHours);
    const s: ScheduleSettings = {
      days: days?.length ? days : clone(d.days),
      weekday: ranges(o.weekday) ?? clone(d.weekday),
      weekend: ranges(o.weekend) ?? clone(d.weekend),
      ...(dayHours ? { dayHours } : {}),
      seats: int(o.seats, 1, MOST_SEATS, d.seats),
      visitMinutes: int(o.visitMinutes, 5, 480, d.visitMinutes),
    };
    // Slots that overlap would break the board: fall back as a set.
    return scheduleProblem({ ...s, blankRows: 2 }) ? clone(d) : s;
  },
  messages(raw) {
    const d = DEFAULT_SETTINGS.messages;
    const o = isObj(raw) ? raw : {};
    const word = (v: unknown, fallback: string) => {
      const w = text(v, 20, fallback).trim().split(/\s+/)[0] ?? '';
      return /^[\w+.-]{1,20}$/.test(w) ? w : fallback;
    };
    return { ottn: oneOf(o.ottn, ['ask', 'always', 'never'], d.ottn), virtWord: word(o.virtWord, d.virtWord), ottnWord: word(o.ottnWord, d.ottnWord), page: bool(o.page, d.page) };
  },
  reminders(raw) {
    const d = DEFAULT_SETTINGS.reminders;
    const o = isObj(raw) ? raw : {};
    const before = clockText(o.noCallBefore, d.noCallBefore);
    const after = clockText(o.noCallAfter, d.noCallAfter);
    // An early time that is not before the late one makes no day to call in: fall back as a pair.
    const pair = before < after ? { noCallBefore: before, noCallAfter: after } : { noCallBefore: d.noCallBefore, noCallAfter: d.noCallAfter };
    return {
      minutes: int(o.minutes, 0, 120, d.minutes),
      virtuals: bool(o.virtuals, d.virtuals),
      callbacks: bool(o.callbacks, d.callbacks),
      visits: bool(o.visits, d.visits),
      checkinDays: int(o.checkinDays, 0, 90, d.checkinDays),
      briefing: bool(o.briefing, d.briefing),
      briefingAt: clockText(o.briefingAt, d.briefingAt),
      guard: bool(o.guard, d.guard),
      ...pair,
    };
  },
  look(raw) {
    const d = DEFAULT_SETTINGS.look;
    const o = isObj(raw) ? raw : {};
    return { textSize: oneOf(o.textSize, TEXT_SIZES, d.textSize), accent: oneOf(o.accent, ACCENTS, d.accent), density: oneOf(o.density, DENSITIES, d.density), style: oneOf(o.style, STYLES, d.style) };
  },
  menus(raw) {
    const d = DEFAULT_SETTINGS.menus;
    const o = isObj(raw) ? raw : {};
    const phoneOrder = completeOrder(o.phoneOrder, PHONE_TAB_IDS);
    const desktopOrder = completeOrder(o.desktopOrder, DESKTOP_SECTION_IDS);
    // Settings is the way back to this page: it shows, or More does, and it is in there. At least one tab always shows.
    const phoneHidden = (ids(o.phoneHidden, PHONE_TAB_IDS) ?? []).slice(0, PHONE_TAB_IDS.length - 1);
    const off = ids(o.desktopHidden, DESKTOP_SECTION_IDS) ?? d.desktopHidden;
    const desktopHidden = off.includes('more') ? off.filter((x) => x !== 'settings') : [...off];
    const shown = (order: string[], hidden: string[], first: unknown, fallback: string) => {
      const list = order.filter((x) => !hidden.includes(x));
      if (first === undefined || first === OPENS_BY_TIME) return OPENS_BY_TIME;
      return typeof first === 'string' && list.includes(first) ? first : (list[0] ?? fallback);
    };
    const c = isObj(o.calling) ? o.calling : {};
    const clock = (v: unknown, fallback: string) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : fallback);
    const start = clock(c.start, d.calling.start);
    const end = clock(c.end, d.calling.end);
    const calling = {
      days: Array.isArray(c.days) ? [...new Set(c.days.filter((x): x is number => Number.isInteger(x) && x >= 0 && x <= 6))].sort() : [...d.calling.days],
      ...(start < end ? { start, end } : { start: d.calling.start, end: d.calling.end }),
    };
    return {
      phoneOrder,
      phoneHidden,
      phoneFirst: shown(phoneOrder, phoneHidden, o.phoneFirst, d.phoneFirst),
      desktopOrder,
      desktopHidden,
      desktopFirst: shown(desktopOrder, desktopHidden, o.desktopFirst, d.desktopFirst),
      calling,
    };
  },
  lists(raw) {
    const d = DEFAULT_SETTINGS.lists;
    const o = isObj(raw) ? raw : {};
    const cols = ids(o.leadColumns, LEAD_COLUMNS);
    const stats = ids(o.stats, STAT_IDS);
    // The name is always there. Fixed order, so a column never moves around.
    return { leadColumns: cols ? LEAD_COLUMNS.filter((c) => cols.includes(c)) : [...d.leadColumns], stats: stats ? STAT_IDS.filter((s) => stats.includes(s)) : [...d.stats] };
  },
  outcomes(raw) {
    const o = isObj(raw) ? raw : {};
    const names: OutcomeSettings['names'] = {};
    if (isObj(o.names)) for (const [k, v] of Object.entries(o.names)) if (OUTCOME_IDS.includes(k as VisitOutcome) && typeof v === 'string' && v.trim()) names[k as VisitOutcome] = v.trim().slice(0, 30);
    const extra: ExtraOutcome[] = Array.isArray(o.extra)
      ? o.extra
          .filter((e): e is Record<string, unknown> => isObj(e) && typeof e.id === 'string' && typeof e.label === 'string' && typeof e.body === 'string' && e.label.trim() !== '' && e.body.trim() !== '')
          .slice(0, 6)
          .map((e) => ({ id: String(e.id).slice(0, 40), label: String(e.label).trim().slice(0, 30), body: String(e.body).slice(0, 400) }))
      : [];
    return { names, hidden: (ids(o.hidden, OUTCOME_IDS) ?? []) as VisitOutcome[], extra };
  },
  driving(raw) {
    const d = DEFAULT_SETTINGS.driving;
    const o = isObj(raw) ? raw : {};
    const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
    const lat = num(o.startLat, -90, 90);
    const lng = num(o.startLng, -180, 180);
    const address = text(o.startAddress, 200, d.startAddress);
    return { mapApp: oneOf(o.mapApp, MAP_APPS, d.mapApp), startAddress: address, startLat: lat !== null && lng !== null ? lat : null, startLng: lat !== null && lng !== null ? lng : null, extraMinutes: int(o.extraMinutes, 0, 60, d.extraMinutes) };
  },
  printed(raw) {
    const d = DEFAULT_SETTINGS.printed;
    const o = isObj(raw) ? raw : {};
    return { name: text(o.name, 60, d.name), why: text(o.why, 200, d.why), blankRows: int(o.blankRows, 1, 6, d.blankRows) };
  },
  confirm(raw) {
    const d = DEFAULT_SETTINGS.confirm;
    const o = isObj(raw) ? raw : {};
    const said = isObj(o.words) ? o.words : {};
    // His own wording from when there was one text becomes the one that asks them to confirm.
    const old = typeof o.body === 'string' && o.body.trim() && o.body !== OLD_BODY ? o.body : null;
    const words = Object.fromEntries(
      TEXT_BODIES.map((k) => {
        const w = text(said[k] ?? (k === 'confirm' ? old : null), 400, d.words[k]);
        return [k, w.trim() ? w : d.words[k]];
      }),
    ) as Record<TextBody, string>;
    return {
      on: bool(o.on, d.on), dayOf: bool(o.dayOf, d.dayOf), thanks: bool(o.thanks, d.thanks), draft: bool(o.draft, d.draft),
      before: oneOf(o.before, TEXT_STYLES, d.before), of: oneOf(o.of, TEXT_STYLES, d.of),
      draftDays: int(o.draftDays, 0, 14, d.draftDays), morningAt: clockText(o.morningAt, d.morningAt), eveningAt: clockText(o.eveningAt, d.eveningAt), alerts: bool(o.alerts, d.alerts), words,
    };
  },
  goals(raw) {
    const d = DEFAULT_SETTINGS.goals;
    const o = isObj(raw) ? raw : {};
    return { on: bool(o.on, d.on), dials: int(o.dials, 0, 2000, d.dials), booked: int(o.booked, 0, 300, d.booked), met: int(o.met, 0, 300, d.met), refs: int(o.refs, 0, 1000, d.refs), signed: int(o.signed, 0, 200, d.signed), numbers: bool(o.numbers, d.numbers), best: bool(o.best, d.best) };
  },
  recording(raw) {
    // The switch from before ("on") doesn't count: he asked for recording to start only when he presses it (2026-12-30).
    return { auto: bool(isObj(raw) ? raw.auto : null, false) };
  },
  rebuttals(raw) {
    const o = isObj(raw) ? raw : {};
    // Up to 6 lines a kind. A kind left empty is the usual one.
    const lists = (v: unknown, max: number): Partial<Record<RebuttalKind, string[]>> => {
      const out: Partial<Record<RebuttalKind, string[]>> = {};
      if (isObj(v))
        for (const k of REBUTTAL_KINDS) {
          const list = v[k];
          const good = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim().slice(0, max)).slice(0, 6) : [];
          if (good.length) out[k] = good;
        }
      return out;
    };
    return { listen: bool(o.listen, DEFAULT_REBUTTALS.listen), lines: lists(o.lines, 400), heard: lists(o.heard, 120) };
  },
  history(raw) {
    const d = DEFAULT_SETTINGS.history;
    const o = isObj(raw) ? raw : {};
    const released: Record<string, string> = {};
    if (isObj(o.released)) for (const [k, v] of Object.entries(o.released)) if (/^\d{10}$/.test(k) && typeof v === 'string' && v.length <= 40) released[k] = v;
    return { forgetMonths: typeof o.forgetMonths === 'number' && (FORGET_CHOICES as readonly number[]).includes(o.forgetMonths) ? o.forgetMonths : d.forgetMonths, released };
  },
  callScreen(raw) {
    const o = isObj(raw) ? raw : {};
    return Object.fromEntries(CALL_PIECES.map((p) => [p, bool(o[p], DEFAULT_SETTINGS.callScreen[p])])) as CallScreenSettings;
  },
};
const OUTCOME_IDS: readonly VisitOutcome[] = ['closed', 'no_show', 'thinking', 'reschedule', 'cod_signed', 'opai_signed'];

/** The stored text, group by group. Anything unreadable is the default. */
export function resolveSettings(body: string | null | undefined): Settings {
  let raw: unknown = null;
  try {
    raw = body ? JSON.parse(body) : null;
  } catch {
    raw = null;
  }
  const o = isObj(raw) ? raw : {};
  return Object.fromEntries(GROUPS.map((g) => [g, readers[g](o[g])])) as unknown as Settings;
}

/** What to store. Only groups that differ from the defaults, so a new default reaches everyone who never changed it. */
export function settingsBody(s: Settings): string {
  const out: Record<string, unknown> = {};
  for (const g of GROUPS) if (JSON.stringify(s[g]) !== JSON.stringify(DEFAULT_SETTINGS[g])) out[g] = s[g];
  return JSON.stringify(out);
}

/** Cleans one group he edited. */
export const cleanGroup = <G extends GroupId>(group: G, value: unknown): Settings[G] => readers[group](value) as Settings[G];

/** Why a group can't be saved yet, in plain words, or null. Reading is forgiving; saving is not. */
export function groupProblem(group: GroupId, value: Settings[GroupId]): string | null {
  if (group === 'schedule') {
    const s = value as ScheduleSettings;
    return scheduleProblem({ ...s, blankRows: 2 });
  }
  if (group === 'messages') {
    const m = value as MessageSettings;
    for (const w of [m.virtWord, m.ottnWord]) if (!/^[\w+.-]{1,20}$/.test(w)) return 'A short word is one word, up to 20 letters or numbers, with no spaces.';
  }
  if (group === 'outcomes') {
    const o = value as OutcomeSettings;
    if (OUTCOME_IDS.every((id) => o.hidden.includes(id)) && o.extra.length === 0) return 'Keep at least one button.';
  }
  return null;
}

// ---------------------------------------------------------------- what the rest of the app reads

/** The rule's schedule: his days, slots and seats, with the printed sheet's blank rows. */
export function scheduleOf(s: Settings): Schedule {
  return { ...s.schedule, blankRows: s.printed.blankRows };
}

/** New hours for one day only. Null puts that day back on the usual ones. */
export function withDayHours(s: ScheduleSettings, day: ISODate, list: SlotRange[] | null): ScheduleSettings {
  const { dayHours = {}, ...rest } = s;
  const { [day]: _was, ...others } = dayHours;
  const next = list ? { ...others, [day]: list } : others;
  return Object.keys(next).length ? { ...rest, dayHours: next } : rest;
}
/** New hours for every weekday, or every weekend day, whichever this day is. The day itself follows them too. */
export function withUsualHours(s: ScheduleSettings, day: ISODate, list: SlotRange[]): ScheduleSettings {
  return { ...withDayHours(s, day, null), [isWeekend(day) ? 'weekend' : 'weekday']: list };
}

const rowOf = new WeakMap<readonly Setting[], Settings>();
/** His settings from the synced rows (one per person). Rows that haven't changed give the same object, so screens don't redraw. */
export function settingsOf(rows: readonly Setting[] | undefined): Settings {
  if (!rows) return DEFAULT_SETTINGS;
  let s = rowOf.get(rows);
  if (!s) {
    // If a sync ever left two rows, the newest one wins.
    const newest = [...rows].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
    s = newest ? resolveSettings(newest.body) : DEFAULT_SETTINGS;
    rowOf.set(rows, s);
  }
  return s;
}
const scheduleCache = new WeakMap<Settings, Schedule>();
/** The same Schedule object for the same settings, so the slot tables are built once. */
export function scheduleFor(s: Settings): Schedule {
  let sch = scheduleCache.get(s);
  if (!sch) scheduleCache.set(s, (sch = scheduleOf(s)));
  return sch;
}

/** Saves one group: returns the new settings row, or an update to the one there. */
export function saveGroup<G extends GroupId>(
  rows: readonly Setting[],
  group: G,
  value: Settings[G],
  ctx: { ownerId: string; now: Date; newId: () => string },
): { rows: Setting[]; settings: Settings } {
  const problem = groupProblem(group, value);
  if (problem) throw new Error(problem);
  const settings = { ...settingsOf(rows), [group]: cleanGroup(group, value) } as Settings;
  return { rows: writeRows(rows, settings, ctx), settings };
}

/** Puts one group back to what it was before he changed anything. */
export function resetGroup(rows: readonly Setting[], group: GroupId, ctx: { ownerId: string; now: Date; newId: () => string }): { rows: Setting[]; settings: Settings } {
  const settings = { ...settingsOf(rows), [group]: defaultsOf(group) } as Settings;
  return { rows: writeRows(rows, settings, ctx), settings };
}

function writeRows(rows: readonly Setting[], settings: Settings, ctx: { ownerId: string; now: Date; newId: () => string }): Setting[] {
  const iso = ctx.now.toISOString();
  const body = settingsBody(settings);
  const mine = [...rows].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  if (!mine) return [{ id: ctx.newId(), owner_id: ctx.ownerId, created_at: iso, updated_at: iso, body }];
  return rows.map((r) => (r.id === mine.id ? { ...r, body, updated_at: iso } : r));
}

/** His reminder choices as the reminder rules read them. */
export function reminderOptions(s: Settings, callbackRows?: ReminderOptions['callbackRows']): ReminderOptions {
  const r = s.reminders;
  return { minutes: r.minutes, virtuals: r.virtuals, callbacks: r.callbacks, visits: r.visits, callbackRows };
}

/** The link that opens the map app he chose. With no starting address set and Google Maps, it is the same link as before settings. */
export function directionsUrl(d: DrivingSettings, address: string): string {
  const to = encodeURIComponent(address);
  const from = d.startAddress.trim() ? encodeURIComponent(d.startAddress.trim()) : '';
  if (d.mapApp === 'apple') return `https://maps.apple.com/?daddr=${to}${from ? `&saddr=${from}` : ''}`;
  // Waze starts from where the phone is.
  if (d.mapApp === 'waze') return `https://waze.com/ul?q=${to}&navigate=yes`;
  return from ? `https://www.google.com/maps/dir/?api=1&origin=${from}&destination=${to}` : `https://www.google.com/maps/search/?api=1&query=${to}`;
}
