/**
 * What was agreed on a recorded call: "Call me Tuesday after five", "Five thirty Thursday works". Read from the written
 * call by plain rules, on the device: no AI, nothing sent. It only ever makes an offer. He taps Save, fixes it, or not.
 * When it isn't clear it offers nothing: a missed one costs him a few taps, a wrong one costs him a client.
 */
import type { ExistingStops } from './appointments';
import { type CallExtras, type Ctx, RuleError } from './booking';
import { finishLine, type Landing, lineFor } from './call-line';
import { addDays, addYear, type HHMM, type ISODate, isISODate, parseISODate, toISODate, weekday } from './dates';
import { refusedAs } from './facts';
import { clockFor, nextWeekday as sameOrNext } from './notes';
import type { SyncLine } from './review';
import type { Lead } from './schema';
import { firstOpenSeat, type Schedule, slotForAnyTime, slotText } from './slots';

/** Said on a Thursday, "Thursday" is next week's: for today people say today. */
const nextWeekday = (from: ISODate, day: number): ISODate => (weekday(from) === day ? addDays(from, 7) : sameOrNext(from, day));

export interface Agreed {
  kind: 'visit' | 'virtual' | 'callback';
  day: ISODate;
  /** Always there for a visit. A callback may have none. */
  time: HHMM | null;
  /** The line it was heard on, to play it and to keep as the note. */
  t: number;
  quote: string;
  /** Some of it was on words the speech model wasn't sure of. */
  unsure: boolean;
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const WORDS: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12' };
const NUM = Object.keys(WORDS).join('|');

/** "Half past five", "a quarter to six", "five thirty" as 5:30, 5:45, 5:30. Everything else is left as it was said. */
export function plainTimes(text: string): string {
  const n = (w: string) => WORDS[w] ?? w;
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\b([ap])\.\s?m\b\.?/g, '$1m')
    .replace(new RegExp(`\\bhalf past (${NUM}|\\d{1,2})\\b`, 'g'), (_, h) => `${n(h)}:30`)
    .replace(new RegExp(`\\b(?:a )?quarter (?:past|after) (${NUM}|\\d{1,2})\\b`, 'g'), (_, h) => `${n(h)}:15`)
    .replace(new RegExp(`\\b(?:a )?quarter (?:to|till|til|of) (${NUM}|\\d{1,2})\\b`, 'g'), (_, h) => `${(Number(n(h)) + 10) % 12 + 1}:45`)
    .replace(new RegExp(`\\b(${NUM}|\\d{1,2}) (thirty|fifteen|forty[- ]five|30|15|45)\\b(?! (?:minutes|dollars|thousand|percent|days))`, 'g'), (_, h, m) => `${n(h)}:${/th|30/.test(m) ? 30 : /fif|15/.test(m) ? 15 : 45}`)
    .replace(new RegExp(`\\b(${NUM})\\b`, 'g'), (w) => n(w));
}

