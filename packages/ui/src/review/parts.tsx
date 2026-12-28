/** The pieces of the Review screens, shared by the Windows page and the phone page. */
import {
  type CallAnalysis,
  CALL_FILTERS,
  type CallDetail,
  type CallFilter,
  type CallNumbers,
  type CallSummary,
  callName,
  clockText,
  coachParts,
  filterCalls,
  type Highlight,
  type Link,
  isJunk,
  listSummary,
  numberCards,
  outcomeOf,
  type Problem,
  problemOf,
  type RouteCard,
  scriptCheck,
  statusText,
  pieces,
  type SyncLine,
  type TranscriptLine,
  type Waveform,
  whenText,
} from '@fieldbook/core/review';
import type { AnsweredPushback, BookingGrade } from '@fieldbook/core/grade';
import { memo, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../components/Button';
import './review.css';

// ------------------------------------------------------------------ the list

export const CallList = memo(function CallList({
  calls,
  selected,
  onSelect,
  now,
  heading = 'Recorded calls',
  top,
  footer,
}: {
  calls: readonly CallSummary[];
  selected: string | null;
  onSelect: (id: string) => void;
  now: Date;
  heading?: string;
  top?: ReactNode;
  footer?: ReactNode;
}) {
  const [junkToo, setJunkToo] = useState(false);
  const [filter, setFilter] = useState<CallFilter>('all');
  const [query, setQuery] = useState('');
  const [more, setMore] = useState(60);
  const match = useMemo(() => filterCalls(calls, filter, query), [calls, filter, query]);
  const real = useMemo(() => match.filter((c) => !isJunk(c) || c.id === selected), [match, selected]);
  // A search looks through everything.
  const shown = junkToo || query.trim() ? match : real;
  const hidden = match.length - real.length;
  return (
    <section className="fb-rv__list" aria-label="Calls">
      <div>
        <h2 className="fb-title" style={{ margin: 0 }}>
          {heading}
        </h2>
        <div className="fb-muted">{listSummary(calls, now)}</div>
      </div>
      {top}
      <input className="fb-field" type="search" placeholder="Search a name or a word" aria-label="Search calls" value={query} onChange={(e) => (setQuery(e.target.value), setMore(60))} />
      <div className="fb-rv__filters" role="group" aria-label="Show">
        {CALL_FILTERS.map((f) => (
          <button key={f.id} type="button" className={filter === f.id ? 'fb-rv__filter fb-rv__filter--on' : 'fb-rv__filter'} aria-pressed={filter === f.id} onClick={() => (setFilter(f.id), setMore(60))}>
            {f.label}
          </button>
        ))}
      </div>
      <div className="fb-rv__rows">
        {shown.length === 0 ? <p className="fb-muted fb-small">{query || filter !== 'all' ? 'No calls match.' : hidden ? 'No conversations yet.' : 'No calls yet.'}</p> : null}
        {shown.slice(0, more).map((c) => {
          const o = outcomeOf(c);
          const status = statusText(c);
          const working = c.status !== 'ready' && c.status !== 'needs_transcript';
          return (
            <button key={c.id} type="button" className={c.id === selected ? 'fb-rv__row fb-rv__row--on' : 'fb-rv__row'} aria-current={c.id === selected} onClick={() => onSelect(c.id)}>
              <span className="fb-rv__name">{callName(c)}</span>
              <span className="fb-mono fb-rv__len">{c.status === 'recording' ? 'Now' : clockText(c.seconds)}</span>
              <span className="fb-rv__sub">
                <span className="fb-muted fb-small">{whenText(c.started, now)}</span>
                <span className={!working && o.tone === 'good' ? 'fb-rv__outcome fb-rv__outcome--good' : 'fb-rv__outcome'}>{working ? status : o.text || 'No outcome yet'}</span>
              </span>
              {!working && status ? <span className="fb-rv__outcome fb-rv__warn">{status}</span> : null}
            </button>
          );
        })}
        {shown.length > more ? (
          <Button onClick={() => setMore(more + 60)}>Show {Math.min(60, shown.length - more)} more</Button>
        ) : null}
        {hidden && !query.trim() ? (
          <button type="button" className="fb-rv__more fb-rv__junk" aria-expanded={junkToo} onClick={() => setJunkToo(!junkToo)}>
            {junkToo ? 'Hide voicemails and no answers' : hidden === 1 ? 'Show 1 voicemail or no answer' : `Show ${hidden} voicemails and no answers`}
          </button>
        ) : null}
      </div>
      {footer}
    </section>
  );
});

// ------------------------------------------------------------------ the waveform

/** Two lanes, You above and Them below, drawn as one picture. Click or use the arrow keys to move. */
export const WaveLanes = memo(function WaveLanes({ wave, t, seconds, marks, onSeek }: { wave: Waveform | null; t: number; seconds: number; marks: readonly Highlight[]; onSeek: (t: number) => void }) {
  const n = wave?.you.length ?? 0;
  const total = Math.max(1, wave?.seconds || seconds);
  const lane = (values: number[], color: string, y0: number, up: boolean) =>
    values.map((v, i) => {
      const h = Math.max(1, Math.round((Math.min(100, v) / 100) * 30));
      return <rect key={i} x={(i * 100) / n} y={up ? y0 + 30 - h : y0} width={100 / n - 0.25} height={h} fill={color} />;
    });
  return (
    <div
      className="fb-rv__wave"
      role="slider"
      tabIndex={0}
      aria-label="Position in the call"
      aria-valuemin={0}
      aria-valuemax={Math.round(total)}
      aria-valuenow={Math.round(t)}
      aria-valuetext={`${clockText(t)} of ${clockText(total)}`}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onSeek(Math.max(0, Math.min(total, ((e.clientX - box.left) / box.width) * total)));
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') (e.preventDefault(), onSeek(Math.min(total, t + 5)));
        if (e.key === 'ArrowLeft') (e.preventDefault(), onSeek(Math.max(0, t - 5)));
      }}
    >
      {n ? (
        <svg viewBox="0 0 100 62" preserveAspectRatio="none" aria-hidden="true">
          {lane(wave!.you, 'var(--fb-blue)', 0, true)}
          {lane(wave!.them, 'var(--fb-amber)', 32, false)}
        </svg>
      ) : (
        <div className="fb-rv__wave-none fb-muted">No picture of the sound yet</div>
      )}
      {marks.map((m) => (
        <span key={m.id} className={m.kind === 'good' ? 'fb-rv__mark fb-rv__mark--good' : 'fb-rv__mark'} style={{ left: `${(m.t / total) * 100}%` }} aria-hidden="true" />
      ))}
      <span className="fb-rv__head" style={{ left: `${Math.min(100, (t / total) * 100)}%` }} aria-hidden="true" />
    </div>
  );
});

