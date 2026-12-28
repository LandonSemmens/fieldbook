/**
 * What the Review screens ask of "the Call Review on this PC". The Windows app answers it from the real server
 * (apps/desktop/src/callreview.ts); the made-up version below answers it from made-up calls, so every screen can be
 * looked at in a browser. The screens never know which one they have.
 */
import type { BridgeState, CallDetail, CallLink, CallSummary, Highlight, Link, TranscriptLine, Waveform } from '@fieldbook/core/review';
import { demoCalls, type DemoCall } from '@fieldbook/core/demo-calls';
import type { Coaching } from '@fieldbook/core/coaching';
import type { ISODate } from '@fieldbook/core/dates';
import { normalizePhone } from '@fieldbook/core/duplicates';
import type { HeardLine, RebuttalKind } from '@fieldbook/core/rebuttals';
import type { Lead } from '@fieldbook/core/schema';
import type { OldFollowup, OldContact } from '@fieldbook/core/review-import';

export interface Snapshot {
  link: Link;
  state: BridgeState | null;
}

export interface StartRecording extends CallLink {
  /** Stop by itself when the call ends. */
  watch_hangup?: boolean;
}

export interface LiveHeard {
  /** Which call this is. */
  call: string;
  state: 'idle' | 'loading' | 'listening' | 'off';
  paused: boolean;
  rev: number;
  lines: HeardLine[];
}

export interface AiStatus {
  hasKey: boolean;
  on: boolean;
  problem: '' | 'limit' | 'key';
}
export interface RebuttalAi {
  status(): Promise<AiStatus>;
  saveKey(key: string): Promise<{ ok: boolean; why?: string }>;
  turn(on: boolean): Promise<AiStatus>;
  remove(): Promise<AiStatus>;
  /** `names` are taken out of what is sent. */
  line(ask: { kind: RebuttalKind; said: string; names: string[] }): Promise<{ line: string | null; why: string }>;
}

/** A refusal or failure from Call Review, in words he can read. */
export class ReviewError extends Error {}

export interface ReviewApi {
  readonly kind: 'shell' | 'demo';
  snapshot(): Promise<Snapshot>;
  /** Look again, and start it if it isn't running. */
  ensure(): Promise<Snapshot>;
  chooseFolder(): Promise<{ ok: boolean; why?: string }>;
  calls(): Promise<CallSummary[]>;
  detail(id: string): Promise<CallDetail>;
  waveform(id: string): Promise<Waveform>;
  /** What the audio player loads. Null when the audio is gone. */
  audioUrl(id: string): Promise<string | null>;
  saveCoach(id: string, text: string): Promise<void>;
  /** What his Claude found, with the same thing as notes. Notes he wrote himself stay (`keptHis`). */
  saveCoaching(id: string, coaching: Coaching, notes: string): Promise<{ keptHis: boolean }>;
  edit(id: string, i: number, change: { text?: string; who?: 'You' | 'Them' | 'Call'; delete?: boolean }): Promise<void>;
  restoreOriginal(id: string): Promise<void>;
  addHighlight(id: string, h: { t: number; text: string; note?: string; kind: Highlight['kind'] }): Promise<void>;
  removeHighlight(id: string, highlightId: string): Promise<void>;
  keep(id: string, keep: boolean): Promise<void>;
  /** Off the list, sound and words. It can come back for a day, then it is erased for good. */
  remove(id: string): Promise<void>;
  bringBack(id: string): Promise<void>;
  transcribe(id: string): Promise<void>;
  link(id: string, link: CallLink & { hints?: string[] }): Promise<void>;
  unlink(id: string): Promise<void>;
  /** `hints` are names it should listen for (hearing.ts). They stay on this PC. */
  startRecording(p: StartRecording & { hints?: string[] }): Promise<void>;
  setRecordingPerson(p: CallLink & { hints?: string[] }): Promise<void>;
  pauseRecording(paused: boolean): Promise<void>;
  stopRecording(): Promise<void>;
  /**
   * What Fieldbook knows about the call being recorded, so two calls never end up in one recording. 'next': another
   * number was dialed, so the last call is over. 'marked': he logged it, so it ends once they stop talking (right away
   * for no answer or a voicemail). 'unmarked': he took that back. Nothing happens when it is about someone else.
   */
  endRecording(p: { why: 'next' | 'marked' | 'unmarked'; phone: string; lead_id?: string; outcome?: string }): Promise<void>;
  /** What the other person has said on the call going on now, after `rev`. Kept nowhere. */
  live(rev: number): Promise<LiveHeard>;
  /** The AI line under a rebuttal (Gemini's free version). Missing where there is no way to reach it. */
  readonly ai?: RebuttalAi;
  /**
   * The agent's own setting, passed along once they have chosen it: while 'off', Call Review does not start recordings by
   * itself either. 'unset' takes it back, and Call Review goes on doing what it was set to do.
   */
  setPolicy(policy: 'on' | 'off' | 'unset'): Promise<void>;
  /** Opens whatever handles phone links on this PC (Phone Link). */
  dial(phone: string): Promise<boolean>;
  importPreview(): Promise<{ followups: OldFollowup[]; contacts: OldContact[] }>;
  openOldWindow(): Promise<void>;
}

