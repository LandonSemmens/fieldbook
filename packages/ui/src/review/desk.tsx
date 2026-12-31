/**
 * Call Review as the rest of the app sees it: is it there, is it recording, what calls does it hold, and the
 * joining of Calls and Review (a tap on a phone number dials, his Record button records that call, and a finished recording is put on
 * the call he logged). Nothing is recorded by itself unless he turned that on, and Call Review is told the same. One of
 * these per Windows app. It does nothing when the app has no way to reach Call Review.
 */
import {
  type BridgeState,
  type CallSummary,
  type Light,
  lightFromState,
  linkAttempt,
  type Link,
  mirrorRow,
  needsMirror,
  planRecording,
  pressRecord,
  withRow,
} from '@fieldbook/core/review';
import { type Dialed, joinFor, whoIsDialed } from '@fieldbook/core/dialed';
import type { CallAttempt, Lead } from '@fieldbook/core/schema';
import { pickScript } from '@fieldbook/core/scripts';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { hearingHints } from '@fieldbook/core/hearing';
import { lineStore } from '../calls/lineStore';
import { type AppData, myName } from '../data';
import type { LiveData } from '../live';
import { type ReviewApi, ReviewError } from './api';

/** The question before a recording starts in Florida: everyone has to agree. */
export interface RecordPrompt {
  who: Dialed;
  warning: { title: string; body: string };
}

export interface ReviewDesk {
  api: ReviewApi | null;
  link: Link;
  state: BridgeState | null;
  /** The calls on this PC, newest first. Null until the first answer. */
  calls: CallSummary[] | null;
  light: Light;
  /** Every call he starts in Fieldbook is recorded by itself. */
  auto: boolean;
  prompt: RecordPrompt | null;
  /** The last thing that went wrong, in words. */
  problem: string | null;
  refresh(): Promise<void>;
  retry(): Promise<void>;
  chooseFolder(): Promise<void>;
  /** His Record button: starts it for whoever he is calling, after asking when it has to. */
  record(): Promise<void>;
  stop(): Promise<void>;
  answerPrompt(record: boolean): Promise<void>;
  /** Fetches a call's words into the synced list (after he fixed a line, say). */
  mirror(id: string): Promise<void>;
  /** Names to listen for on a call with this person. */
  hints(leadId: string): string[];
  /** Deletes a call here and in the synced list. Bring back undoes both. */
  remove(id: string): Promise<void>;
  bringBack(id: string): Promise<void>;
  clearProblem(): void;
}

const NONE: ReviewDesk = {
  api: null,
  link: { kind: 'not-windows' },
  state: null,
  calls: null,
  light: { recording: false },
  auto: false,
  prompt: null,
  problem: null,
  refresh: async () => {},
  retry: async () => {},
  chooseFolder: async () => {},
  record: async () => {},
  stop: async () => {},
  answerPrompt: async () => {},
  mirror: async () => {},
  hints: () => [],
  remove: async () => {},
  bringBack: async () => {},
  clearProblem: () => {},
};

export const ReviewContext = createContext<ReviewDesk>(NONE);
export const useReview = () => useContext(ReviewContext);

const hintsFor = (d: AppData, who: string | Dialed) => {
  const lead: (Omit<Dialed, 'lead_type' | 'phone' | 'scriptId'> & Pick<Lead, 'address'>) | undefined = typeof who === 'string' ? d.leads.find((l) => l.id === who) : who;
  return lead ? hearingHints({ ...lead, id: lead.id ?? '' }, d.leads, d.facts, myName(d)) : [];
};
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const say = (e: unknown, fallback: string) => (e instanceof ReviewError ? e.message : fallback);
/** How often the PC says it is still recording, so the phone's light stays on. */
const HEARTBEAT_MS = 20_000;
/** A logged call that shows up later than this (from another device, or a big sync) says nothing about the call going on now. */
const JUST_LOGGED_MS = 3 * 60_000;

