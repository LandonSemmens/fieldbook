/**
 * What a pile of recorded calls says together: the one page after Call Clinic (fix this, best moment, worst moment), which
 * pushback costs the most bookings and which answers still got the visit, new lines worth keeping, and the two lines
 * to read before a knock. From what his Claude found, and from the plain rules where a call has not been coached yet.
 */
import { type Coaching, type CoachedPushback, coachingOf, type Moment, SKILLS, type SheetFound } from './coaching';
import { type ISODate, parseTimestamp, toISODate } from './dates';
import { refusedAs } from './facts';
import { pushbacks } from './grade';
import { doorKey } from './knock';
import { type PersonEdit } from './person-edit';
import { linesFor, plain, PRIVATE_KINDS, type RebuttalKind, type RebuttalSettings, USUAL } from './rebuttals';
import { isJunk, linesOf, outcomeOf, summaryOfRow } from './review';
import type { CallReview, Lead } from './schema';

export interface CoachedCall {
  row: CallReview;
  coaching: Coaching;
}
const DAY_MS = 86_400_000;
/** How far back a call can still be waiting for coaching. */
const WAITING_DAYS = 14;
/** Patterns are about how he sells now. */
const PATTERN_DAYS = 60;

const age = (row: Pick<CallReview, 'started_at'>, now: Date) => now.getTime() - parseTimestamp(row.started_at).getTime();
const newest = (rows: readonly CallReview[]) => [...rows].sort((a, b) => b.started_at.localeCompare(a.started_at));
const junk = (row: CallReview) => isJunk(summaryOfRow(row));

export const coachedCalls = (rows: readonly CallReview[]): CoachedCall[] =>
  newest(rows).flatMap((row) => {
    const coaching = coachingOf(row);
    return coaching && !coaching.junk ? [{ row, coaching }] : [];
  });

/** Real conversations with words and no coaching yet, newest first. */
export const waitingForCoaching = (rows: readonly CallReview[], now: Date): CallReview[] =>
  newest(rows).filter((r) => r.status === 'ready' && age(r, now) < WAITING_DAYS * DAY_MS && !coachingOf(r) && !junk(r) && linesOf(r).filter((l) => l.who !== 'you').length >= 2);

const booked = (row: CallReview, c: Coaching | null) => outcomeOf(summaryOfRow(row)).tone === 'good' || c?.outcome === 'booked';

// ------------------------------------------------------------------ the one page

export interface Picked {
  row: CallReview;
  moment: Moment;
}
export interface DayReview {
  day: ISODate;
  calls: number;
  booked: number;
  fix: { label: string; what: string; say: string | null; row: CallReview; /** How many of the day's calls it came up on. */ times: number } | null;
  best: Picked | null;
  worst: Picked | null;
}

/** The newest day that has coached calls. One thing to fix, one good moment, one bad one. */
export function dayReview(rows: readonly CallReview[]): DayReview | null {
  const all = coachedCalls(rows);
  const day = all[0]?.row.started_at.slice(0, 10);
  if (!day) return null;
  const calls = all.filter((c) => c.row.started_at.startsWith(day));
  const count = new Map<string, number>();
  for (const { coaching: c } of calls) if (c.fix) count.set(c.fix.skill, (count.get(c.fix.skill) ?? 0) + 1);
  // What came up most. When two tie, the one from the call it hurt the most.
  const fix = calls
    .filter((c) => c.coaching.fix)
    .sort((a, b) => count.get(b.coaching.fix!.skill)! - count.get(a.coaching.fix!.skill)! || (b.coaching.worst?.weight ?? 0) - (a.coaching.worst?.weight ?? 0))[0];
  const top = (k: 'best' | 'worst'): Picked | null => {
    const c = calls.filter((x) => x.coaching[k]).sort((a, b) => b.coaching[k]!.weight - a.coaching[k]!.weight)[0];
    return c ? { row: c.row, moment: c.coaching[k]! } : null;
  };
  const f = fix?.coaching.fix;
  return {
    day,
    calls: calls.length,
    booked: calls.filter((c) => booked(c.row, c.coaching)).length,
    fix: f ? { label: SKILLS[f.skill], what: f.what, say: f.say ?? null, row: fix!.row, times: count.get(f.skill)! } : null,
    best: top('best'),
    worst: top('worst'),
  };
}

// ------------------------------------------------------------------ patterns

export interface Pattern {
  kind: RebuttalKind;
  label: string;
  /** Calls it came up on, and how many of those still got the visit. */
  calls: number;
  won: number;
  lost: number;
  /** What he said on the ones that still got the visit, newest first. */
  worked: { row: CallReview; t: number; text: string }[];
}

const said = (row: CallReview, settings: Pick<RebuttalSettings, 'lines' | 'heard'>): Pick<CoachedPushback, 'kind' | 't' | 'said' | 'reply' | 'won'>[] => {
  const c = coachingOf(row);
  if (c) return c.pushbacks;
  const won = booked(row, null);
  const lines = linesOf(row).map((l) => ({ ...l, end: l.t }));
  return (pushbacks(lines, settings, { me: '', name: null, sponsor: null }) ?? []).map((p) => ({ kind: p.kind, t: p.t, said: p.said, reply: p.reply, won: won && p.reply !== null }));
};

