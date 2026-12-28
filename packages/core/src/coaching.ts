/**
 * What his own Claude found in one recorded call: the one thing to fix, the best and worst moment, which booking steps
 * he did, what was agreed, what goes on the sheet, and each pushback with whether the visit still got booked.
 *
 * Claude sends it with one tool (packages/connector). This file only keeps what fits and turns it into notes he can
 * read. It is stored with the call on his PC, and travels to the phone inside the call's `numbers`.
 */
import type { Agreed } from './agreed';
import { addDays, type HHMM, type ISODate, isISODate } from './dates';
import { refusedAs } from './facts';
import { REBUTTAL_KINDS, type RebuttalKind } from './rebuttals';
import type { CallReview } from './schema';

/** What "fix this next" can be about, so a day of calls can say which one came up most. */
export const SKILLS = {
  opening: 'How you open',
  reason: 'Saying why you’re calling',
  pushback: 'Answering pushback',
  two_times: 'Giving two times',
  lock_in: 'Locking in the visit',
  listening: 'Listening',
  other: 'Something else',
} as const;
export type Skill = keyof typeof SKILLS;
export const SKILL_IDS = Object.keys(SKILLS) as Skill[];

export interface Moment {
  t: number;
  /** Where to stop playing. */
  end: number;
  quote: string;
  why: string;
  /** A better line, for the worst moment. */
  say?: string;
  /** 1 to 3: how much it mattered to the call. */
  weight: number;
}
export interface CoachedPushback {
  kind: RebuttalKind;
  t: number;
  said: string;
  reply: { t: number; text: string } | null;
  /** He answered it, and they still set a visit. */
  won: boolean;
  /** His winning answer as a line he can use again, with {day}, {time1} and {time2}. */
  line?: string;
}
export interface SheetFound {
  address?: string;
  car?: string;
  dogs?: string;
  spouse?: string;
}
export type CoachedOutcome = 'booked' | 'callback' | 'no' | 'unclear';

export interface Coaching {
  /** When it was written, by the PC's clock. */
  at?: string;
  /** Nobody to coach: a voicemail, a menu, a wrong number. */
  junk?: boolean;
  recap: string;
  outcome: CoachedOutcome;
  fix?: { skill: Skill; what: string; say?: string };
  best?: Moment;
  worst?: Moment;
  steps: { id: string; said: 'yes' | 'partly' | 'no'; at: number | null }[];
  agreed?: Pick<Agreed, 'kind' | 'day' | 'time' | 't' | 'quote'>;
  sheet?: SheetFound;
  pushbacks: CoachedPushback[];
  promises?: string[];
  watchOut?: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Social security, card and phone numbers never belong in notes. */
export const noNumbers = (text: string) => text.replace(/\b\d(?:[ .-]?\d){6,18}\b/g, '[number]');
const str = (v: unknown, max: number): string => (typeof v === 'string' ? noNumbers(v.replace(/\s+/g, ' ').trim()).slice(0, max).trim() : '');
const sec = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null);
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : []);

/** The only blanks a line may have (rebuttals.ts fills them in on the call). */
const BLANKS = /\{(?!(?:day|time1|time2|first|sponsor|me)\})[^}]*\}?/;

function moment(v: unknown): Moment | undefined {
  if (!isObj(v)) return undefined;
  const t = sec(v.t);
  const quote = str(v.quote, 300);
  if (t === null || !quote) return undefined;
  const end = sec(v.end);
  const say = str(v.say, 300);
  return { t, end: end !== null && end > t ? Math.min(end, t + 60) : t + 15, quote, why: str(v.why, 300), ...(say ? { say } : {}), weight: Math.min(3, Math.max(1, Math.round(Number(v.weight) || 1))) };
}