interface Inputs {
  api: ReviewApi | null;
  data: AppData;
  live: LiveData;
  now: Date;
  /** Settings, Call recording: record every call he starts here. */
  auto: boolean;
}

export function useReviewDesk({ api, data, live, now, auto }: Inputs): ReviewDesk {
  const [link, setLink] = useState<Link>(api ? { kind: 'checking' } : { kind: 'not-windows' });
  const [state, setState] = useState<BridgeState | null>(null);
  const [calls, setCalls] = useState<CallSummary[] | null>(null);
  const [prompt, setPrompt] = useState<RecordPrompt | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** He pressed Record, and Call Review hasn't said it is recording yet. */
  const [armed, setArmed] = useState(false);

  // What the loop below needs without restarting every time data changes.
  const dataRef = useRef(data);
  dataRef.current = data;
  const nowRef = useRef(now);
  nowRef.current = now;
  const liveRef = useRef(live);
  liveRef.current = live;
  const autoRef = useRef(auto);
  autoRef.current = auto;
  /** Practice people never reach the real recorder. */
  const pretend = api?.kind === 'shell' && live.practice;

  /** Calls he deleted: a list that was already on its way must not put them back. */
  const gone = useRef(new Set<string>());
  const mirrorOne = useCallback(
    async (c: CallSummary) => {
      if (!api || gone.current.has(c.id)) return;
      const row = dataRef.current.call_reviews.find((r) => r.callreview_call_id === c.id);
      const detail = c.transcribed && c.status === 'ready' ? await api.detail(c.id).catch(() => null) : null;
      if (gone.current.has(c.id)) return;
      const next = mirrorRow(c, detail, row, { ownerId: dataRef.current.ownerId, now: nowRef.current });
      liveRef.current.update((prev) => ({ ...prev, call_reviews: withRow(prev.call_reviews, next) }));
    },
    [api],
  );

  const load = useCallback(async (): Promise<CallSummary[] | null> => {
    if (!api) return null;
    try {
      const list = (await api.calls()).filter((c) => !gone.current.has(c.id));
      setCalls(list);
      let n = 0;
      for (const c of list) {
        const row = dataRef.current.call_reviews.find((r) => r.callreview_call_id === c.id);
        if (needsMirror(c, row) && n++ < 6) await mirrorOne(c);
      }
      return list;
    } catch {
      // The loop below notices the server has gone and says so.
      return null;
    }
  }, [api, mirrorOne]);

  // Watch the server: its state every couple of seconds (every second while recording), its list when something changed.
  useEffect(() => {
    if (!api) return;
    let stop = false;
    let last = { saved: -1, job: '', ready: false, tick: 0, beat: 0 };
    (async () => {
      while (!stop) {
        let s;
        try {
          s = await api.snapshot();
        } catch {
          s = { link: { kind: 'stopped' } as Link, state: null };
        }
        if (stop) return;
        setLink((old) => (old.kind === s.link.kind && old.kind !== 'failed' ? old : s.link));
        setState(s.state);
        const ready = s.link.kind === 'ready';
        const saved = s.state?.last_saved.at ?? 0;
        const job = s.state?.job.call ?? '';
        last.tick += 1;
        if (ready && (!last.ready || saved !== last.saved || job !== last.job || last.tick % 6 === 0)) await load();
        // The phone's light: say "still recording" now and then.
        const rec = s.state?.recording;
        if (ready && rec?.id && Date.now() - last.beat > HEARTBEAT_MS) {
          last.beat = Date.now();
          const list = await load();
          const c = list?.find((x) => x.status === 'recording' || x.id === rec.id);
          if (c) await mirrorOne(c);
        }
        last = { ...last, saved, job, ready };
        await wait(rec ? 1000 : 2500);
      }
    })();
    return () => {
      stop = true;
    };
  }, [api, load, mirrorOne]);

  // Call Review may record by itself only while he wants that here: never, unless he turned it on, or for the one call
  // he pressed Record on, until that recording ends. Nothing is said while practice people are up.
  const held = state ? (state.policy ?? null) : undefined;
  const mayRecord = auto || armed || Boolean(state?.recording);
  useEffect(() => {
    if (!armed) return;
    if (state?.recording) return setArmed(false);
    const t = setTimeout(() => setArmed(false), 15_000);
    return () => clearTimeout(t);
  }, [armed, state?.recording]);
  useEffect(() => {
    if (!api || link.kind !== 'ready' || live.practice || held === undefined) return;
    const want = mayRecord ? 'on' : 'off';
    if (want !== held) void api.setPolicy(want).catch(() => {});
  }, [api, link.kind, live.practice, held, mayRecord]);

  // A finished recording goes onto the call he logged, and onto the person once they are saved.
  const joined = useRef(new Set<string>());
  useEffect(() => {
    if (!api || !calls) return;
    for (const c of calls) {
      const j = joinFor(c, data.call_attempts, data.leads, Date.now());
      if (!j) continue;
      const { attempt, lead } = j;
      const key = `${c.id} ${attempt.id} ${lead?.id ?? ''}`;
      if (joined.current.has(key)) continue;
      joined.current.add(key);
      if (j.fresh) live.apply(linkAttempt(attempt.id, c.id, c.seconds, { now }));
      const script = data.scripts.find((s) => s.id === attempt.script_id);
      void api
        .link(c.id, {
          attempt_id: attempt.id,
          outcome: attempt.outcome,
          ...(script ? { script_id: script.id, script_name: script.name } : {}),
          ...(lead && lead.id !== c.link?.lead_id ? { lead_id: lead.id, lead_name: lead.name, hints: hintsFor(data, lead.id) } : {}),
          // The one it was on is gone (he took the booking back): only the name he typed is left.
          ...(!lead && c.link?.lead_id ? { lead_id: '', lead_name: attempt.name ?? '' } : {}),
          ...(!lead && !c.link?.lead_name && attempt.name ? { lead_name: attempt.name } : {}),
        })
        .then(load, () => joined.current.delete(key));
    }
  }, [api, calls, data, live, now, load]);

  // He logged the call being recorded (or took that back): Call Review ends it once they stop talking.
  const seen = useRef<Map<string, CallAttempt> | null>(null);
  const recording = Boolean(state?.recording);
  useEffect(() => {
    const had = seen.current;
    const all = new Map(data.call_attempts.filter((a) => !a.hidden_at).map((a) => [a.id, a]));
    seen.current = all;
    if (!api || !had || !recording) return;
    const tell = (why: 'marked' | 'unmarked', a: CallAttempt) => {
      if (Math.abs(Date.now() - new Date(a.at).getTime()) > JUST_LOGGED_MS) return;
      void api.endRecording({ why, phone: a.phone ?? data.leads.find((l) => l.id === a.lead_id)?.phone ?? '', lead_id: a.lead_id ?? undefined, outcome: a.outcome }).catch(() => {});
    };
    for (const [id, a] of had) if (!all.has(id)) tell('unmarked', a);
    for (const [id, a] of all) if (!had.has(id)) tell('marked', a);
  }, [api, data.call_attempts, data.leads, recording]);

  const startFor = useCallback(
    async (who: Dialed) => {
      if (!api) return;
      if (pretend) return setProblem('These are practice people, so nothing is recorded. Recording works with your own list.');
      const d = dataRef.current;
      const script = d.scripts.find((s) => s.id === who.scriptId) ?? pickScript({ scripts: d.scripts, steps: d.script_steps }, who.lead_type)?.script;
      setArmed(true);
      try {
        const s = await api.ensure();
        setLink(s.link);
        if (s.link.kind !== 'ready') throw new ReviewError('Call Review isn’t running on this PC, so this call isn’t being recorded. Open Review to see why.');
        await api.setPolicy('on');
        await api.startRecording({ lead_id: who.id ?? '', lead_name: who.name, phone: who.phone, script_id: script?.id, script_name: script?.name, watch_hangup: true, hints: hintsFor(d, who) });
        setProblem(null);
        setState((await api.snapshot()).state);
      } catch (e) {
        setArmed(false);
        setProblem(say(e, 'Recording could not start. The call is still on.'));
      }
    },
    [api, pretend],
  );

  const record = useCallback(async () => {
    const { line } = lineStore(dataRef.current.ownerId).get();
    const who = whoIsDialed(line.phone, line, dataRef.current) ?? { id: line.leadId, name: line.name.trim(), phone: line.phone.trim(), address: line.address.trim() || null, sponsor_text: line.sponsor.trim() || null, sponsor_lead_id: null, lead_type: 'referral' as const, scriptId: line.scriptId };
    const plan = pressRecord(who);
    if (plan.do === 'ask') setPrompt({ who, warning: plan.warning });
    else await startFor(who);
  }, [startFor]);
  const stop = useCallback(async () => {
    if (!api) return;
    try {
      await api.stopRecording();
      setState((await api.snapshot()).state);
    } catch (e) {
      setProblem(say(e, 'It didn’t stop. Press Stop again.'));
    }
  }, [api]);

  // Tapping a phone number anywhere: open Phone Link. It records only if he turned that on for every call.
  useEffect(() => {
    if (!api) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="tel:"]');
      if (!a) return;
      e.preventDefault();
      const phone = decodeURIComponent(a.getAttribute('href')!.slice(4));
      const who = whoIsDialed(phone, lineStore(dataRef.current.ownerId).get().line, dataRef.current);
      // Dialing someone else ends the last call's recording, whether or not this one is recorded.
      const ended = api.endRecording({ why: 'next', phone, lead_id: who?.id ?? undefined }).catch(() => {});
      void (async () => {
        const ok = await api.dial(phone).catch(() => false);
        await ended;
        if (!ok) return setProblem('Windows could not open Phone Link. Set Phone Link as the app for phone calls, then try again.');
        if (!who || pretend) return;
        const plan = planRecording(autoRef.current, who);
        if (plan.do === 'ask') setPrompt({ who, warning: plan.warning });
        else if (plan.do === 'start') await startFor(who);
      })();
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [api, startFor, pretend]);

  const retry = useCallback(async () => {
    if (!api) return;
    setLink({ kind: 'starting' });
    const s = await api.ensure().catch(() => ({ link: { kind: 'stopped' } as Link, state: null }));
    setLink(s.link);
    setState(s.state);
    if (s.link.kind === 'ready') await load();
  }, [api, load]);

  return useMemo<ReviewDesk>(
    () => ({
      api,
      link,
      state,
      calls,
      light: lightFromState(state),
      auto,
      prompt,
      problem,
      refresh: async () => void (await load()),
      retry,
      chooseFolder: async () => {
        const r = await api?.chooseFolder();
        if (r && !r.ok && r.why) setProblem(r.why);
        else await retry();
      },
      record,
      stop,
      answerPrompt: async (record) => {
        const p = prompt;
        setPrompt(null);
        if (record && p) await startFor(p.who);
      },
      mirror: async (id) => {
        const c = (await api?.calls())?.find((x) => x.id === id);
        if (c) await mirrorOne(c);
      },
      hints: (leadId) => hintsFor(dataRef.current, leadId),
      remove: async (id) => {
        if (!api) return;
        await api.remove(id);
        gone.current.add(id);
        setCalls((old) => old?.filter((c) => c.id !== id) ?? null);
        liveRef.current.update((prev) => ({ ...prev, call_reviews: prev.call_reviews.filter((r) => r.callreview_call_id !== id) }));
      },
      bringBack: async (id) => {
        if (!api) return;
        await api.bringBack(id);
        gone.current.delete(id);
        await load(); // puts it back in the synced list too
      },
      clearProblem: () => setProblem(null),
    }),
    [api, link, state, calls, auto, prompt, problem, load, retry, record, stop, startFor, mirrorOne],
  );
}

