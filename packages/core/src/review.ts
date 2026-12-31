/**
 * Call Review inside Fieldbook: what the Windows app gets from the Call Review server on this PC, and the plain
 * rules the screens need (the list and its filters, the script check, the numbers, the "where this person is on
 * your route" card, what to say when the server can't be reached, and what is saved to sync).
 *
 * Audio never appears in a synced row. The words and details do.
 */
import { type ChangeSet, type Ctx, emptyChanges } from './booking';
import { cleanCoaching, type Coaching, coachingOf } from './coaching';
import { type ISODate, dayShort, formatTime, parseISODate, toISODate, weekday } from './dates';
import { normalizePhone } from './duplicates';
import { type RecordingWarning, recordingWarning } from './recording';
import type { Appointment, CallReview, CallReviewStatus, Lead } from './schema';

// ------------------------------------------------------------------ what the server sends

/** The person (and what came of it) a recording was linked to. */
export interface CallLink {
  lead_id?: string;
  lead_name?: string;
  phone?: string;
  /** A Fieldbook call outcome word: booked, callback, ... */
  outcome?: string;
  script_id?: string;
  script_name?: string;
  attempt_id?: string;
  linked_at?: string;
}

export type CallStatus = 'recording' | 'finishing' | 'transcribing' | 'queued' | 'needs_finishing' | 'ready' | 'needs_transcript';

export interface CallSummary {
  id: string;
  /** 'YYYY-MM-DDTHH:MM:SS', this PC's clock. */
  started: string;
  seconds: number;
  title: string;
  contact: string;
  ctype: string;
  /** Call Review's own outcome ("Sold / app submitted"). */
  outcome: string;
  imported: boolean;
  audio: boolean;
  status: CallStatus;
  recovered: boolean;
  needs_finishing: boolean;
  gaps: number;
  talk_share: number | null;
  words: number | null;
  has_review: boolean;
  demo: boolean;
  highlights: number;
  keep: boolean;
  audio_deleted: boolean;
  link: CallLink | null;
  transcribed: boolean;
  /** When his Claude last coached it. Empty: not yet. */
  coached_at?: string;
  /** His Claude found nobody to coach on it. */
  junk?: boolean;
  notes?: string;
  snippet?: { t: number; text: string } | null;
}

export type Who = 'you' | 'them' | 'call';
export type Spans = readonly (readonly [number, number])[];

export interface TranscriptLine {
  i: number;
  t: number;
  end: number;
  who: Who;
  text: string;
  /** Which parts of `text` the speech model wasn't sure it heard right: [start, end]. */
  unsure?: Spans;
  /** Fixed by hand. The words that were there are in `was`. */
  edited?: boolean;
  was?: string | null;
  was_who?: Who | null;
}

export interface CallNumbers {
  duration_seconds: number;
  mixed?: boolean;
  you_talk_share_pct?: number | null;
  you?: { talk_seconds: number; words: number; words_per_minute: number | null };
  them?: { talk_seconds: number; words: number; words_per_minute: number | null };
  your_questions?: number;
  filler_total?: number;
  your_filler_words?: Record<string, number>;
  you_cut_in_on_them?: number;
  they_cut_in_on_you?: number;
  your_longest_turn_seconds?: number;
  avg_pause_before_you_reply_seconds?: number | null;
  insights?: { tips?: string[]; good?: string[]; follow_ups?: { who: string; t: number; text: string }[] };
}

export interface Objection {
  type: string;
  t: number;
  text: string;
  reply: { t: number; text: string } | null;
  script: string[];
}
export interface FlowStep {
  name: string;
  required: boolean;
  hit: { t: number; text?: string } | null;
}
export interface BookCheck {
  pct_required: number | null;
  sections: { name: string; pct: number | null; lines: { text: string; required: boolean; status: 'said' | 'partly' | 'missed'; t: number | null }[] }[];
}
export interface CallAnalysis {
  flow: FlowStep[];
  close_attempts: { t: number; text: string }[];
  objections: Objection[];
  risky: { phrase: string; t: number; text: string }[];
  sensitive: { kind: string; t: number; who: string }[];
  money: { t: number; who: string; amount: string }[];
  script: BookCheck | null;
}

