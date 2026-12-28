/**
 * What his Claude found, on the screens: the one page after Call Clinic, the same thing for one call, the sheet filled in
 * from the call, and a winning answer to keep. The PC plays the moment; the phone shows the words.
 */
import { applyChanges, revertChanges } from '@fieldbook/core/apply';
import { type ChangeSet, RuleError } from '@fieldbook/core/booking';
import { dayReview, newLines, patterns, type Pattern, sheetEdit, type SheetFill, sheetFill, waitingForCoaching, withLine } from '@fieldbook/core/call-insights';
import { type Coaching, coachingNotes, coachingOf, type Moment, SKILLS } from '@fieldbook/core/coaching';
import { formatDay, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { editPerson } from '@fieldbook/core/person-edit';
import type { RebuttalSettings } from '@fieldbook/core/rebuttals';
import { callName, clockText, summaryOfRow } from '@fieldbook/core/review';
import type { CallReview } from '@fieldbook/core/schema';
import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useId, useMemo, useRef, useState } from 'react';
import { existingOf } from '../calls/useLine';
import { Button } from '../components/Button';
import { type AppData, makeCtx } from '../data';
import { useSettings } from '../settings';
import type { SheetBridge } from '../sheet/bridge';
import { AgreedOffer } from './AgreedOffer';
import type { ReviewApi } from './api';
import { CoachNotes } from './parts';
import './coach.css';

/** What he would type into Claude himself. */
export const COACH_ASK = 'Coach my Fieldbook calls: use the fieldbook get_calls tool with needs_coaching and follow what it says, until none are left.';

const first = (row: CallReview) => callName(summaryOfRow(row)).split(' ')[0]!;

// ------------------------------------------------------------------ playing one moment

/** Plays a few seconds of a call without leaving the page. One sound at a time. */
function usePlay(api: ReviewApi | null) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [on, setOn] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  const stop = () => (audio.current?.pause(), setOn(null));
  const play = async (key: string, callId: string, from: number, to: number) => {
    stop();
    setGone(null);
    if (on === key || !api) return;
    const url = await api.audioUrl(callId).catch(() => null);
    if (!url) return setGone(key);
    const a = new Audio(url);
    audio.current = a;
    a.currentTime = Math.max(0, from - 0.5);
    a.ontimeupdate = () => a.currentTime >= to && audio.current === a && stop();
    a.onended = stop;
    setOn(key);
    await a.play().catch(() => (setOn(null), setGone(key)));
  };
  return { on, gone, play };
}

