/**
 * Call scripts: several of them, picked by lead type, editable, followed step
 * by step during a call. The Scripts page edits them (PLAN.md).
 *
 * Edits are plain functions on a ScriptBook (the scripts and their steps) that
 * return a new one, so any screen can hold the book in its own state until the
 * database layer exists. Ids come in from outside, like everywhere else.
 */
import type { Lead, LeadType, Script, ScriptStep } from './schema';
import { LEAD_TYPES } from './schema';

export interface ScriptBook {
  scripts: readonly Script[];
  steps: readonly ScriptStep[];
}

export interface ScriptView {
  script: Script;
  /** Steps in order, 1 to n. */
  steps: ScriptStep[];
  /** The lead types this script is picked for automatically. */
  types: LeadType[];
}

export function typesOf(script: Pick<Script, 'lead_types'>): LeadType[] {
  return script.lead_types
    .split(',')
    .map((t) => t.trim())
    .filter((t): t is LeadType => (LEAD_TYPES as readonly string[]).includes(t));
}

/** Scripts in the order he set, each with its steps in order. */
export function listScripts(book: ScriptBook): ScriptView[] {
  return [...book.scripts]
    .sort((a, b) => a.sort - b.sort)
    .map((script) => ({
      script,
      types: typesOf(script),
      steps: book.steps.filter((s) => s.script_id === script.id).sort((a, b) => a.ord - b.ord),
    }));
}

/**
 * The script picked on its own: the first (in his order) that lists this lead
 * type. A callback that came from an earlier call keeps the type of the person
 * ("Referral"), so the pitch matches who they are. Falls back to the first
 * script, so the box is never empty.
 */
export function pickScript(book: ScriptBook, leadType: LeadType | null | undefined): ScriptView | null {
  const all = listScripts(book);
  if (!all.length) return null;
  return all.find((v) => leadType && v.types.includes(leadType)) ?? all[0]!;
}

export interface ScriptWho {
  /** The agent's own name. Scripts say {me}, so no name is ever written into one. */
  me?: string | null;
  name?: string | null;
  sponsor?: string | null;
  /** The two times he offers when setting the visit ("5:30" and "7:00"). */
  time1?: string;
  time2?: string;
  /** The day those times are on, the way he says it ("tomorrow", "Thursday"). */
  day?: string;
}

/** The line cut where a word was filled in, so a page can mark those words. A missing value reads as a plain word, never a gap. */
export function fillParts(line: string, who: ScriptWho): { text: string; filled: boolean }[] {
  const first = who.name?.trim().split(/\s+/)[0];
  const sponsorFirst = who.sponsor?.trim().split(',')[0]?.trim();
  const map: Record<string, string> = {
    me: who.me?.trim().split(/\s+/)[0] || 'your agent',
    first: first || 'there',
    name: who.name?.trim() || 'there',
    sponsor: sponsorFirst ? sponsorFirst : 'a friend of yours',
    time1: who.time1 ?? '5:30',
    time2: who.time2 ?? '7:00',
    day: who.day ?? 'tomorrow',
  };
  const out: { text: string; filled: boolean }[] = [];
  let from = 0;
  for (const m of line.matchAll(/\{(me|first|name|sponsor|time1|time2|day)\}/g)) {
    if (m.index > from) out.push({ text: line.slice(from, m.index), filled: false });
    const word = map[m[1]!]!;
    // "a friend of yours" starting a sentence gets its capital.
    out.push({ text: /(^|[.!?]\s+)$/.test(line.slice(0, m.index)) ? word.charAt(0).toUpperCase() + word.slice(1) : word, filled: true });
    from = m.index + m[0].length;
  }
  if (from < line.length) out.push({ text: line.slice(from), filled: false });
  return out;
}

/** Fills {me}, {first}, {name}, {sponsor}, {time1}, {time2}, {day}. */
export const fillLine = (line: string, who: ScriptWho): string => fillParts(line, who).map((p) => p.text).join('');

export function leadWho(lead: Pick<Lead, 'name' | 'sponsor_text'> | null | undefined): ScriptWho {
  return { name: lead?.name ?? null, sponsor: lead?.sponsor_text ?? null };
}

// ----------------------------------------------------------------- editing

