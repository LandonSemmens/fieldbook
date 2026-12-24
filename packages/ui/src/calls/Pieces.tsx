/** Picking a day for a callback, and what the seats on a board mean. Used where a visit is moved (field/Reschedule). */
import { CALLBACK_TIMES, callbackDayChoices } from '@fieldbook/core/calls';
import { formatTime, type HHMM, type ISODate } from '@fieldbook/core/dates';
import { useId } from 'react';
import { Button } from '../components/Button';
import './calls.css';

export interface CallbackEditor {
  /** move: change the callback he already has, no call made. new: they asked for a callback on this call. */
  mode: 'move' | 'new';
  date: ISODate;
  time: HHMM | null;
  note: string;
  error: string | null;
}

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
