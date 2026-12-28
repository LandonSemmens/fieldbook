/**
 * The line for pushback, while he is on a call. The PC's Call Review writes down what they say as they say it; this asks
 * for it a few times a second, sorts it (core/rebuttals.ts) and puts up one card. A tap on a kind does the same with no
 * listening, which is how the phone works. Nothing they said is saved: it is here, on the screen, and gone.
 */
import { type CallHeard, GOODBYE, hear, linesFor, NOTHING_HEARD, PRIVATE_KINDS, type RebuttalKind } from '@fieldbook/core/rebuttals';
import { fillLine } from '@fieldbook/core/scripts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReview } from '../review/desk';
import { useSettings } from '../settings';
import type { Desk } from './useLine';

/** How often it asks what was heard. */
const ASK_MS = 300;
/** A card goes away by itself: by then he has said it or moved on. */
const SHOWN_MS = 45_000;

interface Card {
  n: number;
  kind: RebuttalKind;
  /** What they said, when it was heard. */
  said: string | null;
  /** Which of the lines. */
  at: number;
  goodbye: boolean;
}

export interface Rebuttal {
  /** The card, with its line filled in. */
  card: { kind: RebuttalKind; said: string | null; line: string; more: boolean } | null;
  /** From Gemini, when he has turned it on: the line, that it is being written, or why there isn't one worth saying. */
  ai: { line: string } | 'writing' | 'limit' | 'key' | null;
  /** loading, listening, or why it can't. Null when nothing is being recorded or he has it off. */
  ear: 'loading' | 'listening' | 'paused' | 'off' | null;
  /** They asked not to be called. */
  stopped: boolean;
  tap(kind: RebuttalKind): void;
  another(): void;
  close(): void;
}

export function useRebuttal(desk: Desk): Rebuttal {
  const { settings } = useSettings();
  const { listen, lines, heard } = settings.rebuttals;
  const { api, state } = useReview();
  const [card, setCard] = useState<Card | null>(null);
  const [ai, setAi] = useState<{ n: number; is: Exclude<Rebuttal['ai'], null> } | null>(null);
  const [ear, setEar] = useState<Rebuttal['ear']>(null);
  const [stopped, setStopped] = useState(false);
  const n = useRef(0);
  const hasSponsor = Boolean(desk.who.sponsor?.trim());

  // What the loop reads, always this moment's.
  const at = useRef({ heard, desk, hints: useReview().hints });
  at.current = { heard, desk, hints: at.current.hints };

  const show = useCallback(
    (c: Omit<Card, 'n'>) => {
      const id = ++n.current;
      setCard({ ...c, n: id });
      setAi(null);
      const { desk, hints } = at.current;
      if (!c.said || c.goodbye || PRIVATE_KINDS.has(c.kind) || !api?.ai) return;
      const names = [desk.who.name, desk.who.sponsor, desk.who.me, ...(desk.line.leadId ? hints(desk.line.leadId) : [])].filter((x): x is string => Boolean(x));
      const put = (is: Exclude<Rebuttal['ai'], null> | null) => n.current === id && setAi(is && { n: id, is });
      void api.ai.status().then((s) => {
        if (!s.hasKey || !s.on) return;
        put('writing');
        return api.ai!.line({ kind: c.kind, said: c.said!, names }).then((r) => put(r.line ? { line: r.line } : r.why === 'limit' || r.why === 'key' ? r.why : null));
      }).catch(() => put(null));
    },
    [api],
  );

  const recording = Boolean(state?.recording?.active);
  useEffect(() => {
    if (!api || !recording || !listen) return setEar(null);
    let stop = false;
    let after = 0;
    let call = '';
    let so: CallHeard = NOTHING_HEARD;
    void (async () => {
      while (!stop) {
        const r = await api.live(after).catch(() => null);
        if (stop) return;
        if (r && r.call !== call) {
          call = r.call;
          so = NOTHING_HEARD;
          setStopped(false);
        }
        if (r) after = r.rev;
        setEar(!r || r.state === 'off' ? 'off' : r.state === 'idle' ? null : r.paused ? 'paused' : r.state);
        for (const l of r?.lines ?? []) {
          const was = so;
          so = hear(so, l, at.current.heard);
          if (so.now && so.now !== was.now) {
            const p = so.now;
            show({ kind: p.kind, said: p.said, at: p.again, goodbye: p.goodbye });
            if (so.stopped) setStopped(true);
          }
        }
        // An older Call Review has no such door, and a listener that failed stays off: look now and then, not all the time.
        await new Promise((ok) => setTimeout(ok, !r || r.state === 'off' ? 5000 : ASK_MS));
      }
    })();
    return () => {
      stop = true;
    };
  }, [api, recording, listen, show]);

  // The card goes by itself, and with the person it was for.
  const cardN = card?.n;
  useEffect(() => {
    if (cardN === undefined) return;
    const t = setTimeout(() => setCard((c) => (c?.n === cardN ? null : c)), SHOWN_MS);
    return () => clearTimeout(t);
  }, [cardN]);
  const gone = desk.empty && !recording;
  useEffect(() => {
    if (gone) setCard(null), setStopped(false);
  }, [gone]);

  const all = useMemo(() => (card ? (card.goodbye ? [GOODBYE] : linesFor(card.kind, { lines }, hasSponsor)) : []), [card, lines, hasSponsor]);
  const tap = useCallback((kind: RebuttalKind) => show({ kind, said: null, at: 0, goodbye: false }), [show]);
  const another = useCallback(() => setCard((c) => c && { ...c, at: c.at + 1 }), []);
  const close = useCallback(() => setCard(null), []);
  const fill = (line: string) => fillLine(line, desk.who);
  const mine = card && ai?.n === card.n ? ai.is : null;
  return {
    card: card && { kind: card.kind, said: card.said, line: fill(all[card.at % all.length]!), more: all.length > 1 },
    ai: mine && typeof mine === 'object' ? { line: fill(mine.line) } : mine,
    ear,
    stopped,
    tap,
    another,
    close,
  };
}