const clone = (book: ScriptBook): { scripts: Script[]; steps: ScriptStep[] } => ({ scripts: [...book.scripts], steps: [...book.steps] });
const touch = (now: Date) => now.toISOString();

function renumber(steps: ScriptStep[], scriptId: string, now: Date): ScriptStep[] {
  const mine = steps.filter((s) => s.script_id === scriptId).sort((a, b) => a.ord - b.ord);
  const byId = new Map(mine.map((s, i) => [s.id, i + 1]));
  return steps.map((s) => (byId.has(s.id) && byId.get(s.id) !== s.ord ? { ...s, ord: byId.get(s.id)!, updated_at: touch(now) } : s));
}

export function renameScript(book: ScriptBook, id: string, name: string, now: Date): ScriptBook {
  // Saved as he types, so a space at the end stays: the next word is coming.
  const clean = name.trimStart();
  if (!clean) return book;
  return { ...book, scripts: book.scripts.map((s) => (s.id === id ? { ...s, name: clean, updated_at: touch(now) } : s)) };
}

/** Turns one lead type on or off for a script. A type belongs to one script at a time: choosing it here takes it off the others. */
export function setScriptType(book: ScriptBook, id: string, type: LeadType, on: boolean, now: Date): ScriptBook {
  return {
    ...book,
    scripts: book.scripts.map((s) => {
      const has = typesOf(s);
      let next = has;
      if (s.id === id) next = on ? [...new Set([...has, type])] : has.filter((t) => t !== type);
      else if (on) next = has.filter((t) => t !== type);
      return next.length === has.length && next.every((t, i) => t === has[i]) ? s : { ...s, lead_types: next.join(','), updated_at: touch(now) };
    }),
  };
}

export function editStep(book: ScriptBook, stepId: string, patch: Partial<Pick<ScriptStep, 'title' | 'line'>>, now: Date): ScriptBook {
  return {
    ...book,
    steps: book.steps.map((s) =>
      s.id === stepId
        ? { ...s, title: patch.title?.trim() || s.title, line: patch.line !== undefined ? patch.line : s.line, updated_at: touch(now) }
        : s,
    ),
  };
}

export function addStep(
  book: ScriptBook,
  scriptId: string,
  step: { title: string; line: string },
  ctx: { ownerId: string; now: Date; newId: () => string },
): ScriptBook {
  const { scripts, steps } = clone(book);
  const ord = steps.filter((s) => s.script_id === scriptId).length + 1;
  const iso = touch(ctx.now);
  steps.push({
    id: ctx.newId(),
    owner_id: ctx.ownerId,
    created_at: iso,
    updated_at: iso,
    script_id: scriptId,
    ord,
    title: step.title.trim() || 'New step',
    line: step.line,
  });
  return { scripts, steps };
}

export function removeStep(book: ScriptBook, stepId: string, now: Date): ScriptBook {
  const gone = book.steps.find((s) => s.id === stepId);
  if (!gone) return book;
  // A script keeps at least one step, so the call box is never empty.
  if (book.steps.filter((s) => s.script_id === gone.script_id).length <= 1) return book;
  return { scripts: book.scripts, steps: renumber(book.steps.filter((s) => s.id !== stepId), gone.script_id, now) };
}

export function moveStep(book: ScriptBook, stepId: string, by: -1 | 1, now: Date): ScriptBook {
  const step = book.steps.find((s) => s.id === stepId);
  if (!step) return book;
  const mine = book.steps.filter((s) => s.script_id === step.script_id).sort((a, b) => a.ord - b.ord);
  const i = mine.findIndex((s) => s.id === stepId);
  const j = i + by;
  if (j < 0 || j >= mine.length) return book;
  const order = new Map(mine.map((s, k) => [s.id, k]));
  order.set(mine[i]!.id, j);
  order.set(mine[j]!.id, i);
  return {
    scripts: book.scripts,
    steps: book.steps.map((s) => (order.has(s.id) && order.get(s.id)! + 1 !== s.ord ? { ...s, ord: order.get(s.id)! + 1, updated_at: touch(now) } : s)),
  };
}