/** Which pushback costs him the most visits. Most lost first. */
export function patterns(rows: readonly CallReview[], settings: Pick<RebuttalSettings, 'lines' | 'heard'>, now: Date): Pattern[] {
  const by = new Map<RebuttalKind, Pattern>();
  for (const row of newest(rows)) {
    if (row.status !== 'ready' || age(row, now) > PATTERN_DAYS * DAY_MS || junk(row)) continue;
    const got = booked(row, coachingOf(row));
    const seen = new Set<RebuttalKind>();
    for (const p of said(row, settings)) {
      if (PRIVATE_KINDS.has(p.kind) || p.kind === 'other') continue;
      const at = by.get(p.kind) ?? { kind: p.kind, label: USUAL[p.kind].label, calls: 0, won: 0, lost: 0, worked: [] };
      by.set(p.kind, at);
      if (got && p.reply && at.worked.length < 3) at.worked.push({ row, t: p.reply.t, text: p.reply.text });
      if (seen.has(p.kind)) continue;
      seen.add(p.kind);
      at.calls++;
      if (got) at.won++;
      else at.lost++;
    }
  }
  return [...by.values()].sort((a, b) => b.lost - a.lost || b.calls - a.calls || a.label.localeCompare(b.label));
}

// ------------------------------------------------------------------ lines from his wins

export interface NewLine {
  /** The same one is not offered twice. */
  key: string;
  kind: RebuttalKind;
  label: string;
  line: string;
  row: CallReview;
  t: number;
}
const MOST_LINES = 6;
const same = (a: string) => plain(a).replace(/[^a-z0-9]+/g, ' ').trim();

/** Answers that turned a no into a visit and are not on his list yet, newest first. */
export function newLines(rows: readonly CallReview[], settings: Pick<RebuttalSettings, 'lines'>, skip: readonly string[]): NewLine[] {
  const out: NewLine[] = [];
  for (const { row, coaching: c } of coachedCalls(rows)) {
    if (!booked(row, c)) continue;
    for (const p of c.pushbacks) {
      if (!p.won || !p.line || PRIVATE_KINDS.has(p.kind) || p.kind === 'other') continue;
      const key = `${p.kind} ${same(p.line)}`;
      const mine = linesFor(p.kind, settings, true);
      if (skip.includes(key) || out.some((o) => o.key === key) || mine.some((l) => same(l) === same(p.line!)) || (settings.lines[p.kind]?.length ?? 0) >= MOST_LINES) continue;
      out.push({ key, kind: p.kind, label: USUAL[p.kind].label, line: p.line, row, t: p.reply?.t ?? p.t });
    }
  }
  return out;
}

/** His lines with this one first, so it is the one that comes up on the next call. */
export function withLine<T extends Pick<RebuttalSettings, 'lines'>>(settings: T, kind: RebuttalKind, line: string): T {
  const had = settings.lines[kind]?.length ? settings.lines[kind]! : USUAL[kind].lines;
  return { ...settings, lines: { ...settings.lines, [kind]: [line, ...had].slice(0, MOST_LINES) } };
}

// ------------------------------------------------------------------ the sheet, from the call

export type SheetFill = { address: string | null; lookFor: string | null; note: string | null };

/** What the call adds to their page. Null when it is all there already. */
export function sheetFill(lead: Pick<Lead, 'address' | 'spot_it' | 'notes'>, found: SheetFound | undefined): SheetFill | null {
  if (!found) return null;
  const ok = (v: string | undefined) => (v && refusedAs(v) === null ? v : undefined);
  const has = (text: string | null, v: string) => {
    const words = same(v).split(' ').filter((w) => w.length > 2);
    const there = ` ${same(text ?? '')} `;
    return words.length > 0 && words.every((w) => there.includes(` ${w} `));
  };
  const address = found.address && (!lead.address || doorKey(lead.address) !== doorKey(found.address)) && !has(lead.address, found.address) ? found.address : null;
  const spots = [ok(found.car), ok(found.dogs)].filter((v): v is string => Boolean(v) && !has(lead.spot_it, v!) && !has(lead.notes, v!));
  const spouse = ok(found.spouse);
  const note = spouse && !has(lead.notes, spouse) ? `Spouse: ${spouse.replace(/^spouse:?\s*/i, '')}` : null;
  return address || spots.length || note ? { address, lookFor: spots.length ? spots.join(', ') : null, note } : null;
}

/** Adds it to what is there. Only the address takes the place of the old one. */
export function sheetEdit(lead: Pick<Lead, 'spot_it' | 'notes'>, f: SheetFill): PersonEdit {
  const join = (a: string | null, b: string, by: string) => (a?.trim() ? `${a.trim()}${by}${b.trim()}` : b.trim());
  return {
    ...(f.address?.trim() ? { address: f.address } : {}),
    ...(f.lookFor?.trim() ? { spotIt: join(lead.spot_it, f.lookFor, ', ') } : {}),
    ...(f.note?.trim() ? { notes: join(lead.notes, f.note, '\n') } : {}),
  };
}

// ------------------------------------------------------------------ before the knock

export interface CallRecap {
  day: ISODate;
  line: string;
  /** "Pushed back on money and her husband." */
  pushed: string | null;
}

/** The last real call with them, in two lines. */
export function callRecap(leadId: string, rows: readonly CallReview[], settings: Pick<RebuttalSettings, 'lines' | 'heard'>): CallRecap | null {
  const row = newest(rows).find((r) => r.lead_id === leadId && r.status === 'ready' && r.transcript && !junk(r));
  if (!row) return null;
  const c = coachingOf(row);
  const labels = [...new Set(said(row, settings).filter((p) => !PRIVATE_KINDS.has(p.kind) && p.kind !== 'other').map((p) => USUAL[p.kind].label.toLowerCase()))].slice(0, 3);
  const o = outcomeOf(summaryOfRow(row)).text;
  const line = c?.recap || (o ? `${o} on the call.` : '');
  if (!line && !labels.length) return null;
  return { day: toISODate(parseTimestamp(row.started_at)), line, pushed: labels.length ? `Pushed back: ${labels.join(', ')}.` : null };
}