// ------------------------------------------------------------------ the made-up one

export interface DemoOptions {
  /** What to pretend about the server: ready, or any of the ways it can't be reached. */
  link?: Link['kind'];
  /** Start with no calls at all. */
  empty?: boolean;
  /** A made-up recording already in progress. */
  recording?: boolean;
}

/** A made-up call for the live lines: when each is said, in seconds. */
const SAID: readonly (readonly [number, string])[] = [
  [2, 'Hey, yeah, he told me you might call.'],
  [7, 'I don’t know if I have time for all that.'],
  [24, 'We’re really not looking to spend any money.'],
  [44, 'Okay, Thursday would be better.'],
];
const AI_SAID: Partial<Record<RebuttalKind, string>> = {
  time: 'Sounds like you’ve got a lot on you, so I’ll keep it quick. Would {day} at {time1} or {time2} be easier?',
  money: 'That’s fair, and you don’t have to spend a thing to sit down with me. Would {day} at {time1} or {time2} work?',
};
const lines = (d: DemoCall) => d.detail.turns;
const gap = (ms = 120) => new Promise<void>((r) => setTimeout(r, ms));

/** Plays one call at a time from memory. Edits keep the original, like the real thing. */
export function demoReviewApi(today: ISODate, leads: readonly Pick<Lead, 'id' | 'name'>[], opts: DemoOptions = {}): ReviewApi {
  const calls: DemoCall[] = opts.empty ? [] : structuredClone(demoCalls(today, leads));
  const originals = new Map<string, TranscriptLine[]>();
  const bin = new Map<string, DemoCall>();
  let link: Link = { kind: (opts.link ?? 'ready') as Link['kind'] } as Link;
  let rec: { since: number; paused: boolean; link: CallLink } | null = opts.recording ? { since: Date.now() - 75_000, paused: false, link: { lead_name: 'Dana Whitfield', lead_id: leads.find((l) => l.name === 'Dana Whitfield')?.id } } : null;
  let policy: 'on' | 'off' | null = null;
  const opened = Date.now();
  let ai: AiStatus = { hasKey: Boolean(opts.recording), on: true, problem: '' };
  const find = (id: string) => {
    const c = calls.find((x) => x.summary.id === id);
    if (!c) throw new ReviewError('That call is not on this PC any more.');
    return c;
  };
  const state = (): BridgeState => ({
    recording: rec && {
      active: true,
      paused: rec.paused,
      elapsed: Math.floor((Date.now() - rec.since) / 1000),
      you: 0.35 + 0.3 * Math.abs(Math.sin(Date.now() / 700)),
      them: rec.paused ? 0 : 0.2 + 0.5 * Math.abs(Math.sin(Date.now() / 1100)),
      down: [],
      gaps: [],
      contact: rec.link.lead_name ?? '',
      lead_id: rec.link.lead_id ?? '',
      lead_name: rec.link.lead_name ?? '',
      id: 'live',
      auto: false,
    },
    policy,
    last_saved: { id: null, auto: false, discarded: false, at: 0 },
    alerts: [],
    job: { call: calls.find((c) => c.summary.status === 'transcribing')?.summary.id ?? null, progress: 0.4, error: null, queued: [] },
    model: { name: 'small', cached: true, downloading: false, error: '' },
    autostart: { enabled: false },
  });
  const snap = (): Snapshot => ({ link, state: link.kind === 'ready' ? state() : null });
  const needReady = () => {
    if (link.kind !== 'ready') throw new ReviewError('Call Review is not running.');
  };
  return {
    kind: 'demo',
    snapshot: async () => (await gap(40), snap()),
    ensure: async () => {
      await gap(400);
      if (link.kind === 'stopped' || link.kind === 'failed' || link.kind === 'older-copy' || link.kind === 'starting') link = { kind: 'ready' };
      return snap();
    },
    chooseFolder: async () => ({ ok: false, why: '' }),
    calls: async () => (needReady(), await gap(), calls.map((c) => c.summary)),
    detail: async (id) => (needReady(), await gap(), structuredClone(find(id).detail)),
    waveform: async (id) => (needReady(), await gap(), find(id).wave),
    audioUrl: async () => null,
    saveCoach: async (id, text) => void (find(id).detail.review = text, (find(id).summary.has_review = Boolean(text.trim()))),
    saveCoaching: async (id, coaching, notes) => {
      const c = find(id);
      const at = new Date().toISOString();
      c.detail.coaching = { ...coaching, at };
      Object.assign(c.summary, { coached_at: at, junk: Boolean(coaching.junk) });
      const keptHis = Boolean(c.detail.review.trim());
      if (!keptHis) (c.detail.review = notes), (c.summary.has_review = Boolean(notes));
      return { keptHis };
    },
    edit: async (id, i, change) => {
      const c = find(id);
      if (!originals.has(id)) originals.set(id, structuredClone(lines(c)));
      const t = lines(c).find((l) => l.i === i);
      if (!t) throw new ReviewError('That line is not there any more.');
      if (change.delete) c.detail.turns = lines(c).filter((l) => l.i !== i);
      else {
        if (change.text !== undefined && change.text !== t.text) (t.was = t.was ?? t.text), (t.text = change.text), (t.edited = true);
        if (change.who) (t.was_who = t.was_who ?? t.who), (t.who = change.who.toLowerCase() as TranscriptLine['who']), (t.edited = true);
      }
      c.detail.edited = true;
    },
    restoreOriginal: async (id) => {
      const c = find(id);
      const was = originals.get(id);
      if (was) c.detail.turns = was;
      else c.detail.turns = lines(c).map((l) => ({ ...l, text: l.was ?? l.text, edited: false, was: null, who: l.was_who ?? l.who, was_who: null }));
      c.detail.edited = false;
      originals.delete(id);
    },
    addHighlight: async (id, h) => void find(id).detail.highlights.push({ id: Math.random().toString(16).slice(2, 10), note: '', ...h }),
    removeHighlight: async (id, hid) => void (find(id).detail.highlights = find(id).detail.highlights.filter((h) => h.id !== hid)),
    keep: async (id, keep) => void (find(id).summary.keep = keep),
    remove: async (id) => {
      const c = find(id);
      bin.set(id, c);
      calls.splice(calls.indexOf(c), 1);
    },
    bringBack: async (id) => {
      const c = bin.get(id);
      if (!c) throw new ReviewError('That call can’t be brought back any more.');
      bin.delete(id);
      calls.push(c);
      calls.sort((a, b) => b.summary.started.localeCompare(a.summary.started));
    },
    transcribe: async (id) => void (find(id).summary.status = 'transcribing'),
    link: async (id, { hints: _, ...l }) => {
      const c = find(id);
      c.summary.link = { ...(c.summary.link ?? {}), ...l };
      c.detail.link = c.summary.link;
    },
    unlink: async (id) => void ((find(id).summary.link = null), (find(id).detail.link = null)),
    startRecording: async (p) => {
      needReady();
      if (policy === 'off') throw new ReviewError('Recording is off in Fieldbook. Turn it on in Settings first.');
      rec = { since: Date.now(), paused: false, link: p };
    },
    setRecordingPerson: async (p) => void (rec && (rec.link = p)),
    pauseRecording: async (paused) => void (rec && (rec.paused = paused)),
    stopRecording: async () => void (rec = null),
    endRecording: async ({ why, phone, lead_id }) => {
      if (!rec) return;
      const same = rec.link.phone && phone ? normalizePhone(rec.link.phone) === normalizePhone(phone) : Boolean(lead_id) && rec.link.lead_id === lead_id;
      if (why === 'next' ? !same : why === 'marked' && same) rec = null;
    },
    live: async (rev) => {
      if (!rec) return { call: '', state: 'idle', paused: false, rev: 0, lines: [] };
      const t = (Date.now() - Math.max(rec.since, opened)) / 1000;
      const said = SAID.map(([at, text], i) => ({ id: i + 1, start: at - 2, end: at, text, done: true })).filter((l) => l.end <= t);
      return { call: 'live', state: 'listening', paused: rec.paused, rev: said.length, lines: said.slice(rev) };
    },
    ai: {
      status: async () => ai,
      saveKey: async (key) => (await gap(400), key.trim().length < 20 ? { ok: false, why: 'That doesn’t look like a Gemini key. Copy the whole thing and paste it again.' } : ((ai = { hasKey: true, on: true, problem: '' }), { ok: true })),
      turn: async (on) => (ai = { ...ai, on }),
      remove: async () => (ai = { hasKey: false, on: true, problem: '' }),
      line: async ({ kind }) => (await gap(1200), { line: AI_SAID[kind] ?? null, why: '' }),
    },
    setPolicy: async (p) => void (policy = p === 'unset' ? null : p),
    dial: async () => true,
    importPreview: async () => ({
      followups: [
        { id: 'f1', text: 'Send Dana the brochure', due: '', done: false, call: '', who: 'Dana Whitfield' },
        { id: 'f2', text: 'Call Gary back about the video visit', due: addDaysIso(today, 3), done: false, call: '', who: 'Gary Nolan' },
        { id: 'f3', text: 'Ask Andrea about the second time', due: '', done: true, call: '', who: 'Andrea Fuller' },
        { id: 'f4', text: 'Check the old script', due: '', done: false, call: '', who: '' },
      ],
      contacts: [
        { name: 'Dana Whitfield', phone: '251-555-0142', notes: 'Prefers evenings', calls: 2, last: today, sold: false },
        { name: 'Pat Quill', phone: '251-555-0161', notes: 'Brother of a coworker', calls: 1, last: today, sold: false },
        { name: 'Wes Hartley', phone: '', notes: '', calls: 0, last: '', sold: false },
      ],
    }),
    openOldWindow: async () => {},
  };
}

function addDaysIso(day: ISODate, n: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