export function addScript(
  book: ScriptBook,
  name: string,
  ctx: { ownerId: string; now: Date; newId: () => string },
): { book: ScriptBook; id: string } {
  const id = ctx.newId();
  const iso = touch(ctx.now);
  const sort = Math.max(0, ...book.scripts.map((s) => s.sort)) + 1;
  const script: Script = { id, owner_id: ctx.ownerId, created_at: iso, updated_at: iso, name: name.trim() || 'New script', lead_types: '', sort };
  const next = addStep({ scripts: [...book.scripts, script], steps: book.steps }, id, { title: 'Intro', line: '' }, ctx);
  return { book: next, id };
}

/** Takes a script off the list. The last one stays: every call needs something to follow. */
export function removeScript(book: ScriptBook, id: string): ScriptBook {
  if (book.scripts.length <= 1) return book;
  return { scripts: book.scripts.filter((s) => s.id !== id), steps: book.steps.filter((s) => s.script_id !== id) };
}

// ----------------------------------------------------------------- pasting

export interface PastedScript {
  name: string;
  types: LeadType[];
  steps: { title: string; line: string }[];
}

const TYPE_WORDS: Record<string, LeadType> = { referral: 'referral', referrals: 'referral', adp: 'referral', pos: 'pos', renewal: 'pos', renewals: 'pos', callback: 'callback', callbacks: 'callback', reschedule: 'reschedule', reschedules: 'reschedule', door: 'door', doors: 'door' };
const MAX_STEPS = 40;

/** "Say who you are" out of a line with no title of its own: its first few words. */
const titleFrom = (line: string) => {
  const w = line.replace(/\{[^}]*\}/g, ' ').replace(/[^\p{L}\p{N}'’ ]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
  return w.slice(0, 4).join(' ') || 'Step';
};

/**
 * Whole scripts from pasted text. "# Name" starts a script, "For: referral" under it says who it is picked for, and each
 * paragraph is a step. "Intro: Hi {first}..." gives the step a title. Text with no "# Name" is one script.
 */
export function readScripts(text: string): PastedScript[] {
  const out: PastedScript[] = [];
  let now: PastedScript | null = null;
  const script = (name: string) => out.push((now = { name: name.slice(0, 60), types: [], steps: [] }));
  for (const part of text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n|\n(?=#)|(?<=^#[^\n]*)\n/m)) {
    let body = part.trim();
    if (!body) continue;
    const head = /^#+\s*(.+)$/.exec(body);
    if (head) {
      script(head[1]!.trim());
      continue;
    }
    if (!now) script('My script');
    const mine: PastedScript = now!;
    const who = /^for:\s*([^\n]*)(?:\n|$)/i.exec(body);
    if (who && !mine.steps.length) {
      for (const w of who[1]!.toLowerCase().split(/[^a-z]+/)) if (TYPE_WORDS[w] && !mine.types.includes(TYPE_WORDS[w])) mine.types.push(TYPE_WORDS[w]);
      body = body.slice(who[0].length).trim();
      if (!body) continue;
    }
    const line = body.replace(/\s*\n\s*/g, ' ');
    const named = /^([^:.?!{}]{2,40}):\s+(.+)$/.exec(line);
    if (mine.steps.length < MAX_STEPS) mine.steps.push(named ? { title: named[1]!.trim(), line: named[2]! } : { title: titleFrom(line), line });
  }
  return out.filter((s) => s.steps.length);
}

/** Adds them after the ones he has. The kinds of people they are for come off the older scripts, which stay on the list. */
export function addScripts(book: ScriptBook, pasted: readonly PastedScript[], ctx: { ownerId: string; now: Date; newId: () => string }): { book: ScriptBook; ids: string[] } {
  const iso = touch(ctx.now);
  let next: ScriptBook = book;
  const ids: string[] = [];
  let sort = Math.max(0, ...book.scripts.map((s) => s.sort));
  for (const p of pasted) {
    const id = ctx.newId();
    ids.push(id);
    const row = { owner_id: ctx.ownerId, created_at: iso, updated_at: iso };
    next = {
      scripts: [...next.scripts, { id, ...row, name: p.name, lead_types: '', sort: ++sort }],
      steps: [...next.steps, ...p.steps.map((s, i) => ({ id: ctx.newId(), ...row, script_id: id, ord: i + 1, title: s.title, line: s.line }))],
    };
    for (const t of p.types) next = setScriptType(next, id, t, true, ctx.now);
  }
  return { book: next, ids };
}