export interface Highlight {
  id: string;
  t: number;
  text: string;
  note: string;
  kind: 'good' | 'learn';
}

export interface Notice {
  level: 'warn' | 'bad';
  text: string;
  action?: string;
  label?: string;
}

export interface CallDetail {
  summary: CallSummary;
  meta: { notes?: string | null; gaps?: { who: string; start: number; end: number | null }[] | null };
  turns: TranscriptLine[];
  /** Someone spoke here and no words came out. Older calls have none. */
  unheard?: { t: number; end: number; who: Who }[];
  edited: boolean;
  numbers: CallNumbers | null;
  analysis: CallAnalysis | null;
  /** Coach notes. */
  review: string;
  /** What his Claude found, in parts. */
  coaching?: Coaching | null;
  highlights: Highlight[];
  link: CallLink | null;
  notices: Notice[];
  job_error: string | null;
}

export interface Waveform {
  seconds: number;
  you: number[];
  them: number[];
  source: 'audio' | 'transcript' | 'none';
}

export interface LiveRecording {
  active: true;
  paused: boolean;
  elapsed: number;
  you: number;
  them: number;
  down: string[];
  gaps: unknown;
  contact: string;
  lead_id: string;
  lead_name: string;
  id: string;
  auto: boolean;
}

export interface BridgeState {
  recording: LiveRecording | null;
  policy: 'on' | 'off' | null;
  last_saved: { id: string | null; auto: boolean; discarded: boolean; at: number };
  alerts: { id: string; level: string; text: string }[];
  job: { call: string | null; progress: number; error: string | null; queued: string[] };
  model: { name: string; cached: boolean | null; downloading: boolean; error: string };
  autostart: { enabled: boolean };
}

// ------------------------------------------------------------------ is the server there?

/** Why Call Review can't be used right now. 'ready' is the only one where everything works. */
export type Link =
  | { kind: 'checking' }
  | { kind: 'ready' }
  | { kind: 'starting' }
  | { kind: 'not-installed' }
  | { kind: 'older-copy' }
  | { kind: 'stopped' }
  | { kind: 'failed'; why: string }
  | { kind: 'not-windows' };

export interface Problem {
  title: string;
  body: string;
  /** What the one button does. */
  action?: 'find' | 'retry' | 'open-old' | 'none';
  actionLabel?: string;
}

/** The plain words for each way it can fail, so the page never shows a blank or a spinner that never ends. */
export function problemOf(link: Link): Problem | null {
  switch (link.kind) {
    case 'ready':
    case 'checking':
      return null;
    case 'starting':
      return { title: 'Starting Call Review…', body: 'It takes up to half a minute the first time. Your calls will show here as soon as it is ready.' };
    case 'not-installed':
      return {
        title: 'Call Review isn’t set up on this PC',
        body: 'Call Review is the part that records your calls on this PC and writes them out. It needs the Call Review program, Phone Link (to carry your iPhone calls to the PC) and a microphone. If it is already on this PC, point Fieldbook at its folder. If not, you can still see calls that were recorded on another PC of yours once sync is on.',
        action: 'find',
        actionLabel: 'Choose the Call Review folder',
      };
    case 'older-copy':
      return {
        title: 'An older copy of Call Review is running',
        body: 'It was started before it learned to work with Fieldbook. Close it (the window and its icon near the clock), then press Try again and Fieldbook will start the new one.',
        action: 'retry',
        actionLabel: 'Try again',
      };
    case 'stopped':
      return {
        title: 'Call Review stopped',
        body: 'Fieldbook lost touch with it. A recording that was going is saved on this PC and is finished the next time Call Review starts. Nothing was lost.',
        action: 'retry',
        actionLabel: 'Start it again',
      };
    case 'failed':
      return { title: 'Call Review would not start', body: link.why, action: 'retry', actionLabel: 'Try again' };
    case 'not-windows':
      return {
        title: 'Recording happens on your PC',
        body: 'This device shows the calls and words your PC saved. The audio stays on the PC, so it can’t be played here.',
      };
  }
}

// ------------------------------------------------------------------ the list

const clock2 = (n: number) => String(n).padStart(2, '0');

