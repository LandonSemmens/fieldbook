import { CalledBeforeCard } from '../called/CalledBefore';
import { callbackDayChoices, CALLBACK_TIMES } from '@fieldbook/core/calls';
import { formatTime, type HHMM, type ISODate } from '@fieldbook/core/dates';
import type { NoteChip } from '@fieldbook/core/notes';
import { recordingWarning } from '@fieldbook/core/recording';
import { OUTCOME_KEYS } from '@fieldbook/core/tries';
import { useId } from 'react';
import { Button } from '../components/Button';
import { Chip, type ChipTone } from '../components/Chip';
import { Icon } from '../components/icons';
import { findPeople, type Draft, type PersonView } from './person';
import type { AppData } from '../data';
import { useSettings } from '../settings';
import { TeamDncNote } from '../team/context';
import '../team/team.css';
import type { Banner, Booked, CallbackEditor, CallDesk } from './useCallDesk';
import './calls.css';

type Layout = 'desktop' | 'phone';

// ---------------------------------------------------------------- the person

/** Only when recording is on and they look to be in Florida, where everyone has to agree. */
function RecordingNote(who: { phone: string | null; address: string | null }) {
  const w = recordingWarning(useSettings().settings.recording.on, who);
  return w ? (
    <p className="fb-teamnote">
      {w.title}
      <span>{w.body}</span>
    </p>
  ) : null;
}

export function PersonCard({ p }: { p: PersonView }) {
  return (
    <section className="fb-card fb-c-person" aria-label="On the line">
      <h2 className="fb-headline fb-c-name">{p.name}</h2>
      <div className="fb-chips">
        {p.doNotCall ? <Chip tone="late">Do not call</Chip> : null}
        {p.possible ? <Chip tone="interest">Possible</Chip> : null}
        {p.sponsor ? <Chip tone="note">Sponsor: {p.sponsor}</Chip> : null}
        {p.callNo ? <Chip tone="note">{p.callNo}</Chip> : null}
      </div>
      <div className="fb-c-contact">
        {p.phone ? (
          p.doNotCall ? (
            <span className="fb-mono fb-c-struck">{p.phone}</span>
          ) : (
            <a className="fb-mono fb-c-tel" href={`tel:${p.phone}`}>
              {p.phone}
            </a>
          )
        ) : null}
        {p.address ? <span>{p.address}</span> : null}
      </div>
      {p.last ? <div className="fb-muted fb-c-last">Last time: {p.last}</div> : null}
      {p.doNotCall ? (
        <div className="fb-c-dnc">Do not call. You can still book a visit.</div>
      ) : null}
      {p.doNotCall ? null : <TeamDncNote phone={p.phone} />}
      {p.doNotCall ? null : <RecordingNote phone={p.phone} address={p.address} />}
      {p.ask ? (
        <div className="fb-ask">
          <b>Ask about</b> {p.ask}
        </div>
      ) : null}
    </section>
  );
}