/** Keeps what fits and drops the rest. Null when there is nothing in it. `callDay` checks what was agreed. */
export function cleanCoaching(raw: unknown, callDay?: ISODate): Coaching | null {
  if (!isObj(raw)) return null;
  const recap = str(raw.recap, 300);
  const junk = raw.junk === true;
  if (!recap && !junk) return null;
  const out: Coaching = {
    ...(typeof raw.at === 'string' ? { at: raw.at.slice(0, 40) } : {}),
    ...(junk ? { junk } : {}),
    recap,
    outcome: raw.outcome === 'booked' || raw.outcome === 'callback' || raw.outcome === 'no' ? raw.outcome : 'unclear',
    steps: list(raw.steps)
      .slice(0, 30)
      .flatMap((s) => (typeof s.id === 'string' && (s.said === 'yes' || s.said === 'partly' || s.said === 'no') ? [{ id: s.id.slice(0, 30), said: s.said, at: sec(s.at) }] : [])),
    pushbacks: [],
  };
  if (isObj(raw.fix)) {
    const what = str(raw.fix.what, 300);
    const say = str(raw.fix.say, 300);
    if (what) out.fix = { skill: SKILL_IDS.includes(raw.fix.skill as Skill) ? (raw.fix.skill as Skill) : 'other', what, ...(say ? { say } : {}) };
  }
  const best = moment(raw.best);
  const worst = moment(raw.worst);
  if (best) out.best = best;
  if (worst) out.worst = worst;
  if (isObj(raw.agreed)) {
    const a = raw.agreed;
    const time = typeof a.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time) ? (a.time as HHMM) : null;
    const kind = a.kind === 'visit' || a.kind === 'virtual' || a.kind === 'callback' ? a.kind : null;
    const day = typeof a.day === 'string' && isISODate(a.day) ? a.day : null;
    const fits = day && (!callDay || (day >= callDay && day <= addDays(callDay, 90)));
    // A visit without a time was never agreed.
    if (kind && fits && (kind === 'callback' || time)) out.agreed = { kind, day, time, t: sec(a.t) ?? 0, quote: str(a.quote, 300) };
  }
  if (isObj(raw.sheet)) {
    const s: SheetFound = {};
    for (const [k, max] of [['address', 160], ['car', 80], ['dogs', 80], ['spouse', 80]] as const) {
      const v = str(raw.sheet[k], max);
      if (v) s[k] = v;
    }
    if (Object.keys(s).length) out.sheet = s;
  }
  for (const p of list(raw.pushbacks).slice(0, 12)) {
    const t = sec(p.t);
    const said = str(p.said, 300);
    if (t === null || !said) continue;
    const r = isObj(p.reply) ? { t: sec(p.reply.t) ?? t, text: str(p.reply.text, 400) } : null;
    const reply = r?.text ? r : null;
    const line = str(p.line, 300);
    out.pushbacks.push({ kind: (REBUTTAL_KINDS as readonly string[]).includes(p.kind as string) ? (p.kind as RebuttalKind) : 'other', t, said, reply, won: p.won === true && reply !== null, ...(line && !BLANKS.test(line) ? { line } : {}) });
  }
  const promises = (Array.isArray(raw.promises) ? raw.promises : []).map((p) => str(p, 160)).filter(Boolean).slice(0, 6);
  if (promises.length) out.promises = promises;
  const watchOut = str(raw.watchOut, 300);
  if (watchOut) out.watchOut = watchOut;
  return out;
}

/** The parts that say something about health. Those are never saved (PLAN.md, "Hard rules"). */
export function healthIn(c: Coaching): string[] {
  const bad = (...t: (string | null | undefined)[]) => t.some((x) => x && refusedAs(x) === 'health');
  const out: string[] = [];
  if (bad(c.recap)) out.push('recap');
  if (bad(c.fix?.what, c.fix?.say)) out.push('fix');
  if (bad(c.best?.quote, c.best?.why)) out.push('best');
  if (bad(c.worst?.quote, c.worst?.why, c.worst?.say)) out.push('worst');
  if (bad(c.agreed?.quote)) out.push('agreed');
  if (bad(...Object.values(c.sheet ?? {}))) out.push('sheet');
  c.pushbacks.forEach((p, i) => bad(p.said, p.reply?.text, p.line) && out.push(`pushbacks[${i}]`));
  if (bad(...(c.promises ?? []))) out.push('promises');
  if (bad(c.watchOut)) out.push('watch_out');
  return out;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The same thing as notes: what he reads, can change, and sees on an older phone. */
export function coachingNotes(c: Coaching): string {
  if (c.junk) return '';
  const m = (title: string, x: Moment | undefined) => (x ? `**${title} (${clock(x.t)}).** “${x.quote}” ${x.why}${x.say ? ` Try: “${x.say}”` : ''}`.trim() : '');
  return [
    `**Call in one line.** ${c.recap}`,
    c.fix ? `**Work on next.** ${c.fix.what}${c.fix.say ? ` Try: “${c.fix.say}”` : ''}` : '',
    m('Best moment', c.best),
    m('Hardest moment', c.worst),
    c.promises?.length ? `**Promises.** ${c.promises.join('; ')}` : '',
    c.watchOut ? `**Watch out.** ${c.watchOut}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

const read = new WeakMap<object, Coaching | null>();
/** The coaching in a synced row, or null. */
export function coachingOf(row: Pick<CallReview, 'numbers'>): Coaching | null {
  const had = read.get(row);
  if (had !== undefined) return had;
  let c: Coaching | null = null;
  if (row.numbers?.includes('"coaching"'))
    try {
      c = cleanCoaching((JSON.parse(row.numbers) as { coaching?: unknown }).coaching);
    } catch {
      /* Not readable: the same as none. */
    }
  read.set(row, c);
  return c;
}
