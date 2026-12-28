/**
 * "It sounds like you agreed": after a recorded call is written out, the callback or visit that was settled on it, ready
 * to save in one tap. Read from the words on the device (agreed.ts). It never saves by itself, and it stays quiet when he
 * already set something for them after the call.
 */
import { type Agreed, agreedNote, agreedOn, saveAgreed } from '@fieldbook/core/agreed';
import { applyChanges, revertChanges } from '@fieldbook/core/apply';
import { coachingOf } from '@fieldbook/core/coaching';
import { type ChangeSet, RuleError } from '@fieldbook/core/booking';
import { type HHMM, type ISODate, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { clockText, linesOf } from '@fieldbook/core/review';
import type { CallReview, Lead } from '@fieldbook/core/schema';
import { type Dispatch, type SetStateAction, useId, useMemo, useState } from 'react';
import { existingOf } from '../calls/useLine';
import { Button } from '../components/Button';
import { type AppData, makeCtx } from '../data';
import './agreed.css';

const NO = 'fieldbook.agreed.no';
const saidNo = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(NO) ?? '[]');
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
};
const RECENT_MS = 48 * 3_600_000;

export interface Offer {
  row: CallReview;
  lead: Lead;
  what: Agreed;
  logged: boolean;
}

/** What to offer for this call, or null. */
export function offerFor(row: CallReview, data: AppData, now: Date): Offer | null {
  if (row.status !== 'ready' || !row.lead_id || !row.transcript) return null;
  const lead = data.leads.find((l) => l.id === row.lead_id && !l.archived_at);
  if (!lead || lead.do_not_contact) return null;
  const started = parseTimestamp(row.started_at);
  const since = (at: string | null | undefined) => Boolean(at && parseTimestamp(at) >= started);
  // He already set something for them on or after the call: his word, not a guess.
  if (data.callbacks.some((c) => c.lead_id === lead.id && c.status === 'open' && since(c.updated_at))) return null;
  if (data.appointments.some((a) => a.lead_id === lead.id && since(a.created_at))) return null;
  // His Claude heard the whole call. The word rules are for calls it hasn't been to yet.
  const coached = coachingOf(row);
  const what = coached ? (coached.agreed ? { ...coached.agreed, unsure: false } : null) : agreedOn(linesOf(row), toISODate(started));
  if (!what || what.day < toISODate(now) || (lead.do_not_call && what.kind !== 'visit')) return null;
  return { row, lead, what, logged: data.call_attempts.some((c) => c.lead_id === lead.id && since(c.at)) };
}

/** The newest call of the last two days with something to save. For the Calls page. */
export function newestOffer(data: AppData, now: Date, skip: readonly string[] = saidNo()): Offer | null {
  const recent = data.call_reviews.filter((r) => now.getTime() - parseTimestamp(r.started_at).getTime() < RECENT_MS && !skip.includes(r.id)).sort((a, b) => b.started_at.localeCompare(a.started_at));
  for (const r of recent) {
    const o = offerFor(r, data, now);
    if (o) return o;
  }
  return null;
}

interface Props {
  data: AppData;
  now: Date;
  update: Dispatch<SetStateAction<AppData>>;
  /** One call's own page. Left out: the newest call that has something. */
  row?: CallReview | undefined;
  onPlay?: (t: number) => void;
}

export function AgreedOffer({ data, now, update, row, onPlay }: Props) {
  const [no, setNo] = useState(saidNo);
  const [saved, setSaved] = useState<{ text: string; changes: ChangeSet; before: AppData } | null>(null);
  const offer = useMemo(() => (row ? (no.includes(row.id) ? null : offerFor(row, data, now)) : newestOffer(data, now, no)), [row, data, now, no]);
  if (saved)
    return (
      <div className="fb-notice fb-agreed--said" role="status">
        <span className="fb-notice__text">{saved.text}</span>
        <button type="button" className="fb-l__link" onClick={() => (update((d) => revertChanges(d, saved.changes, saved.before)), setSaved(null))}>
          Undo
        </button>
      </div>
    );
  if (!offer) return null;
  return (
    <Card
      key={offer.row.id}
      offer={offer}
      {...(onPlay ? { onPlay } : {})}
      onNo={() => {
        const next = [...no, offer.row.id].slice(-50);
        localStorage.setItem(NO, JSON.stringify(next));
        setNo(next);
      }}
      onSave={(pick) => {
        const { changes } = saveAgreed({ ...pick, note: agreedNote(offer.what) }, offer.lead, data.leads, existingOf(data), makeCtx(data, now), { logged: offer.logged, durationS: offer.row.seconds });
        update((d) => applyChanges(d, changes));
        const first = offer.lead.name.split(' ')[0];
        setSaved({ text: pick.kind === 'callback' ? `Saved: call ${first} back.` : `Saved: ${first} is on the sheet.`, changes, before: data });
      }}
    />
  );
}

function Card({ offer: { lead, what }, onSave, onNo, onPlay }: { offer: Offer; onSave: (pick: { kind: Agreed['kind']; day: ISODate; time: HHMM | null }) => void; onNo: () => void; onPlay?: (t: number) => void }) {
  const id = useId();
  const [kind, setKind] = useState(what.kind);
  const [day, setDay] = useState(what.day);
  const [time, setTime] = useState(what.time ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const save = () => {
    try {
      onSave({ kind, day, time: time || null });
    } catch (e) {
      setProblem(e instanceof RuleError ? e.message : 'That didn’t save. Try again.');
    }
  };
  return (
    <section className="fb-card fb-agreed" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className="fb-agreed__title">
        It sounds like you and {lead.name.split(' ')[0]} agreed
      </h2>
      <p className="fb-agreed__quote">
        “{what.quote}”{' '}
        {onPlay ? (
          <button type="button" className="fb-l__link" onClick={() => onPlay(what.t)}>
            Play {clockText(what.t)}
          </button>
        ) : null}
      </p>
      <div className="fb-agreed__row">
        <select className="fb-field" aria-label="What was agreed" value={kind} onChange={(e) => setKind(e.target.value as Agreed['kind'])}>
          <option value="callback">Call them back</option>
          <option value="visit">Visit</option>
          <option value="virtual">Virtual</option>
        </select>
        <input className="fb-field" type="date" aria-label="Day" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
        <input className="fb-field" type="time" aria-label="Time" value={time} onChange={(e) => setTime(e.target.value)} />
        <Button variant="action" onClick={save}>
          Save
        </Button>
        <Button onClick={onNo}>Not this</Button>
      </div>
      {what.unsure ? <p className="fb-muted fb-small fb-agreed__hint">Some of this was hard to hear. Check it before you save.</p> : null}
      {problem ? (
        <p role="alert" className="fb-agreed__hint fb-agreed__bad">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