/** The blank card: what he'd write on the sheet. Saved only if they book or ask for a callback. */
export function NewPersonCard({
  draft,
  onChange,
  data,
  onPick,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  data: AppData;
  onPick: (leadId: string) => void;
}) {
  const id = useId();
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...draft, [k]: e.target.value });
  const known = findPeople(data, draft.name);
  return (
    <section className="fb-card fb-c-person" aria-label="New call">
      <div className="fb-c-newgrid">
        <div>
          <label className="fb-field-label" htmlFor={`${id}-name`}>
            Name
          </label>
          <input id={`${id}-name`} className="fb-field" value={draft.name} onChange={set('name')} autoComplete="off" />
        </div>
        <div>
          <label className="fb-field-label" htmlFor={`${id}-phone`}>
            Phone
          </label>
          <input id={`${id}-phone`} className="fb-field fb-mono" value={draft.phone} onChange={set('phone')} placeholder="251-555-01" inputMode="tel" autoComplete="off" />
        </div>
        <div>
          <label className="fb-field-label" htmlFor={`${id}-addr`}>
            Address
          </label>
          <input id={`${id}-addr`} className="fb-field" value={draft.address} onChange={set('address')} autoComplete="off" />
        </div>
        <div>
          <label className="fb-field-label" htmlFor={`${id}-spon`}>
            Sponsor
          </label>
          <input id={`${id}-spon`} className="fb-field" value={draft.sponsor} onChange={set('sponsor')} autoComplete="off" />
        </div>
      </div>
      <TeamDncNote phone={draft.phone} />
      <CalledBeforeCard
        data={data}
        number={draft.phone}
        onOpenLead={onPick}
        onUseCaller={(name) => onChange({ ...draft, name: draft.name.trim() ? draft.name : (name ?? '') })}
        onUseDoor={(d) => onChange({ ...draft, name: draft.name.trim() ? draft.name : (d.name ?? ''), address: draft.address.trim() ? draft.address : d.address })}
      />
      <RecordingNote phone={draft.phone} address={draft.address} />
      {known.length ? (
        <div className="fb-c-known" role="group" aria-label="People you already have">
          <span className="fb-muted fb-small">You already have</span>
          {known.map((l) => (
            <button type="button" key={l.id} className="fb-btn fb-c-knownbtn" onClick={() => onPick(l.id)}>
              {l.name}
              <span className="fb-mono fb-muted">{l.phone}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="fb-muted fb-small">From your lead app. Fill in what you'd write on the sheet. They're saved only if they book or ask for a callback.</div>
    </section>
  );
}

// ---------------------------------------------------------------- the script

export function ScriptBox({ desk, layout }: { desk: CallDesk; layout: Layout }) {
  const { scripts, script, autoScriptId, stepNo, line } = desk;
  if (!script) return <section className="fb-card">No scripts yet. Add one on the Scripts page.</section>;
  const steps = script.steps;
  const phone = layout === 'phone';
  return (
    <section className="fb-card fb-c-script" aria-label="Script">
      <div className="fb-c-between">
        <span className="fb-label">Script</span>
        <span className="fb-muted fb-small">Auto-picked: {scripts.find((s) => s.script.id === autoScriptId)?.script.name}</span>
      </div>
      <div className="fb-c-scripts" role="group" aria-label="Which script">
        {scripts.map((s) => (
          <button
            key={s.script.id}
            type="button"
            className="fb-c-pick"
            aria-pressed={s.script.id === script.script.id}
            onClick={() => desk.chooseScript(s.script.id)}
          >
            {s.script.name}
            {phone ? '' : s.script.id === autoScriptId ? ' (auto)' : ''}
          </button>
        ))}
      </div>
      <div className={phone ? 'fb-c-steps fb-c-steps--phone' : 'fb-c-steps'} role="group" aria-label="Steps">
        {steps.map((st, i) => (
          <button
            key={st.id}
            type="button"
            className="fb-c-step"
            aria-current={i === stepNo ? 'step' : undefined}
            aria-label={`Step ${i + 1}, ${st.title}`}
            onClick={() => desk.setStep(i)}
          >
            <span className="fb-mono">{i + 1}</span>
            {phone ? null : <span>{st.title}</span>}
          </button>
        ))}
        {phone ? <span className="fb-c-steptitle">{steps[stepNo]?.title}</span> : null}
      </div>
      <p className="fb-c-line">{line}</p>
      {stepNo < steps.length - 1 ? (
        <Button className="fb-c-next" onClick={() => desk.setStep(stepNo + 1)}>
          Next step: {steps[stepNo + 1]!.title}
        </Button>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------- notes

const CHIP_TONE: Record<NoteChip['kind'], ChipTone> = {
  Time: 'time',
  Callback: 'time',
  Interest: 'interest',
  'Do not call': 'late',
  'Spot it': 'spot',
  Note: 'note',
};

export function NotesBox({ desk }: { desk: CallDesk }) {
  const id = useId();
  return (
    <section className="fb-card fb-c-notes" aria-label="Notes from the call">
      <label htmlFor={id} className="fb-c-noteslabel">
        Notes from the call <span className="fb-muted">· type it how you'd write it</span>
      </label>
      <input id={id} className="fb-field" value={desk.notes} onChange={(e) => desk.setNotes(e.target.value)} autoComplete="off" autoCapitalize="none" />
      {desk.typed.chips.length ? (
        <div className="fb-chips">
          {desk.typed.chips.map((c, i) => (
            <Chip key={`${c.kind}-${i}`} tone={CHIP_TONE[c.kind]} kind={c.kind}>
              {c.text}
            </Chip>
          ))}
        </div>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------- outcomes

export function OutcomeKeys({ desk, layout = 'desktop' }: { desk: CallDesk; layout?: Layout }) {
  return (
    <section className="fb-c-outcomes" aria-label="No time picked?">
      <span className="fb-c-outtitle">No time picked?</span>
      <div className="fb-c-outbtns">
        {OUTCOME_KEYS.map((k) => (
          <button key={k.key} type="button" className="fb-c-out" disabled={!desk.canCall} onClick={() => desk.chooseOutcome(k)}>
            <span className="fb-mono fb-c-cap">{k.key}</span>
            {k.label}
          </button>
        ))}
      </div>
      {desk.canCall ? (
        <div className="fb-muted fb-small">{layout === 'phone' ? 'Tapping one ends the call and sets what happens next.' : 'Pressing a key ends the call and sets what happens next. Keys 1 to 5 work on the keyboard.'}</div>
      ) : (
        <div className="fb-c-dnc">Do not call: no outcome is logged and no callback is set. Pick a seat to book a visit.</div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- callbacks

const dayLabel = (d: ISODate, choices: { date: ISODate; label: string }[]) => choices.find((c) => c.date === d)?.label ?? d;

export function CallbackPicker({
  today,
  cb,
  onEdit,
  onSave,
  onCancel,
  saveLabel,
}: {
  today: ISODate;
  cb: CallbackEditor;
  onEdit: (patch: Partial<CallbackEditor>) => void;
  onSave: () => void;
  onCancel: () => void;
  saveLabel?: string;
}) {
  const id = useId();
  const days = callbackDayChoices(today);
  // A day typed in the notes can be outside the six shown: keep it as a choice.
  const shown = days.some((d) => d.date === cb.date) ? days : [{ date: cb.date, label: cb.date }, ...days.slice(0, 5)];
  return (
    <div className="fb-c-cbpick" role="group" aria-label="When to call back">
      <div className="fb-label">Day</div>
      <div className="fb-c-grid3">
        {shown.map((d) => (
          <button key={d.date} type="button" className="fb-c-pick" aria-pressed={d.date === cb.date} onClick={() => onEdit({ date: d.date })}>
            {d.label}
          </button>
        ))}
      </div>
      <div className="fb-label">Time</div>
      <div className="fb-c-grid3">
        {CALLBACK_TIMES.map((t) => (
          <button key={t} type="button" className="fb-c-pick fb-mono" aria-pressed={cb.time === t} onClick={() => onEdit({ time: cb.time === t ? null : t })}>
            {formatTime(t)}
          </button>
        ))}
      </div>
      <label htmlFor={id} className="fb-field-label">
        Note for the call <span>(optional)</span>
      </label>
      <input id={id} className="fb-field" value={cb.note} onChange={(e) => onEdit({ note: e.target.value })} autoComplete="off" />
      {cb.error ? <div className="fb-result fb-result--bad">{cb.error}</div> : null}
      <div className="fb-row">
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="action" style={{ flex: 1 }} onClick={onSave}>
          {saveLabel ?? `${cb.mode === 'move' ? 'Move' : 'Set'} callback for ${dayLabel(cb.date, days)}${cb.time ? ` ${formatTime(cb.time)}` : ''}`}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- after a seat is picked

/** "Added to the sheet": confirm the exact time and the address, or Undo. */
export function BookedPanel({ booked, name, onEdit, onUndo, onNext }: { booked: Booked; name: string; onEdit: (p: { exact?: string; address?: string }) => void; onUndo: () => void; onNext: () => void }) {
  const id = useId();
  return (
    <section className="fb-c-booked" role="region" aria-label="Added to the sheet">
      <div className="fb-c-bookedtitle">
        {booked.as === 'virtual' ? `${name || 'They'} has a virtual call, ${booked.where}` : `${name || 'They'} is on the sheet, ${booked.where}`}
      </div>
      <div className="fb-c-bookedgrid">
        <div>
          <label className="fb-c-onbook" htmlFor={`${id}-t`}>
            Exact time
          </label>
          <input id={`${id}-t`} className="fb-field fb-mono" value={booked.exact} placeholder="5:30" inputMode="text" autoComplete="off" onChange={(e) => onEdit({ exact: e.target.value })} />
        </div>
        <div>
          <label className="fb-c-onbook" htmlFor={`${id}-a`}>
            {booked.as === 'virtual' ? 'Address (sheet says Virtual)' : 'Address'}
          </label>
          <input id={`${id}-a`} className="fb-field" value={booked.as === 'virtual' ? '' : booked.address} disabled={booked.as === 'virtual'} autoComplete="off" onChange={(e) => onEdit({ address: e.target.value })} />
        </div>
      </div>
      {booked.error ? <div className="fb-result fb-result--bad">{booked.error}</div> : null}
      <div className="fb-row">
        <Button onClick={onUndo} className="fb-c-undo">
          <Icon name="back" size={18} strokeWidth={2} />
          Undo
        </Button>
        <Button variant="action" style={{ flex: 2 }} onClick={onNext}>
          Next call
        </Button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- the result of the last call

export function BannerLine({ banner, onClose }: { banner: Banner; onClose: () => void }) {
  return (
    <div className="fb-result fb-result--ok fb-c-banner" role="status">
      <span>{banner.text}</span>
      <span className="fb-c-bannerbtns">
        {banner.undo ? (
          <button type="button" className="fb-c-bannerbtn" onClick={banner.undo}>
            Undo
          </button>
        ) : null}
        <button type="button" className="fb-c-bannerbtn" onClick={onClose}>
          Close
        </button>
      </span>
    </div>
  );
}

// ---------------------------------------------------------------- the board's controls

export function BoardControls({ desk }: { desk: CallDesk }) {
  const labelOf = (p: readonly ISODate[]) => p.map((d) => dayShort3(d)).join(' & ');
  return (
    <div className="fb-c-boardctl">
      <div className="fb-seg" role="group" aria-label="Kind of appointment">
        {(['visit', 'virtual'] as const).map((k) => (
          <button key={k} type="button" className="fb-seg__btn" aria-pressed={desk.as === k} disabled={k === 'virtual' && !desk.canCall} onClick={() => desk.setAs(k)}>
            {k === 'visit' ? 'Visit' : 'Virtual'}
          </button>
        ))}
      </div>
      <div className="fb-seg" role="group" aria-label="Days on the board">
        {desk.pairs.map((p, i) => (
          <button key={p.join()} type="button" className="fb-seg__btn" aria-pressed={i === desk.pairIdx} onClick={() => desk.setPairIdx(i)}>
            {labelOf(p)}
          </button>
        ))}
      </div>
    </div>
  );
}

const DAY3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function dayShort3(d: ISODate) {
  const [y, m, dd] = d.split('-').map(Number) as [number, number, number];
  return DAY3[new Date(y, m - 1, dd).getDay()]!;
}

export function Legend() {
  return (
    <div className="fb-board__legend fb-c-legend">
      <span className="fb-board__key">
        <span className="fb-board__swatch" style={{ border: '1px solid var(--fb-edge)', background: 'var(--fb-surface)' }} />
        Booked
      </span>
      <span className="fb-board__key">
        <span className="fb-board__swatch" style={{ border: '1px dashed var(--fb-edge)' }} />
        Open
      </span>
      <span className="fb-board__key">
        <span className="fb-board__swatch" style={{ border: '1px dashed var(--fb-booked-green)', background: 'var(--fb-green-tint)' }} />
        Close to a stop
      </span>
      <span className="fb-board__key">
        <span className="fb-board__swatch" style={{ border: '1px solid var(--fb-blue)', background: 'var(--fb-blue-tint)' }} />
        Matches your notes
      </span>
    </div>
  );
}

export type { HHMM };