// ------------------------------------------------------------------ the transcript ledger

export interface LedgerEdit {
  i: number;
  text: string;
  who?: 'You' | 'Them' | 'Call';
  remove?: boolean;
}

const WHO: Record<string, string> = { you: 'YOU', them: 'THEM', call: 'CALL' };

/** The words, one line each, time first. The line being spoken is shaded; a fixed line says so and keeps what it was. */
export const Ledger = memo(function Ledger({
  lines,
  active,
  follow,
  onSeek,
  onEdit,
  empty,
}: {
  lines: readonly (TranscriptLine | (SyncLine & { i: number }))[];
  active?: number | null;
  follow?: boolean;
  onSeek?: (t: number) => void;
  onEdit?: (e: LedgerEdit) => Promise<void>;
  empty: ReactNode;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [who, setWho] = useState<'You' | 'Them' | 'Call'>('You');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!follow || active == null) return;
    box.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, follow]);
  if (!lines.length) return <div className="fb-rv__ledger fb-rv__ledger--empty">{empty}</div>;
  return (
    <div className="fb-rv__ledger" ref={box}>
      {lines.map((l) => {
        const full = l as TranscriptLine;
        const on = active === l.i;
        const mine = editing === l.i;
        return (
          <div key={l.i} className={on ? 'fb-rv__line fb-rv__line--on' : 'fb-rv__line'} data-active={on}>
            {onSeek ? (
              <button type="button" className="fb-mono fb-rv__t" onClick={() => onSeek(l.t)} aria-label={`Play from ${clockText(l.t)}`}>
                {clockText(l.t)}
              </button>
            ) : (
              <span className="fb-mono fb-rv__t">{clockText(l.t)}</span>
            )}
            <span className={l.who === 'you' ? 'fb-rv__who fb-rv__who--you' : l.who === 'them' ? 'fb-rv__who fb-rv__who--them' : 'fb-rv__who'}>{WHO[l.who] ?? 'CALL'}</span>
            {mine ? (
              <span className="fb-rv__edit">
                <textarea className="fb-field" rows={3} value={text} onChange={(e) => setText(e.target.value)} aria-label="The words on this line" autoFocus />
                <span className="fb-row">
                  <select className="fb-field" style={{ flex: '0 0 auto', width: 'auto' }} value={who} onChange={(e) => setWho(e.target.value as 'You' | 'Them' | 'Call')} aria-label="Who said it">
                    <option>You</option>
                    <option>Them</option>
                    <option>Call</option>
                  </select>
                  <Button variant="primary" disabled={busy || !text.trim()} onClick={async () => (setBusy(true), await onEdit!({ i: l.i, text: text.trim(), who }).finally(() => setBusy(false)), setEditing(null))}>
                    Save
                  </Button>
                  <Button onClick={() => setEditing(null)}>Cancel</Button>
                  <Button variant="late" disabled={busy} onClick={async () => (setBusy(true), await onEdit!({ i: l.i, text: '', remove: true }).finally(() => setBusy(false)), setEditing(null))}>
                    Remove line
                  </Button>
                </span>
              </span>
            ) : (
              <span className="fb-rv__words">
                {pieces(l).map((p, n) =>
                  p.unsure ? (
                    <mark key={n} className="fb-rv__unsure" title="It wasn’t sure it heard this right">
                      {p.text}
                    </mark>
                  ) : (
                    p.text
                  ),
                )}
                {full.edited ? (
                  <span className="fb-rv__fixed">
                    <span className="fb-rv__tag">Fixed by you</span>
                    {full.was ? <span className="fb-muted fb-small"> It said: “{full.was}”</span> : null}
                  </span>
                ) : null}
                {onEdit ? (
                  <button type="button" className="fb-rv__fix" onClick={() => (setEditing(l.i), setText(l.text), setWho(l.who === 'them' ? 'Them' : l.who === 'call' ? 'Call' : 'You'))}>
                    Fix
                  </button>
                ) : null}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
});

// ------------------------------------------------------------------ coach notes and objections

export function CoachNotes({ text }: { text: string }) {
  const parts = coachParts(text);
  return (
    <div className="fb-rv__coach">
      {parts.map((p, i) => (
        <p key={i}>
          {p.title ? <b>{p.title}. </b> : null}
          {p.body}
        </p>
      ))}
    </div>
  );
}

export function Objections({ items, onSeek }: { /** Null: one mixed sound, so who said what isn't known. */ items: readonly AnsweredPushback[] | null; onSeek?: (t: number) => void }) {
  if (!items) return <p className="fb-muted fb-rv__none">This call was recorded as one mixed sound, so what they said can’t be told apart from what you said.</p>;
  if (!items.length) return <p className="fb-muted fb-rv__none">No objections came up on this call.</p>;
  return (
    <div className="fb-rv__objs">
      {items.map((o, i) => (
        <div key={i} className="fb-rv__obj">
          <div className="fb-label">{o.label}</div>
          <div>
            <At t={o.t} onSeek={onSeek} /> <b>They said</b> “{o.said}”
          </div>
          {o.reply ? (
            <div>
              <At t={o.reply.t} onSeek={onSeek} /> <b>You said</b> “{o.reply.text}”
            </div>
          ) : (
            <div className="fb-muted">You didn’t answer this one.</div>
          )}
          {o.line ? <div className="fb-muted fb-small">Your line for this: “{o.line}”</div> : null}
        </div>
      ))}
    </div>
  );
}

const At = ({ t, onSeek }: { t: number; onSeek?: (t: number) => void }) =>
  onSeek ? (
    <button type="button" className="fb-mono fb-rv__at" onClick={() => onSeek(t)}>
      {clockText(t)}
    </button>
  ) : (
    <span className="fb-mono fb-muted">{clockText(t)}</span>
  );

// ------------------------------------------------------------------ the numbers column

export function TalkShare({ pct }: { pct: number | null | undefined }) {
  if (pct == null) return null;
  return (
    <section className="fb-rv__side-block" aria-label="Talk share">
      <div className="fb-label">Talk share</div>
      <div className="fb-rv__share" role="img" aria-label={`You ${pct} percent, them ${100 - pct} percent`}>
        <span style={{ width: `${pct}%`, background: 'var(--fb-blue)' }} />
        <span style={{ width: `${100 - pct}%`, background: 'var(--fb-amber)' }} />
      </div>
      <div className="fb-rv__share-words fb-muted">
        <span>You {pct}%</span>
        <span>Them {100 - pct}%</span>
      </div>
    </section>
  );
}

export function NumberGrid({ numbers }: { numbers: CallNumbers | null }) {
  const cards = numberCards(numbers);
  const [all, setAll] = useState(false);
  if (!cards.length) return numbers?.mixed ? <p className="fb-muted fb-small">This call was recorded as one mixed sound, so there are no You and Them numbers.</p> : null;
  return (
    <section className="fb-rv__side-block" aria-label="Numbers">
      <div className="fb-rv__nums">
        {(all ? cards : cards.slice(0, 4)).map((c) => (
          <div className="fb-rv__num" key={c.label}>
            <div className="fb-mono fb-rv__num-v">{c.value}</div>
            <div className="fb-muted fb-small">{c.label}</div>
          </div>
        ))}
      </div>
      {cards.length > 4 ? (
        <button type="button" className="fb-rv__more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Fewer numbers' : `${cards.length - 4} more numbers`}
        </button>
      ) : null}
    </section>
  );
}

type Check = { label: string; said: 'yes' | 'partly' | 'no'; at: number | null; note?: string };
const CheckList = ({ rows, onSeek }: { rows: readonly Check[]; onSeek?: (t: number) => void }) => (
  <ul className="fb-rv__checks">
    {rows.map((r, i) => (
      <li key={i} className="fb-rv__check">
        <span className={`fb-rv__mark-dot fb-rv__mark-dot--${r.said}`} aria-hidden="true">
          {r.said === 'yes' ? '✓' : r.said === 'partly' ? '~' : '–'}
        </span>
        <span>{r.label}</span>
        <span className="fb-muted fb-small fb-rv__check-word">{r.note ?? (r.said === 'yes' ? 'Said' : r.said === 'partly' ? 'Partly' : 'Not heard')}</span>
        {r.at != null && onSeek ? (
          <button type="button" className="fb-mono fb-rv__at" onClick={() => onSeek(r.at!)}>
            {clockText(r.at)}
          </button>
        ) : null}
      </li>
    ))}
  </ul>
);

/** The steps of a booking call: what was heard, and what wasn't. His own script, line by line, is one tap under it. */
export function BookingSteps({ grade, children, onSeek }: { grade: BookingGrade; children?: ReactNode; onSeek?: (t: number) => void }) {
  const [more, setMore] = useState(false);
  return (
    <section className="fb-rv__side-block" aria-label="Booking steps">
      <div className="fb-label">
        Booking steps · {grade.said} of {grade.rows.length}
      </div>
      <CheckList rows={grade.rows} onSeek={onSeek} />
      {children ? (
        <button type="button" className="fb-rv__more" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? 'Hide your script' : 'Check it against your script'}
        </button>
      ) : null}
      {more ? children : null}
    </section>
  );
}

/** In place of anything that judges a call, until there are words to judge. */
export const NotYet = ({ label, children }: { label: string; children: ReactNode }) => (
  <section className="fb-rv__side-block" aria-label={label}>
    <div className="fb-label">{label}</div>
    <p className="fb-muted fb-small" style={{ margin: 0 }}>{children}</p>
  </section>
);

export function ScriptCheck({ name, steps, lines, onSeek }: { name: string | null; steps: readonly { title: string; line: string }[]; lines: readonly TranscriptLine[]; onSeek?: (t: number) => void }) {
  const rows = useMemo(() => scriptCheck(steps, lines), [steps, lines]);
  if (!name || !steps.length)
    return (
      <section className="fb-rv__side-block" aria-label="Script check">
        <div className="fb-label">Script check</div>
        <p className="fb-muted fb-small">No script was picked for this call, so there is nothing to check.</p>
      </section>
    );
  return (
    <section className="fb-rv__side-block" aria-label="Script check">
      <div className="fb-label">Script check · {name}</div>
      <CheckList rows={rows} onSeek={onSeek} />
    </section>
  );
}

export function RouteBlock({ card }: { card: RouteCard }) {
  return (
    <section className={card.booked ? 'fb-rv__route fb-rv__route--booked' : 'fb-rv__route'} aria-label="Where this person is on your route">
      <div className="fb-label">{card.title}</div>
      {card.line ? <div className="fb-rv__route-line">{card.line}</div> : null}
      {card.spot ? <div className="fb-small">{card.spot}</div> : null}
    </section>
  );
}

// ------------------------------------------------------------------ when Call Review can't be used

export function ProblemPage({ link, onAction, busy, extra }: { link: Link; onAction: (a: NonNullable<Problem['action']>) => void; busy?: boolean; extra?: ReactNode }) {
  const p = problemOf(link);
  if (link.kind === 'checking')
    return (
      <section className="fb-card fb-rv__problem" role="status">
        <div className="fb-title">Looking for Call Review…</div>
        <p className="fb-muted">This takes a moment.</p>
      </section>
    );
  if (!p) return null;
  return (
    <section className="fb-card fb-rv__problem" role={link.kind === 'starting' ? 'status' : 'alert'}>
      <h2 className="fb-title" style={{ margin: 0 }}>
        {p.title}
      </h2>
      <p style={{ margin: 0, maxWidth: '62ch' }}>{p.body}</p>
      {p.action && p.action !== 'none' ? (
        <div className="fb-row">
          <Button variant="action" disabled={busy} onClick={() => onAction(p.action!)}>
            {p.actionLabel}
          </Button>
        </div>
      ) : null}
      {extra}
    </section>
  );
}

export type { CallAnalysis, CallDetail };
