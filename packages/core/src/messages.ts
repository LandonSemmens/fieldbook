/**
 * The group message, written as he taps. One item per line, in his order and
 * his short words. The app only ever copies this text; nothing here sends.
 *
 * A template is plain text with {fields}. Two rules make zeros disappear:
 *  - a line that starts with a number field goes away when the number is
 *    empty or 0 ("{adp} adp");
 *  - anywhere else, only the word holding the empty field goes away
 *    ("{slot} ns" becomes "ns"), and a line left with no words goes too ("+{bb}bb").
 */
import { RuleError } from './booking';
import { dayShort, type HHMM, type ISODate } from './dates';
import type { MessageTemplate, VisitOutcome } from './schema';
import { type Schedule, slotAt } from './slots';

export const MESSAGE_FIELDS = ['slot', 'virt', 'adp', 'dc', 'wk', 'refs', 'bb', 'day', 'ottn'] as const;
export type MessageField = (typeof MESSAGE_FIELDS)[number];
const NUMBER_FIELDS: ReadonlySet<string> = new Set(['adp', 'dc', 'wk', 'refs', 'bb']);

export const DEFAULT_TEMPLATES: Record<VisitOutcome, string> = {
  closed: '{slot}\n{virt}\n{adp} adp\n{dc} dc\n{wk} wk\n{refs} refs\n{bb} bb\n{ottn}',
  no_show: '{slot} ns\n{ottn}',
  thinking: '{slot}\ncb {day}\n{ottn}',
  reschedule: '{slot} rescheduled\n{ottn}',
  cod_signed: 'COD signed\n+{bb}bb\n{ottn}',
  opai_signed: 'Opai signed\n{bb} bb\n{ottn}',
};

export interface MessageInput {
  /** Which message. A button he added himself has no outcome here: pass its own text to buildMessage. */
  outcome: VisitOutcome;
  /** "Add 4-5": the time slot. Leave out for no slot. */
  slot?: { day: ISODate; key: HHMM } | null;
  /** His hours, so "4-5" is worked out from the slots he really has. */
  schedule?: Schedule;
  virtual?: boolean;
  ottn?: boolean;
  /** His short words for {virt} and {ottn}. Left out: virt and ottn. */
  words?: { virt?: string; ottn?: string };
  adp?: number;
  dc?: number;
  wk?: number;
  refs?: number;
  /** The referrals were written on paper: "5 paper referrals". */
  paper?: boolean;
  bb?: number | null;
  /** The day to call back (Thinking), written like "Thu". */
  callbackDay?: ISODate | null;
}

/** '16:00' -> '4-5', the 12-3 slot -> '12-3'. Plain hyphen, no am or pm, like he types it. */
export function slotShort(day: ISODate, key: HHMM, schedule?: Schedule): string {
  const slot = key ? slotAt(day, key, schedule) : null;
  if (!slot) return '';
  const h = (t: HHMM) => `${((Number(t.slice(0, 2)) + 11) % 12) + 1}${t.slice(3) === '00' ? '' : `:${t.slice(3)}`}`;
  return `${h(slot.start)}-${h(slot.end)}`;
}

/** 13.15 -> '13.15', 13.5 -> '13.50', 50 -> '50'. Zero and empty -> ''. */
export function formatBb(bb: number | null | undefined): string {
  if (!bb) return '';
  const fixed = bb.toFixed(2);
  return fixed.endsWith('.00') ? fixed.slice(0, -3) : fixed;
}

const FIELD_RE = /\{(\w+)\}/g;

export function buildMessage(input: MessageInput, template: string = DEFAULT_TEMPLATES[input.outcome]): string {
  const count = (n: number | undefined) => (n ? String(n) : '');
  const values: Record<MessageField, string> = {
    slot: input.slot ? slotShort(input.slot.day, input.slot.key, input.schedule) : '',
    virt: input.virtual ? (input.words?.virt ?? 'virt') : '',
    ottn: input.ottn ? (input.words?.ottn ?? 'ottn') : '',
    adp: count(input.adp),
    dc: count(input.dc),
    wk: count(input.wk),
    refs: count(input.refs),
    bb: formatBb(input.bb),
    day: input.callbackDay ? dayShort(input.callbackDay) : '',
  };
  const valueOf = (field: string) => values[field as MessageField] ?? '';

  const out: string[] = [];
  for (const raw of template.split('\n')) {
    const line = raw.trim();
    const first = /^\{(\w+)\}/.exec(line)?.[1];
    if (first && NUMBER_FIELDS.has(first) && !valueOf(first)) continue;
    let text = line
      .split(/\s+/)
      .filter((word) => [...word.matchAll(FIELD_RE)].every((m) => valueOf(m[1]!)))
      .map((word) => word.replace(FIELD_RE, (_, f: string) => valueOf(f)))
      .join(' ');
    // "1 refs" reads "1 ref".
    if (first === 'refs' && values.refs === '1') text = text.replace(/^(1 \w+?)s\b/, '$1');
    if (first === 'refs' && input.paper) text = text.replace(/^(\d+) ref(s?)\b/, '$1 referral$2').replace(/^(\d+) /, '$1 paper ');
    if (text) out.push(text);
  }
  return out.join('\n');
}

/** His own wording if he has saved one, else the built-in. */
export function templateFor(outcome: VisitOutcome, saved: readonly Pick<MessageTemplate, 'outcome' | 'body'>[] = []): string {
  return saved.find((t) => t.outcome === outcome)?.body ?? DEFAULT_TEMPLATES[outcome];
}

/** Checks a template before it is saved, so a typo shows now and not in the group chat. */
export function checkTemplate(body: string): string {
  const trimmed = body.trim();
  if (!trimmed) throw new RuleError('Write at least one line.');
  for (const m of trimmed.matchAll(FIELD_RE))
    if (!(MESSAGE_FIELDS as readonly string[]).includes(m[1]!))
      throw new RuleError(`{${m[1]}} isn't one of the fields. Use ${MESSAGE_FIELDS.map((f) => `{${f}}`).join(', ')}.`);
  if (/[{}]/.test(trimmed.replace(FIELD_RE, ''))) throw new RuleError('A { or } is missing its other half.');
  return trimmed;
}
