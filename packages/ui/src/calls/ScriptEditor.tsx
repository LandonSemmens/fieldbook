import { LEAD_TYPES, type LeadType } from '@fieldbook/core/schema';
import { addScript, addStep, editStep, fillLine, listScripts, moveStep, removeScript, removeStep, renameScript, type ScriptBook, setScriptType } from '@fieldbook/core/scripts';
import { useId, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { useSettings } from '../settings';
import './calls.css';

const TYPE_LABEL: Record<LeadType, string> = { referral: 'Referral', pos: 'POS', callback: 'Callback', reschedule: 'Reschedule', door: 'Door' };

/**
 * The Scripts page: several scripts, picked by lead type, editable. What he
 * types here is what the call box shows, step by step.
 */
export function ScriptEditor({
  book,
  onChange,
  now,
  ownerId,
  layout,
}: {
  book: ScriptBook;
  onChange: (b: ScriptBook) => void;
  now: Date;
  ownerId: string;
  layout: 'desktop' | 'phone';
}) {
  const views = useMemo(() => listScripts(book), [book]);
  const [pickId, setPickId] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const view = views.find((v) => v.script.id === pickId) ?? views[0];
  const nameId = useId();
  const ctx = () => ({ ownerId, now, newId: () => crypto.randomUUID() });
  if (!view) {
    return (
      <div className="fb-stack">
        <p className="fb-muted">No scripts yet.</p>
        <Button variant="action" onClick={() => onChange(addScript(book, 'My script', ctx()).book)}>
          Add a script
        </Button>
      </div>
    );
  }
  const sample = { me: useSettings().me, name: 'Dana Whitfield', sponsor: 'Marcus Lee, brother' };
  return (
    <div className={layout === 'phone' ? 'fb-stack' : 'fb-stack fb-c-editor'}>
      <div className="fb-c-scripts" role="group" aria-label="Scripts">
        {views.map((v) => (
          <button key={v.script.id} type="button" className="fb-c-pick" aria-pressed={v.script.id === view.script.id} onClick={() => (setSure(false), setPickId(v.script.id))}>
            {v.script.name}
          </button>
        ))}
        <button
          type="button"
          className="fb-c-pick fb-c-pick--add"
          onClick={() => {
            const r = addScript(book, 'New script', ctx());
            onChange(r.book);
            setPickId(r.id);
          }}
        >
          + Add
        </button>
      </div>

      <div>
        <label className="fb-field-label" htmlFor={nameId}>
          Name
        </label>
        <input id={nameId} className="fb-field" value={view.script.name} onChange={(e) => onChange(renameScript(book, view.script.id, e.target.value, now))} />
      </div>

      <div>
        <div className="fb-field-label">Picked automatically for</div>
        <div className="fb-c-scripts" role="group" aria-label="Lead types">
          {LEAD_TYPES.map((t) => (
            <button key={t} type="button" className="fb-c-pick" aria-pressed={view.types.includes(t)} onClick={() => onChange(setScriptType(book, view.script.id, t, !view.types.includes(t), now))}>
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
        <div className="fb-muted fb-small">A type belongs to one script. Choosing it here takes it off another.</div>
      </div>

      <div className="fb-label">Steps</div>
      <p className="fb-muted fb-small" style={{ margin: 0 }}>{'{me} is your first name. {first} is theirs, {sponsor} is who sent them, {day}, {time1} and {time2} are the day and times you offer.'}</p>
      {view.steps.map((s, i) => (
        <div key={s.id} className="fb-card fb-c-stepedit">
          <div className="fb-c-between">
            <span className="fb-mono fb-c-stepno">{i + 1}</span>
            <input className="fb-field" aria-label={`Step ${i + 1} title`} value={s.title} onChange={(e) => onChange(editStep(book, s.id, { title: e.target.value }, now))} />
          </div>
          <textarea className="fb-field fb-c-linebox" aria-label={`Step ${i + 1}, what to say`} rows={3} value={s.line} onChange={(e) => onChange(editStep(book, s.id, { line: e.target.value }, now))} />
          <div className="fb-muted fb-small">Shows as: {fillLine(s.line, sample) || 'nothing yet'}</div>
          <div className="fb-row">
            <Button disabled={i === 0} onClick={() => onChange(moveStep(book, s.id, -1, now))} aria-label={`Move step ${i + 1} up`}>
              Up
            </Button>
            <Button disabled={i === view.steps.length - 1} onClick={() => onChange(moveStep(book, s.id, 1, now))} aria-label={`Move step ${i + 1} down`}>
              Down
            </Button>
            <Button variant="late" disabled={view.steps.length <= 1} onClick={() => onChange(removeStep(book, s.id, now))} aria-label={`Remove step ${i + 1}`}>
              Remove
            </Button>
          </div>
        </div>
      ))}
      <Button variant="dashed" onClick={() => onChange(addStep(book, view.script.id, { title: 'New step', line: '' }, ctx()))}>
        + Add a step
      </Button>
      <div className="fb-muted fb-small">
        In a line, {'{first}'} is their first name, {'{sponsor}'} who sent you, {'{time1}'} and {'{time2}'} the two times you offer.
      </div>

      {views.length > 1 ? (
        sure ? (
          <div className="fb-row">
            <Button onClick={() => setSure(false)}>Keep it</Button>
            <Button
              variant="late"
              style={{ flex: 1 }}
              onClick={() => {
                onChange(removeScript(book, view.script.id));
                setPickId(null);
                setSure(false);
              }}
            >
              Remove {view.script.name}
            </Button>
          </div>
        ) : (
          <Button variant="late" onClick={() => setSure(true)}>
            Remove this script
          </Button>
        )
      ) : null}
    </div>
  );
}