/** 6:48, or 1:04:10 for a long call. */
export function clockText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${clock2(m)}:${clock2(s % 60)}` : `${m}:${clock2(s % 60)}`;
}

/** "Today 4:08 pm", "Yesterday 3:52 pm", "Fri 5:12 pm", "Dec 3 5:12 pm". */
export function whenText(started: string, now: Date): string {
  const day: ISODate = started.slice(0, 10);
  const time = formatTime(started.slice(11, 16));
  const today = toISODate(now);
  if (day === today) return `Today ${time}`;
  const diff = Math.round((parseISODate(today).getTime() - parseISODate(day).getTime()) / 86_400_000);
  if (diff === 1) return `Yesterday ${time}`;
  if (diff > 1 && diff < 7) return `${dayShort(day).split(' ')[0]} ${time}`;
  return `${dayShort(day)} ${time}`;
}

/** A number with no name on it yet: 251-555-0110. */
const penned = (phone: string | undefined) => normalizePhone(phone)?.replace(/^(\d{3})(\d{3})/, '$1-$2-') ?? '';
export function callName(c: Pick<CallSummary, 'link' | 'contact' | 'title' | 'started'>): string {
  return c.link?.lead_name || c.contact || c.title || penned(c.link?.phone) || `Call at ${formatTime(c.started.slice(11, 16))}`;
}

const OUTCOME_WORDS: Record<string, string> = {
  booked: 'Booked',
  callback: 'Callback',
  no_answer: 'No answer',
  voicemail: 'Voicemail',
  not_interested: 'Not interested',
  wrong_number: 'Wrong number',
};

export type OutcomeTone = 'good' | 'quiet';
/** What came of a call, as a word and whether it is the good kind. Fieldbook's word wins over Call Review's. */
export function outcomeOf(c: Pick<CallSummary, 'link' | 'outcome'>): { text: string; tone: OutcomeTone } {
  const mine = c.link?.outcome ? (OUTCOME_WORDS[c.link.outcome] ?? c.link.outcome) : '';
  const text = mine || c.outcome || '';
  return { text, tone: /^booked$|^sold/i.test(text) ? 'good' : 'quiet' };
}

/** Why a call row says what it says about being worked on. Never a bare color. */
export function statusText(c: Pick<CallSummary, 'status' | 'transcribed' | 'needs_finishing' | 'gaps' | 'recovered'>): string | null {
  switch (c.status) {
    case 'recording':
      return 'Recording now';
    case 'finishing':
      return 'Saving the audio…';
    case 'transcribing':
      return 'Writing out the words…';
    case 'queued':
      return 'Waiting to be written out';
    case 'needs_finishing':
      return 'Audio needs finishing';
    case 'needs_transcript':
      return 'No words yet';
  }
  if (c.gaps) return 'Audio missing in places';
  if (c.recovered) return 'Recovered';
  return null;
}

/**
 * A call with nobody to learn from: voicemail, no answer, a wrong number, or no words at all. It stays out of the list
 * unless he asks. One he kept, marked or wrote notes on is never junk.
 */
export function isJunk(c: Pick<CallSummary, 'status' | 'link' | 'outcome' | 'keep' | 'highlights' | 'has_review' | 'words' | 'transcribed' | 'junk'>): boolean {
  if (c.status !== 'ready' || c.keep || c.highlights > 0) return false;
  if (c.junk) return true;
  if (c.has_review) return false;
  const said = outcomeOf(c).text;
  if (/^(?:voicemail|no answer|wrong number)$/i.test(said)) return true;
  return !said && c.transcribed && c.words === 0;
}

export type CallFilter = 'all' | 'booked' | 'review' | 'unlinked';
export const CALL_FILTERS: readonly { id: CallFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'booked', label: 'Booked' },
  { id: 'review', label: 'Not reviewed' },
  { id: 'unlinked', label: 'No person yet' },
];

/** The calls to list. `query` is matched on the person, the words (when the server found them) and notes. */
export function filterCalls<T extends CallSummary>(calls: readonly T[], filter: CallFilter, query = ''): T[] {
  const q = query.trim().toLowerCase();
  return calls.filter((c) => {
    if (c.demo && filter !== 'all') return false;
    if (filter === 'booked' && !(outcomeOf(c).tone === 'good')) return false;
    if (filter === 'review' && (c.has_review || c.status !== 'ready')) return false;
    if (filter === 'unlinked' && c.link?.lead_id) return false;
    if (!q) return true;
    return [callName(c), c.title, c.contact, c.notes ?? '', c.snippet?.text ?? ''].some((s) => s.toLowerCase().includes(q));
  });
}

/** Under the list heading: "This week · 41 calls · 12 booked". */
export function listSummary(calls: readonly CallSummary[], now: Date): string {
  const monday = toISODate(new Date(now.getTime() - ((weekday(toISODate(now)) + 6) % 7) * 86_400_000));
  const week = calls.filter((c) => !c.demo && !isJunk(c) && c.started.slice(0, 10) >= monday);
  const booked = week.filter((c) => outcomeOf(c).tone === 'good').length;
  if (!week.length) return calls.length ? `Nothing this week yet · ${calls.length} in all` : 'No calls yet';
  return `This week · ${week.length} call${week.length === 1 ? '' : 's'} · ${booked} booked`;
}

// ------------------------------------------------------------------ numbers

export interface NumberCard {
  value: string;
  label: string;
}

/** The four small numbers on the board, then the rest. */
export function numberCards(n: CallNumbers | null): NumberCard[] {
  if (!n || n.mixed || n.you_talk_share_pct == null) return [];
  const wpm = n.you?.words_per_minute;
  return [
    { value: String(n.your_questions ?? 0), label: 'Questions asked' },
    { value: wpm ? String(wpm) : '—', label: 'Words a minute' },
    { value: String(n.you_cut_in_on_them ?? 0), label: 'Cut-ins' },
    { value: clockText(n.your_longest_turn_seconds ?? 0), label: 'Longest stretch' },
    { value: String(n.filler_total ?? 0), label: 'Filler words' },
    { value: n.avg_pause_before_you_reply_seconds == null ? '—' : `${n.avg_pause_before_you_reply_seconds}s`, label: 'Pause before you reply' },
  ];
}

export function talkShare(n: CallNumbers | null): { you: number; them: number } | null {
  if (!n || n.mixed || n.you_talk_share_pct == null) return null;
  return { you: n.you_talk_share_pct, them: 100 - n.you_talk_share_pct };
}

// ------------------------------------------------------------------ script check

export interface ScriptStepLike {
  title: string;
  line: string;
}
export interface CheckRow {
  label: string;
  said: 'yes' | 'partly' | 'no';
  at: number | null;
}

const STOP = new Set('a an the and or but if so to of in on at for with you your yours i me my we our us is are was were be been it its this that there here do does did have has had can will would could just about'.split(' '));
const stem = (w: string) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w);
function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/['’]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 1 && !STOP.has(w))
      .map(stem),
  );
}

/**
 * Did he say each step of the script he used? A step counts as said when most of its meaningful words are in
 * what he said within one to three sentences in a row. Only his own lines ('you') are looked at.
 * This is a pattern match on an automatic transcript: good for spotting gaps, never a ruling.
 */
export function scriptCheck(steps: readonly ScriptStepLike[], lines: readonly TranscriptLine[]): CheckRow[] {
  const mine = lines.filter((l) => l.who === 'you' || l.who === 'call');
  const sentences = mine.flatMap((l) => l.text.split(/(?<=[.!?])\s+/).filter(Boolean).map((text) => ({ t: l.t, w: words(text) })));
  const windows: { t: number; w: Set<string>; size: number }[] = [];
  for (let i = 0; i < sentences.length; i++)
    for (const n of [1, 2, 3]) {
      const chunk = sentences.slice(i, i + n);
      if (chunk.length === n) windows.push({ t: chunk[0]!.t, w: new Set(chunk.flatMap((c) => [...c.w])), size: n });
    }
  return steps.map((s) => {
    const want = words(s.line.replace(/\{[^}]*\}/g, ' '));
    if (!want.size) return { label: s.title, said: 'no', at: null };
    let best = 0;
    let at: number | null = null;
    let size = 9;
    for (const w of windows) {
      const hit = [...want].filter((x) => w.w.has(x)).length / want.size;
      // On a tie the tighter match wins, so the time points at the sentence itself.
      if (hit > best || (hit === best && hit > 0 && w.size < size)) [best, at, size] = [hit, w.t, w.size];
    }
    return { label: s.title, said: best >= 0.7 ? 'yes' : best >= 0.45 ? 'partly' : 'no', at: best >= 0.45 ? at : null };
  });
}

// ------------------------------------------------------------------ coach notes

export interface CoachPart {
  title: string;
  body: string;
}

/** Splits notes written as "**Went well.** text" or "## Went well" into parts. One part with no title when it has no headings. */
export function coachParts(text: string): CoachPart[] {
  const t = text.trim();
  if (!t) return [];
  const re = /^(?:#{1,4}\s*(.+?)\s*$|\*\*(.+?)\*\*[.:]?\s*)/gm;
  const marks = [...t.matchAll(re)];
  if (!marks.length) return [{ title: '', body: t }];
  const out: CoachPart[] = [];
  const lead = t.slice(0, marks[0]!.index).trim();
  if (lead) out.push({ title: '', body: lead });
  marks.forEach((m, k) => {
    const end = k + 1 < marks.length ? marks[k + 1]!.index : t.length;
    const body = t.slice(m.index + m[0].length, end).trim();
    out.push({ title: (m[1] ?? m[2] ?? '').replace(/[.:]$/, ''), body });
  });
  return out;
}

// ------------------------------------------------------------------ where this person is on your route

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface RouteCard {
  /** "On Thursday's route" or "Not booked yet". */
  title: string;
  /** "5:30 pm · 2207 Hollow Bend Rd" */
  line: string | null;
  spot: string | null;
  booked: boolean;
}

export function routeCard(
  lead: Pick<Lead, 'id' | 'address' | 'spot_it'> | null | undefined,
  appointments: readonly Pick<Appointment, 'lead_id' | 'status' | 'day' | 'slot' | 'exact_time' | 'kind'>[],
  now: Date,
): RouteCard {
  if (!lead) return { title: 'Not on anyone’s page yet', line: 'Link this call to a person to see where they are on your route.', spot: null, booked: false };
  const today = toISODate(now);
  const next = appointments
    .filter((a) => a.lead_id === lead.id && a.status === 'booked' && a.day >= today)
    .sort((a, b) => a.day.localeCompare(b.day) || (a.exact_time ?? a.slot ?? '').localeCompare(b.exact_time ?? b.slot ?? ''))[0];
  if (!next) return { title: 'Not booked yet', line: lead.address ?? null, spot: lead.spot_it ? `Spot it: ${lead.spot_it}` : null, booked: false };
  const time = formatTime((next.exact_time ?? next.slot) as string);
  const where = next.kind === 'virtual' ? 'Virtual' : lead.address;
  return {
    title: next.day === today ? 'On today’s route' : `On ${DAY[weekday(next.day)]}’s route`,
    line: [time, where].filter(Boolean).join(' · '),
    spot: lead.spot_it ? `Spot it: ${lead.spot_it}` : null,
    booked: true,
  };
}

// ------------------------------------------------------------------ the recording light

export interface Light {
  recording: boolean;
  elapsed?: string;
  you?: number;
  them?: number;
}

const level = (peak: number) => Math.min(1, Math.max(0, peak));

/** The Recording pill on the PC, from what the server says. Nothing recording is the plain "Not recording". */
export function lightFromState(state: BridgeState | null): Light {
  const r = state?.recording;
  if (!r) return { recording: false };
  return { recording: true, elapsed: clockText(r.elapsed), you: level(r.you), them: level(r.them) };
}

/** A recording starts more than a minute without news: the PC stopped saying so. */
export const STALE_MS = 90_000;

/** The phone's pill: the PC's recording row, if it has been heard from lately. */
export function lightFromRows(rows: readonly Pick<CallReview, 'status' | 'updated_at'>[], now: Date): Light {
  const live = rows.some((r) => r.status === 'recording' && now.getTime() - new Date(r.updated_at).getTime() < STALE_MS);
  return { recording: live };
}

// ------------------------------------------------------------------ what syncs

export interface SyncLine {
  t: number;
  who: Who;
  text: string;
  unsure?: Spans;
}

/** A line cut into plain and unsure pieces, in order. Spans that don't fit the text are left out, never a crash. */
export function pieces(line: { text: string; unsure?: Spans }): { text: string; unsure: boolean }[] {
  const out: { text: string; unsure: boolean }[] = [];
  let at = 0;
  for (const span of Array.isArray(line.unsure) ? (line.unsure as Spans) : []) {
    const [a, b] = Array.isArray(span) ? (span as unknown as [number, number]) : [NaN, NaN];
    if (!(Number.isInteger(a) && Number.isInteger(b) && a >= at && b > a && b <= line.text.length)) continue;
    if (a > at) out.push({ text: line.text.slice(at, a), unsure: false });
    out.push({ text: line.text.slice(a, b), unsure: true });
    at = b;
  }
  if (at < line.text.length || !out.length) out.push({ text: line.text.slice(at), unsure: false });
  return out;
}
export const isUnsure = (line: { text: string; unsure?: Spans }) => pieces(line).some((p) => p.unsure);

/** The row that goes to Supabase and the phone. No audio, no file paths, no device names. */
export function toCallReviewRow(
  c: CallSummary,
  detail: Pick<CallDetail, 'turns' | 'numbers' | 'review' | 'edited' | 'coaching'> | null,
  ctx: Pick<Ctx, 'ownerId' | 'now'>,
  existing?: Pick<CallReview, 'id' | 'created_at'>,
): CallReview {
  const iso = ctx.now.toISOString();
  const status: CallReviewStatus = c.status === 'recording' ? 'recording' : c.status === 'ready' ? 'ready' : c.status === 'needs_transcript' ? 'needs_transcript' : 'transcribing';
  return {
    id: existing?.id ?? crypto.randomUUID(),
    owner_id: ctx.ownerId,
    created_at: existing?.created_at ?? iso,
    updated_at: iso,
    callreview_call_id: c.id,
    lead_id: c.link?.lead_id || null,
    lead_name: c.link?.lead_name || c.contact || null,
    started_at: c.started,
    seconds: Math.round(c.seconds),
    status,
    outcome: outcomeOf(c).text || null,
    script_name: c.link?.script_name || null,
    talk_share: c.talk_share,
    // The coaching travels in here, so it needs no column of its own. An app that doesn't know it skips it.
    numbers: detail?.numbers || detail?.coaching ? JSON.stringify({ ...detail.numbers, ...(detail.coaching ? { coaching: cleanCoaching(detail.coaching) } : {}) }) : null,
    summary: detail?.review?.trim() || null,
    transcript: detail ? JSON.stringify(detail.turns.map<SyncLine>((l) => ({ t: l.t, who: l.who, text: l.text, ...(l.unsure?.length ? { unsure: l.unsure } : {}) }))) : null,
    edited: detail?.edited ? 1 : 0,
  };
}

/** The lines of a synced row. Bad or missing JSON is an empty transcript, never a crash. */
export function linesOf(row: Pick<CallReview, 'transcript'>): SyncLine[] {
  try {
    const v: unknown = JSON.parse(row.transcript ?? '[]');
    return Array.isArray(v) ? v.filter((l): l is SyncLine => !!l && typeof l.text === 'string' && typeof l.t === 'number') : [];
  } catch {
    return [];
  }
}

export function numbersOf(row: Pick<CallReview, 'numbers'>): CallNumbers | null {
  try {
    if (!row.numbers) return null;
    const { coaching: _, ...n } = JSON.parse(row.numbers) as CallNumbers & { coaching?: unknown };
    return Object.keys(n).length ? (n as CallNumbers) : null;
  } catch {
    return null;
  }
}

/** A synced row shown in the same list as a live call (phone, or a PC with no server). */
export function summaryOfRow(r: CallReview): CallSummary {
  const coaching = coachingOf(r);
  return {
    id: r.callreview_call_id,
    started: r.started_at,
    seconds: r.seconds,
    title: '',
    contact: r.lead_name ?? '',
    ctype: '',
    outcome: r.outcome ?? '',
    imported: false,
    audio: false,
    status: r.status === 'ready' ? 'ready' : r.status === 'recording' ? 'recording' : r.status === 'needs_transcript' ? 'needs_transcript' : 'transcribing',
    recovered: false,
    needs_finishing: false,
    gaps: 0,
    talk_share: r.talk_share,
    words: null,
    has_review: Boolean(r.summary),
    demo: false,
    highlights: 0,
    keep: false,
    audio_deleted: true,
    link: r.lead_id || r.lead_name ? { lead_id: r.lead_id ?? undefined, lead_name: r.lead_name ?? undefined, script_name: r.script_name ?? undefined } : null,
    transcribed: Boolean(r.transcript),
    ...(coaching ? { coached_at: coaching.at ?? '', junk: Boolean(coaching.junk) } : {}),
  };
}

// ------------------------------------------------------------------ joining a recording to the call he logged (dialed.ts finds which)

/** Puts the recording on the dial (and its length), so the person's history shows both. */
export function linkAttempt(attemptId: string, callId: string, seconds: number, ctx: Pick<Ctx, 'now'>): ChangeSet {
  const changes = emptyChanges();
  changes.update.call_attempts.push({ id: attemptId, patch: { callreview_call_id: callId, duration_s: Math.round(seconds), updated_at: ctx.now.toISOString() } });
  return changes;
}

/** The words a person's page says about a recording: "Recorded, 6:48" or nothing. */
export function recordedLine(seconds: number | null | undefined): string | null {
  return seconds ? `Recorded, ${clockText(seconds)}` : null;
}

// ------------------------------------------------------------------ keeping the synced rows up to date

/** True when a call on this PC is not in Fieldbook yet, or Fieldbook's copy is out of date (so it is worth fetching). */
export function needsMirror(c: CallSummary, row: Pick<CallReview, 'status' | 'lead_id' | 'lead_name' | 'outcome' | 'script_name' | 'seconds' | 'talk_share' | 'transcript' | 'summary'> & Partial<Pick<CallReview, 'numbers'>> | undefined): boolean {
  if (c.demo || c.status === 'queued' || c.status === 'finishing' || c.status === 'needs_finishing') return false;
  if (!row) return true;
  const want = toCallReviewRow(c, null, { ownerId: '', now: new Date(0) });
  if (c.status === 'ready' && c.transcribed && !row.transcript) return true;
  if (c.has_review && !row.summary) return true;
  if (c.coached_at && !row.numbers?.includes(c.coached_at)) return true;
  return want.status !== row.status || want.lead_id !== row.lead_id || want.lead_name !== row.lead_name || want.outcome !== row.outcome || want.script_name !== row.script_name || want.seconds !== row.seconds || want.talk_share !== row.talk_share;
}

/**
 * The row to store for a call: a new one, or the existing one brought up to date. `detail` is null until the words are
 * written out (the words already stored are kept). This is a copy of what is on the PC, not something he did, so it is
 * not an undoable change: the screens put the row straight into the list.
 */
export function mirrorRow(
  c: CallSummary,
  detail: Pick<CallDetail, 'turns' | 'numbers' | 'review' | 'edited' | 'coaching'> | null,
  existing: CallReview | undefined,
  ctx: Pick<Ctx, 'ownerId' | 'now'>,
): CallReview {
  const kept = existing
    ? { turns: linesOf(existing).map((l, i) => ({ i, t: l.t, end: l.t, who: l.who, text: l.text, unsure: l.unsure })), numbers: numbersOf(existing), coaching: coachingOf(existing), review: existing.summary ?? '', edited: existing.edited === 1 }
    : null;
  const row = toCallReviewRow(c, detail ?? (existing?.transcript ? kept : null), ctx, existing);
  return row;
}

/** Puts a row into the list: replaces the one with the same id, or adds it. */
export function withRow(rows: readonly CallReview[], row: CallReview): CallReview[] {
  return rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row];
}

// ------------------------------------------------------------------ when a recording may start

export type RecordPlan = { do: 'nothing' } | { do: 'start' } | { do: 'ask'; warning: RecordingWarning };

type Callee = { phone?: string | null; address?: string | null; do_not_call?: number | boolean | null };

/** He pressed Record. In a Florida-looking case it asks first: everyone on the call has to agree. */
export function pressRecord(who: Callee | null | undefined): Exclude<RecordPlan, { do: 'nothing' }> {
  const warning = recordingWarning(true, who ?? {});
  return warning ? { do: 'ask', warning } : { do: 'start' };
}
/** He tapped a number. Nothing is recorded because of that, unless he has turned on recording every call. */
export const planRecording = (auto: boolean, who: Callee | null | undefined): RecordPlan => (!auto || !who || who.do_not_call ? { do: 'nothing' } : pressRecord(who));