function MomentCard({ title, tone, id, who, m, player, onOpen }: { title: string; tone: 'good' | 'bad'; id: string; who?: string; m: Moment; player: ReturnType<typeof usePlay> | null; onOpen?: (callId: string) => void }) {
  return (
    <section className={`fb-co__moment fb-co__moment--${tone}`} aria-label={title}>
      <div className="fb-label">{title}</div>
      <blockquote className="fb-co__quote">“{m.quote}”</blockquote>
      <p className="fb-co__p">{m.why}</p>
      {m.say ? (
        <p className="fb-co__p">
          <b>Try:</b> “{m.say}”
        </p>
      ) : null}
      <div className="fb-co__acts">
        {player ? (
          <Button variant="primary" onClick={() => void player.play(title, id, m.t, m.end)}>
            {player.on === title ? 'Stop' : `Play ${clockText(m.t)}`}
          </Button>
        ) : null}
        {onOpen ? (
          <button type="button" className="fb-rv__more" onClick={() => onOpen(id)}>
            Open {who}’s call
          </button>
        ) : null}
        {player?.gone === title ? <span className="fb-muted fb-small" role="status">The sound isn’t on this PC any more.</span> : null}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ the one page

export function DayPage({ data, now, update, api, bridge, onOpen }: { data: AppData; now: Date; update: Dispatch<SetStateAction<AppData>>; /** Null on the phone: no sound there. */ api: ReviewApi | null; bridge?: SheetBridge; onOpen: (callId: string) => void }) {
  const { settings, save } = useSettings();
  const player = usePlay(api);
  const d = useMemo(() => dayReview(data.call_reviews), [data.call_reviews]);
  const waiting = useMemo(() => waitingForCoaching(data.call_reviews, now), [data.call_reviews, now]);
  const found = useMemo(() => patterns(data.call_reviews, settings.rebuttals, now), [data.call_reviews, settings.rebuttals, now]);
  const today = toISODate(now);
  return (
    <div className="fb-co">
      <header>
        <h2 className="fb-rv__h1">{!d ? 'Your calls' : d.day === today ? 'Today’s calls' : `Calls from ${formatDay(d.day)}`}</h2>
        {d ? (
          <div className="fb-muted">
            {d.calls} {d.calls === 1 ? 'call' : 'calls'} coached · {d.booked} booked
          </div>
        ) : null}
      </header>
      {waiting.length ? <Waiting n={waiting.length} bridge={bridge} /> : null}
      {d?.fix ? (
        <section className="fb-co__fix" aria-label="Fix this next">
          <div className="fb-label">Fix this next{d.fix.times > 1 ? ` · came up on ${d.fix.times} calls` : ''}</div>
          <h3 className="fb-co__fixname">{d.fix.label}</h3>
          <p className="fb-co__p">{d.fix.what}</p>
          {d.fix.say ? (
            <p className="fb-co__p">
              <b>Say:</b> “{d.fix.say}”
            </p>
          ) : null}
        </section>
      ) : null}
      {d?.best || d?.worst ? (
        <div className="fb-co__two">
          {d.best ? <MomentCard title="Best moment" tone="good" id={d.best.row.callreview_call_id} who={first(d.best.row)} m={d.best.moment} player={api ? player : null} onOpen={onOpen} /> : null}
          {d.worst ? <MomentCard title="Hardest moment" tone="bad" id={d.worst.row.callreview_call_id} who={first(d.worst.row)} m={d.worst.moment} player={api ? player : null} onOpen={onOpen} /> : null}
        </div>
      ) : null}
      <AgreedOffer data={data} now={now} update={update} />
      <SheetOffer data={data} now={now} update={update} />
      <NewLines data={data} settings={settings.rebuttals} save={(v) => save('rebuttals', v)} />
      <Patterns found={found} onOpen={onOpen} />
      {!d && !waiting.length && !found.length ? <p className="fb-muted">After you make some calls, the one thing to fix and your best and hardest moments show here.</p> : null}
    </div>
  );
}

function Waiting({ n, bridge }: { n: number; bridge?: SheetBridge }) {
  const [said, setSaid] = useState<string | null>(null);
  const go = async () => {
    try {
      if (bridge!.openClaudeCode) {
        await bridge!.openClaudeCode(COACH_ASK);
        setSaid('Claude is open with it typed in. Press Enter there.');
      } else {
        await bridge!.copyText(COACH_ASK);
        setSaid('Copied. Paste it into Claude’s Code tab on your PC.');
      }
    } catch {
      setSaid('Claude could not be opened.');
    }
  };
  return (
    <div className="fb-co__wait" role="status">
      <span>
        <b>{n === 1 ? '1 call is' : `${n} calls are`} waiting for coaching.</b> <span className="fb-muted">{said ?? 'Claude does them at night while your PC is on.'}</span>
      </span>
      {bridge ? <Button onClick={() => void go()}>Do it now</Button> : null}
    </div>
  );
}

function Patterns({ found, onOpen }: { found: readonly Pattern[]; onOpen: (callId: string) => void }) {
  if (!found.length) return null;
  return (
    <section className="fb-co__patterns" aria-label="What costs you visits">
      <h3 className="fb-title" style={{ margin: 0 }}>What costs you visits</h3>
      <div className="fb-muted fb-small">Your last 60 days, worst first. Tap one to see what worked.</div>
      <div className="fb-co__rows">
        {found.slice(0, 6).map((p) => (
          <details key={p.kind} className="fb-co__pattern">
            <summary>
              <b>{p.label}</b>
              <span className="fb-co__bar" role="img" aria-label={`${p.lost} lost, ${p.won} still booked`}>
                {Array.from({ length: Math.min(p.calls, 12) }, (_, i) => (
                  <i key={i} data-won={i >= Math.min(p.calls, 12) - Math.round((p.won / p.calls) * Math.min(p.calls, 12)) || undefined} />
                ))}
              </span>
              <span className="fb-small">
                {p.lost} lost, {p.won} booked
              </span>
            </summary>
            {p.worked.length ? (
              p.worked.map((w) => (
                <p key={`${w.row.id} ${w.t}`} className="fb-co__p">
                  <b>Still got the visit:</b> “{w.text}”{' '}
                  <button type="button" className="fb-rv__more" onClick={() => onOpen(w.row.callreview_call_id)}>
                    {first(w.row)}’s call
                  </button>
                </p>
              ))
            ) : (
              <p className="fb-muted fb-co__p">Nothing you’ve said to this has got the visit yet.</p>
            )}
          </details>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ a winning answer to keep

const NO_LINE = 'fieldbook.newlines.no';
const kept = (key: string): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};
const skip = (key: string, id: string) => {
  const next = [...kept(key), id].slice(-100);
  localStorage.setItem(key, JSON.stringify(next));
  return next;
};

/** Undo: the last one is asked again. */
const unskip = (key: string) => {
  const next = kept(key).slice(0, -1);
  localStorage.setItem(key, JSON.stringify(next));
  return next;
};

function NewLines({ data, settings, save }: { data: AppData; settings: RebuttalSettings; save: (v: RebuttalSettings) => void }) {
  const [no, setNo] = useState(() => kept(NO_LINE));
  const [done, setDone] = useState<{ label: string; before: RebuttalSettings } | null>(null);
  const [n] = useMemo(() => newLines(data.call_reviews, settings, no), [data.call_reviews, settings, no]);
  return (
    <>
      {done ? (
        <div className="fb-notice" role="status">
          <span className="fb-notice__text">Added. It comes up first when you hear “{done.label}”.</span>
          <button type="button" className="fb-l__link" onClick={() => (save({ ...settings, lines: done.before.lines }), setDone(null))}>
            Undo
          </button>
        </div>
      ) : null}
      {n ? (
        <section className="fb-card fb-co__line" aria-label="Keep this answer">
          <b>This answer got you {first(n.row)}’s visit. Keep it?</b>
          <p className="fb-co__p">
            <span className="fb-muted">{n.label}:</span> “{n.line}”
          </p>
          <div className="fb-row">
            <Button variant="action" onClick={() => (setDone({ label: n.label, before: settings }), save(withLine(settings, n.kind, n.line)))}>
              Add to my lines
            </Button>
            <Button onClick={() => setNo(skip(NO_LINE, n.key))}>No</Button>
          </div>
        </section>
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------ one call

export function CallCoaching({ callId, c, notes = '', api }: { callId: string; c: Coaching; /** What is in his notes. Shown when he changed them. */ notes?: string; api: ReviewApi | null }) {
  const player = usePlay(api);
  if (c.junk) return <p className="fb-muted fb-rv__none">Nobody to coach on this call.</p>;
  const his = notes.trim() && notes.trim() !== coachingNotes(c).trim() ? notes : null;
  return (
    <div className="fb-co fb-co--call">
      <p className="fb-co__recap">{c.recap}</p>
      {c.fix ? (
        <section className="fb-co__fix" aria-label="Work on next">
          <div className="fb-label">Work on next · {SKILLS[c.fix.skill]}</div>
          <p className="fb-co__p">{c.fix.what}</p>
          {c.fix.say ? (
            <p className="fb-co__p">
              <b>Say:</b> “{c.fix.say}”
            </p>
          ) : null}
        </section>
      ) : null}
      {c.best || c.worst ? (
        <div className="fb-co__two">
          {c.best ? <MomentCard title="Best moment" tone="good" id={callId} m={c.best} player={api ? player : null} /> : null}
          {c.worst ? <MomentCard title="Hardest moment" tone="bad" id={callId} m={c.worst} player={api ? player : null} /> : null}
        </div>
      ) : null}
      {c.promises?.length ? (
        <p className="fb-co__p">
          <b>Promises:</b> {c.promises.join('; ')}
        </p>
      ) : null}
      {c.watchOut ? (
        <p className="fb-co__p">
          <b>Watch out:</b> {c.watchOut}
        </p>
      ) : null}
      {his ? (
        <details className="fb-co__his">
          <summary>Your own notes</summary>
          <CoachNotes text={his} />
        </details>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ the sheet, filled in from the call

const NO_SHEET = 'fieldbook.sheetfill.no';

const RECENT_MS = 7 * 86_400_000;

/** Address, car, dogs and spouse from the call, ready to check and save in one tap. One call's, or the newest that has something. */
export function SheetOffer({ data, now, update, row: one }: { data: AppData; now: Date; update: Dispatch<SetStateAction<AppData>>; row?: CallReview | undefined }) {
  const [no, setNo] = useState(() => kept(NO_SHEET));
  const [saved, setSaved] = useState<{ name: string; changes: ChangeSet; before: AppData } | null>(null);
  const found = useMemo(() => {
    const rows = one ? [one] : data.call_reviews.filter((r) => now.getTime() - parseTimestamp(r.started_at).getTime() < RECENT_MS).sort((a, b) => b.started_at.localeCompare(a.started_at));
    for (const row of rows) {
      const lead = row.lead_id && !no.includes(row.id) ? data.leads.find((l) => l.id === row.lead_id && !l.archived_at) : undefined;
      const fill = lead && sheetFill(lead, coachingOf(row)?.sheet);
      if (fill) return { row, lead, fill };
    }
    return null;
  }, [one, data.call_reviews, data.leads, now, no]);
  return (
    <>
      {saved ? (
      <div className="fb-notice" role="status">
        <span className="fb-notice__text">Saved on {saved.name}’s page.</span>
        <button type="button" className="fb-l__link" onClick={() => (update((d) => revertChanges(d, saved.changes, saved.before)), setNo(unskip(NO_SHEET)), setSaved(null))}>
          Undo
        </button>
      </div>
      ) : null}
      {found ? (
        <Fill
          key={found.row.id}
          fill={found.fill}
          had={found.lead.address}
          name={found.lead.name.split(' ')[0]!}
          onNo={() => (setNo(skip(NO_SHEET, found.row.id)), setSaved(null))}
          onSave={(f) => {
            const changes = editPerson(found.lead, sheetEdit(found.lead, f), existingOf(data), makeCtx(data, now));
            update((d) => applyChanges(d, changes));
            // He looked at it and left something out: don't ask about the same call again.
            setNo(skip(NO_SHEET, found.row.id));
            setSaved({ name: found.lead.name.split(' ')[0]!, changes, before: data });
          }}
        />
      ) : null}
    </>
  );
}

function Fill({ fill, had, name, onSave, onNo }: { fill: SheetFill; had: string | null; name: string; onSave: (f: SheetFill) => void; onNo: () => void }) {
  const id = useId();
  const [f, setF] = useState(fill);
  const [problem, setProblem] = useState<string | null>(null);
  const box = (k: keyof SheetFill, label: string, hint?: ReactNode) =>
    fill[k] === null ? null : (
      <label className="fb-co__box" htmlFor={`${id}-${k}`}>
        <span className="fb-field-label">{label}</span>
        <input id={`${id}-${k}`} className="fb-field" value={f[k] ?? ''} autoComplete="off" onChange={(e) => (setF({ ...f, [k]: e.target.value }), setProblem(null))} />
        {hint}
      </label>
    );
  return (
    <section className="fb-card fb-co__sheet" aria-label={`From the call with ${name}`}>
      <b>{name} said this on the call. Put it on their page?</b>
      <div className="fb-co__boxes">
        {box('address', 'Address', had ? <span className="fb-muted fb-small">Now: {had}</span> : null)}
        {box('lookFor', 'Look for')}
        {box('note', 'Note')}
      </div>
      <div className="fb-row">
        <Button
          variant="action"
          onClick={() => {
            try {
              onSave(f);
            } catch (e) {
              setProblem(e instanceof RuleError ? e.message : 'That didn’t save. Try again.');
            }
          }}
        >
          Save
        </Button>
        <Button onClick={onNo}>Not this</Button>
      </div>
      {problem ? <p role="alert" className="fb-co__p fb-co__bad">{problem}</p> : null}
    </section>
  );
}
