/**
 * "Say how it went": he talks for a few seconds after a visit (the mic on the phone's keyboard writes it), and this reads
 * the counts, how it ended, a day to call back and the note out of it. Plain rules, on the device. It only reads: he
 * sees what it found and saves it with one tap.
 *
 *   "Closed, two will kits, six referrals, 52.50. Call back Tuesday at 6. Her son Eli plays ball."
 */
import { addDays, type HHMM, type ISODate, weekday } from './dates';
import { refusedAs } from './facts';
import { clockFor, nextWeekday } from './notes';

export type TalkOutcome = 'closed' | 'thinking' | 'no_show';
export interface VisitTalk {
  counts: { adp?: number; dc?: number; wk?: number; refs?: number; paper?: boolean; bb?: string };
  outcome: TalkOutcome | null;
  callback: { day: ISODate; time: HHMM | null } | null;
  /** What is left, in his words. */
  note: string | null;
  /** Something about health was said. It is not in the note. */
  health: boolean;
}

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, no: 0, zero: 0 };
const N = `(\\d{1,3}|${Object.keys(WORDS).join('|')})`;
const num = (w: string) => WORDS[w] ?? Number(w);

const COUNTS = [
  ['adp', new RegExp(`\\b${N} (?:a\\.?d\\.?p\\.?'?s?|accidental(?: death)?(?: polic(?:y|ies))?s?)\\b`)],
  ['dc', new RegExp(`\\b${N} (?:d\\.?c\\.?'?s?|discount cards?)\\b`)],
  ['wk', new RegExp(`\\b${N} (?:w\\.?k\\.?'?s?|will kits?)\\b`)],
  ['refs', new RegExp(`\\b${N} (?:paper )?(?:refs?|referrals?)\\b`)],
] as const;
const MONEY = /\$ ?(\d{1,4}(?:\.\d{1,2})?)|\b(\d{1,4}(?:\.\d{1,2})?) ?(?:bb|b\.b\.|dollars?|bucks)\b|\b(?:sale (?:of|was|for)|sold (?:them |him |her )?(?:for|on)|for) (\d{1,4}\.\d{1,2})\b|(?:^|, ?)(\d{1,4}\.\d{2})(?=$|[,.])/;

const NO_SHOW = /\b(?:no[- ]show(?:ed)?|nobody (?:was )?(?:home|there)|no one (?:was )?(?:home|there)|not (?:home|there)|(?:didn't|did not|never) (?:answer|show(?: up)?)|(?:wasn't|weren't|was not|were not) (?:home|there))\b/;
const THINKING = /\b(?:think(?:ing)?(?: about)? it(?: over)?|thinking|(?:wants?|needs?) to think|not (?:today|yet|ready)|(?:didn't|did not) (?:buy|close|sign|want to)|talk (?:it over|about it))\b/;
const CLOSED = /\b(?:closed|sold|got (?:the|a) sale|signed (?:them|him|her|everybody|everyone|both) up|they (?:bought|signed)|(?:he|she) (?:bought|signed))\b/;
const CALL = /\b(?:call(?:ing)?|cb|call ?back|callback|ring|check(?:ing)? (?:in|back)|follow(?:ing)? up)\b[^.!?\n]*?\b(tomorrow|sun|mon|tue|wed|thu|fri|sat)[a-z]*\b(?:[^.!?\n]{0,14}?\b(?:(noon)|(\d{1,2})(?::(\d{2}))? ?([ap])?\.?m?\b))?/;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const plain = (t: string) => t.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const FILLER = new Set('a an and the then they them he she i we it is was for on at to of got get also so with paper sale um uh just about her him me back around'.split(' '));

export function readVisitTalk(text: string, today: ISODate): VisitTalk {
  const out: VisitTalk = { counts: {}, outcome: null, callback: null, note: null, health: false };
  const all = plain(text);
  if (!all) return out;
  // Every phrase that was understood. What is left of its sentence says whether the sentence is worth keeping as a note.
  const used: RegExp[] = [];
  for (const [key, re] of COUNTS) {
    const m = re.exec(all);
    if (m) (out.counts[key] = num(m[1]!)), used.push(re);
  }
  if (out.counts.refs && /\bpaper (?:refs?|referrals?)\b|\b(?:refs?|referrals?) on paper\b/.test(all)) out.counts.paper = true;
  const money = MONEY.exec(all);
  if (money) (out.counts.bb = (money[1] ?? money[2] ?? money[3] ?? money[4])!), used.push(MONEY);

  out.outcome = NO_SHOW.test(all) ? 'no_show' : THINKING.test(all) ? 'thinking' : CLOSED.test(all) ? 'closed' : null;
  used.push(NO_SHOW, THINKING, CLOSED);

  const cb = CALL.exec(all);
  if (cb) {
    const day = cb[1] === 'tomorrow' ? addDays(today, 1) : nextWeekday(addDays(today, 1), DAYS.indexOf(cb[1]!));
    out.callback = { day, time: cb[2] ? '12:00' : cb[3] ? clockFor(Number(cb[3]), Number(cb[4] ?? 0), cb[5], weekday(day)) : null };
    used.push(CALL);
  }

  const keep: string[] = [];
  for (const piece of text.split(/(?<=[.!?])\s+|\n+/).map((p) => p.trim()).filter(Boolean)) {
    // A list of counts said in one breath goes. A sentence with more in it stays whole.
    const parts = piece.split(/,\s+(?!\d{3}\b)/);
    const good = parts.filter((p) => {
      let left = plain(p);
      for (const re of used) left = left.replace(re, ' ');
      return left.split(/[^a-z0-9']+/).filter((w) => w && !FILLER.has(w)).length >= 2;
    });
    const ok = good.filter((p) => refusedAs(p) !== 'health');
    if (ok.length < good.length) out.health = true;
    if (ok.length) keep.push(ok.join(', ').replace(/[.,;\s]+$/, ''));
  }
  out.note = keep.length ? `${keep.map((k) => k[0]!.toUpperCase() + k.slice(1)).join('. ')}` : null;
  return out;
}