function daysIn(text: string, from: ISODate): ISODate[] {
  const found: { at: number; day: ISODate }[] = [];
  const add = (re: RegExp, day: (m: RegExpExecArray) => ISODate | null) => {
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const d = day(m);
      if (d && !found.some((f) => m!.index < f.at + 12 && m!.index + m![0].length > f.at)) found.push({ at: m.index, day: d });
    }
  };
  const on = (month: number, dayNo: number): ISODate | null => {
    const y = from.slice(0, 4);
    const d = `${y}-${String(month).padStart(2, '0')}-${String(dayNo).padStart(2, '0')}`;
    if (!isISODate(d) || toISODate(parseISODate(d)) !== d) return null;
    return d < from ? addYear(d) : d;
  };
  add(/\bday after tomorrow\b/g, () => addDays(from, 2));
  add(new RegExp(`\\b(?:a )?week from (${DAYS.join('|')})\\b`, 'g'), (m) => addDays(nextWeekday(from, DAYS.indexOf(m[1]!)), 7));
  add(new RegExp(`\\b(${MONTHS.join('|')}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'g'), (m) => on(MONTHS.indexOf(m[1]!) + 1, Number(m[2])));
  add(/\bthe (\d{1,2})(?:st|nd|rd|th)\b/g, (m) => {
    const n = Number(m[1]);
    const month = Number(from.slice(5, 7));
    return n >= Number(from.slice(8)) ? on(month, n) : on((month % 12) + 1, n);
  });
  add(/\btomorrow\b/g, () => addDays(from, 1));
  add(/\b(?:today|tonight|this (?:afternoon|evening))\b/g, () => from);
  // "Mondays" is a habit, not a day he picked.
  add(new RegExp(`\\b(${DAYS.join('|')})\\b`, 'g'), (m) => nextWeekday(from, DAYS.indexOf(m[1]!)));
  add(/\bin (?:a couple(?: of)?|(\d{1,2})|a) (day|week)s?\b/g, (m) => addDays(from, (m[1] ? Number(m[1]) : m[0].includes('couple') ? 2 : 1) * (m[2] === 'week' ? 7 : 1)));
  return found.sort((a, b) => a.at - b.at).map((f) => f.day);
}

const UNIT = "(?! ?(?:%|percent|minute|min\\b|hour|day|week|month|year|kid|child|people|person|thousand|hundred|million|dollar|buck|grand|time|of\\b|or \\d+ (?:minute|day|week|year)|more|other|th\\b|st\\b|nd\\b|rd\\b))";
interface Clock {
  h: number;
  m: number;
  say?: 'am' | 'pm';
}
function clocksIn(text: string): Clock[] {
  const t = text.replace(/\$ ?[\d,.]+/g, ' ').replace(/\b\d{3}[-. ]\d{3,4}(?:[-. ]\d{4})?\b/g, ' ');
  const out: { at: number; c: Clock }[] = [];
  const add = (re: RegExp, read: (m: RegExpExecArray) => Clock | null) => {
    for (let m = re.exec(t); m; m = re.exec(t)) {
      const c = read(m);
      const at = m.index + m[0].search(/\d|noon/);
      if (c && !out.some((o) => Math.abs(o.at - at) < 3)) out.push({ at, c });
    }
  };
  const say = (s?: string) => (s?.startsWith('a') ? 'am' : s?.startsWith('p') ? 'pm' : undefined);
  add(/\bnoon\b/g, () => ({ h: 12, m: 0, say: 'pm' }));
  add(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/g, (m) => (Number(m[1]) <= 12 && Number(m[2]) < 60 ? { h: Number(m[1]), m: Number(m[2]), say: say(m[3]) } : null));
  add(/\b(\d{1,2})\s*(am|pm|o'?clock)\b/g, (m) => (Number(m[1]) <= 12 ? { h: Number(m[1]), m: 0, say: say(m[2]) } : null));
  add(new RegExp(`\\b(?:at|around|about|after|by|before|like|say|or|do|make it|maybe|until|till) (\\d{1,2})\\b(?![:\\d])${UNIT}`, 'g'), (m) => (Number(m[1]) >= 1 && Number(m[1]) <= 12 ? { h: Number(m[1]), m: 0 } : null));
  // "11 or 2": both.
  add(/\b(\d{1,2})(?= or \d{1,2}(?::\d{2})?\b(?! ?(?:minute|day|week|month|year|hour|thousand|dollar)))/g, (m) => (Number(m[1]) >= 1 && Number(m[1]) <= 12 ? { h: Number(m[1]), m: 0 } : null));
  // "Thursday 5", and a bare answer: "5." or "Let's do 5."
  add(new RegExp(`(?:\\b(?:${DAYS.join('|')}|tomorrow|today)|^(?:let's do|i can do|how about|probably|um|uh|well)?),? (\\d{1,2})\\b(?![:\\d])${UNIT}(?=[ ,.?!]|$)`, 'g'), (m) => (Number(m[1]) >= 1 && Number(m[1]) <= 12 ? { h: Number(m[1]), m: 0 } : null));
  return out.sort((a, b) => a.at - b.at).map((o) => o.c);
}

const CALL = /\b(?:call|calling|phone me|ring me|give (?:me|you|him|her|them|us) a (?:call|ring|shout)|try (?:me|you|us|back|again)|reach (?:me|you|out)|(?:get|check) back (?:to|with|in with)|follow up)\b/;
const VISIT = /\b(?:come (?:by|over|out|on by|see|sit)|(?:stop|swing|drop|run) by|see (?:you|y'all|you all|you both)|meet (?:you|with|up|over|on)|visit|appointment|sit down with|put you (?:down|in)|pencil you|be (?:here|home|there|at the house)|(?:works?|better|good|best) for (?:you|y'all|me|us))\b/;
const VIRTUAL = /\b(?:zoom|facetime|video call|virtual(?:ly)?|over the phone|on the phone)\b/;
const YES = /^(?:\W|\b(?:oh|um|uh|well|and|so|all right|alright)\b)*(?:yes|yeah|yep|yup|sure|okay|ok|perfect|great|absolutely|definitely|fine|cool|you got it|will do|i can do that|(?:that|this|it|\d{1,2}(?::\d{2})?|[a-z]+day)(?:'s| is|'ll| will| would| should| sounds)? (?:be )?(?:fine|good|great|perfect|work|works|okay|ok)|sounds (?:good|great|fine|like a plan)|works for)\b/;
const TOLD = /\b(?:i'll|i will|we'll|we will|i'm going to|i'm gonna|let's|i've got you|i have you|i got you|you're|you are) (?:\w+ ){0,3}?(?:call|see|give|try|be|come|stop|swing|meet|do|say|make|down|set|all set|reach|get back|check)\b|\bput you (?:down|in)\b/;
const ASKED_FOR = /\b(?:call|try|reach|ring) (?:me|us)\b|\bgive (?:me|us) a (?:call|ring|shout)\b|\bcome (?:by|over|on by)\b/;
const NO = /\b(?:can't|cannot|can not|won't|wouldn't|don't|doesn't|didn't|not|busy|bad (?:day|time)|instead of|rather not|isn't|wasn't|unless|except)\b/;
/** Said about some other time: last week, every week. */
const PAST = /\b(?:last|every|each|was|were|used to|since|ago|already (?:called|talked|came)|called me|came by)\b/;

/** "He gets home around five", "she has softball Tuesday": about somebody's day, not about the visit. */
const THEIR_DAY = /\b(?:he|she|he's|she's|they|husband|wife|son|daughter|kids?|mom|mother|dad|father|brother|sister)\b[^.?!]*\b(?:home|off|works?|working|gets?|leaves?|back from|softball|practice|school|shift|game|church|has|have)\b/;
const ours = (text: string): string => (text.match(/[^.?!]+[.?!]*/g) ?? []).filter((s) => !THEIR_DAY.test(s) || CALL.test(s) || /\b(?:come (?:by|over)|stop by|see you)\b/.test(s)).join(' ');

interface Plan {
  days: ISODate[];
  clocks: Clock[];
  call: number;
  visit: number;
  virtual: boolean;
  /** Which line last moved it. */
  at: number;
  who: string;
  sure: boolean;
  lines: number[];
}

/** "Five thirty. He's home by five." picks the one that was offered. */
const answer = (said: Clock[], near: Plan | null, who: string): Clock[] => {
  if (said.length < 2 || !near || near.who === who) return said;
  const offered = said.filter((c) => near.clocks.some((o) => o.h === c.h && o.m === c.m));
  return offered.length ? offered.slice(0, 1) : said;
};

const clockOn = (c: Clock, kind: Agreed['kind'], day: ISODate, words: string): HHMM | null => {
  const say = c.say ?? (/\bmorning\b/.test(words) ? 'am' : /\b(?:afternoon|evening|night|tonight)\b/.test(words) && c.h !== 12 ? 'pm' : undefined);
  // A phone call at 9 or 10 is the morning. A visit at 9 on a weekday is the evening, the way he books.
  return clockFor(c.h, c.m, say ?? (kind === 'callback' ? (c.h >= 8 && c.h <= 11 ? 'am' : 'pm') : undefined), weekday(day));
};

/** The last thing both of them settled on, or null. `from` is the day of the call. */
export function agreedOn(lines: readonly SyncLine[], from: ISODate): Agreed | null {
  let plan: Plan | null = null;
  let best: Plan | null = null;
  const said = lines.map((l) => ours(plainTimes(l.text)).trim());
  const settle = (i: number) => {
    if (!plan) return;
    plan.sure = true;
    if (!plan.lines.includes(i)) plan.lines.push(i);
    if (plan.days.length) best = { ...plan, lines: [...plan.lines] };
  };
  said.forEach((text, i) => {
    const who = lines[i]!.who;
    const past = PAST.test(text);
    const days = past ? [] : daysIn(text, from);
    const clocks = past ? [] : clocksIn(text);
    const no = NO.test(text);
    const near: Plan | null = plan && i - plan.at <= 4 ? plan : null;
    if ((days.length || clocks.length) && !(no && !CALL.test(text) && !VISIT.test(text) && days.length + clocks.length < 2)) {
      // "Not Thursday. Friday." keeps the day after the no.
      const keepDays = no && days.length > 1 ? days.slice(-1) : days;
      plan = {
        days: keepDays.length ? keepDays : (near?.days ?? []),
        clocks: clocks.length ? answer(clocks, near, who) : keepDays.length && near && !near.days.includes(keepDays[0]!) && near.sure ? [] : (near?.clocks ?? []),
        call: (near?.call ?? 0) + (CALL.test(text) ? 2 : 0),
        visit: (near?.visit ?? 0) + (VISIT.test(text) ? 1 : 0),
        virtual: Boolean(near?.virtual) || VIRTUAL.test(text),
        at: i,
        who,
        sure: false,
        lines: near ? [...near.lines, i] : [i],
      };
      // One answer out of two he offered settles it, and so does saying it as a done thing.
      const picked = near && near.who !== who && !/\?\s*$/.test(lines[i]!.text.trim()) && !no;
      if (picked || TOLD.test(text) || (who === 'them' && ASKED_FOR.test(text) && !no)) settle(i);
      return;
    }
    if (!near) return;
    if (VIRTUAL.test(text)) near.virtual = true;
    if (who !== near.who && YES.test(text) && !no) settle(i);
    else if (no && who !== near.who && /\b(?:won't work|can't|doesn't work|not (?:good|going)|no good|busy)\b/.test(text)) {
      if (best && near.lines.some((n) => best!.lines.includes(n))) best = null;
      // That time is out, but what they are trying to set up stands: "How about Tuesday?"
      plan = { ...near, days: [], clocks: [], at: i, sure: false, lines: [] };
    }
  });
  const p = best as Plan | null;
  if (!p || !p.days.length) return null;
  const words = p.lines.map((n) => said[n]!).join(' ');
  const kind: Agreed['kind'] | null = p.call > p.visit ? (p.virtual && /\b(?:zoom|facetime|video|virtual)/.test(words) ? 'virtual' : 'callback') : p.visit ? (p.virtual ? 'virtual' : 'visit') : null;
  if (!kind) return null;
  const day = p.days[p.days.length - 1]!;
  // Two times still open is not an agreement.
  const time = p.clocks.length === 1 ? clockOn(p.clocks[0]!, kind, day, words) : null;
  if (kind !== 'callback' && !time) return null;
  if (day > addDays(from, 90)) return null;
  const main = p.lines.find((n) => daysIn(said[n]!, from).length || clocksIn(said[n]!).length) ?? p.lines[0]!;
  const quoted = p.lines.filter((n) => daysIn(said[n]!, from).length || clocksIn(said[n]!).length);
  return { kind, day, time, t: lines[main]!.t, quote: lines[quoted[quoted.length - 1] ?? main]!.text.trim(), unsure: p.lines.some((n) => Boolean(lines[n]!.unsure?.length)) };
}

/** The words kept with it. Left out when they are about something Fieldbook never saves. */
export function agreedNote(a: Pick<Agreed, 'quote'>): string {
  const q = a.quote.replace(/\s+/g, ' ').trim();
  if (!q || refusedAs(q)) return '';
  return `On the call: “${q.length > 140 ? `${q.slice(0, 137).trimEnd()}…` : q}”`;
}

/** Saves the offer the same way the Calls page would. `logged`: he already logged this call, so it isn't counted twice. */
export function saveAgreed(
  a: Pick<Agreed, 'kind' | 'day' | 'time'> & { note: string },
  lead: Lead,
  leads: readonly Lead[],
  existing: ExistingStops,
  ctx: Ctx,
  extras: CallExtras & { logged?: boolean } = {},
) {
  const { logged, ...rest } = extras;
  const line = lineFor(lead, { notes: a.note, as: a.kind === 'virtual' ? 'virtual' : 'visit' });
  const more = { ...rest, ...(logged ? { noCall: true } : {}) };
  if (a.day < toISODate(ctx.now)) throw new RuleError('That day has passed. Pick another one.');
  if (a.kind === 'callback') return finishLine(line, { kind: 'callback', day: a.day, time: a.time }, leads, existing, ctx, more);
  if (!a.time) throw new RuleError('Pick a time first.');
  return finishLine(line, { kind: 'book', to: landingAt(a.day, a.time, existing, ctx.schedule) }, leads, existing, ctx, more);
}

function landingAt(day: ISODate, time: HHMM, existing: ExistingStops, schedule?: Schedule): Landing {
  const slot = slotForAnyTime(day, time, schedule);
  const seat = firstOpenSeat(day, slot.key, existing.appointments as never, schedule);
  if (seat === null) throw new RuleError(`${slotText(slot)} is full that day. Pick another time.`);
  return { day, slot: slot.key, seat, exact: slot.start === time ? null : time };
}
