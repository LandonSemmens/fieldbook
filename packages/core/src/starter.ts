/**
 * The starter pack: the admin's call scripts, GroupMe wording and schedule,
 * which a new agent gets as their own copy. It holds wording and settings
 * only, never a client. The admin's name comes out as {me}, so each agent's
 * own name goes in.
 */
import { LEAD_TYPES, type LeadType, type MessageTemplate, type Script, type ScriptStep, type Setting, VISIT_OUTCOMES, type VisitOutcome } from './schema';
import { listScripts, typesOf } from './scripts';
import { cleanGroup, DEFAULT_SETTINGS, type MessageSettings, resolveSettings, type ScheduleSettings, type Settings, settingsBody, settingsOf } from './settings';

export interface StarterPack {
  scripts: { name: string; types: LeadType[]; steps: { title: string; line: string }[] }[];
  messages: { outcome: VisitOutcome; body: string }[];
  schedule: ScheduleSettings;
  words: MessageSettings;
}

/** The tables a pack is made from and written to. */
export interface PackRows {
  scripts: readonly Script[];
  script_steps: readonly ScriptStep[];
  message_templates: readonly MessageTemplate[];
  settings: readonly Setting[];
}
interface PackCtx {
  ownerId: string;
  now: Date;
  newId: () => string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "this is Avery" becomes "this is {me}": the whole name first, then the first name alone. */
export function withoutName(line: string, name: string): string {
  const full = name.trim().replace(/\s+/g, ' ');
  const first = full.split(' ')[0] ?? '';
  let out = line;
  for (const n of [full, first]) if (n.length > 1) out = out.replace(new RegExp(`(?<![\\w{])${escape(n)}(?![\\w}])`, 'g'), '{me}');
  return out;
}

export function packFrom(rows: PackRows, myName: string): StarterPack {
  const s = settingsOf(rows.settings);
  const clean = (t: string) => withoutName(t, myName);
  return {
    scripts: listScripts({ scripts: rows.scripts, steps: rows.script_steps }).map((v) => ({
      name: clean(v.script.name),
      types: typesOf(v.script),
      steps: v.steps.map((x) => ({ title: clean(x.title), line: clean(x.line) })),
    })),
    messages: rows.message_templates.map((m) => ({ outcome: m.outcome, body: clean(m.body) })),
    // His one-off days are his own.
    schedule: { ...s.schedule, dayHours: undefined },
    words: s.messages,
  };
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null) : []);

/** Reads what the server sent. Anything odd is left out instead of breaking a new agent's first minute. */
export function readPack(raw: unknown): StarterPack | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  return {
    scripts: list(o.scripts)
      .slice(0, 30)
      .map((s) => ({
        name: text(s.name, 80) || 'Script',
        types: (Array.isArray(s.types) ? s.types : []).filter((t): t is LeadType => (LEAD_TYPES as readonly unknown[]).includes(t)),
        steps: list(s.steps).slice(0, 40).map((x) => ({ title: text(x.title, 80) || 'Step', line: text(x.line, 4000) })),
      }))
      .filter((s) => s.steps.length),
    messages: list(o.messages)
      .filter((m) => (VISIT_OUTCOMES as readonly unknown[]).includes(m.outcome) && text(m.body, 2000).trim())
      .map((m) => ({ outcome: m.outcome as VisitOutcome, body: text(m.body, 2000) })),
    schedule: cleanGroup('schedule', o.schedule),
    words: cleanGroup('messages', o.words),
  };
}

/** The pack as rows this agent owns. Their settings outside the pack (look, menus and so on) stay as they are. */
export function packRows(pack: StarterPack, mine: Pick<PackRows, 'settings'>, ctx: PackCtx): PackRows {
  const iso = ctx.now.toISOString();
  const base = () => ({ id: ctx.newId(), owner_id: ctx.ownerId, created_at: iso, updated_at: iso });
  const scripts: Script[] = [];
  const script_steps: ScriptStep[] = [];
  pack.scripts.forEach((s, i) => {
    const row: Script = { ...base(), name: s.name, lead_types: s.types.join(','), sort: i + 1 };
    scripts.push(row);
    s.steps.forEach((x, j) => script_steps.push({ ...base(), script_id: row.id, ord: j + 1, title: x.title, line: x.line }));
  });
  const settings: Settings = { ...settingsOf(mine.settings), schedule: pack.schedule, messages: pack.words };
  const newest = [...mine.settings].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  const body = settingsBody(settings);
  return {
    scripts,
    script_steps,
    message_templates: pack.messages.map((m) => ({ ...base(), outcome: m.outcome, body: m.body })),
    settings: newest ? mine.settings.map((r) => (r === newest ? { ...r, body, updated_at: iso } : r)) : body === '{}' ? [] : [{ ...base(), body }],
  };
}

/** A new agent has nothing of their own yet, so the pack can go straight in. */
export const needsPack = (rows: Pick<PackRows, 'scripts' | 'message_templates'>): boolean => rows.scripts.length === 0 && rows.message_templates.length === 0;

export const emptyPack = (): StarterPack => ({ scripts: [], messages: [], schedule: resolveSettings(null).schedule, words: { ...DEFAULT_SETTINGS.messages } });
