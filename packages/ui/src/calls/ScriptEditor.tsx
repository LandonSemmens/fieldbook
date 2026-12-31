import { LEAD_TYPES, type LeadType } from '@fieldbook/core/schema';
import { addScript, addScripts, addStep, editStep, fillLine, listScripts, moveStep, readScripts, removeScript, removeStep, renameScript, type ScriptBook, setScriptType } from '@fieldbook/core/scripts';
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
  onChange: save,
  now,
  ownerId,
  layout,
  startOn = null,
  startPasting = false,
  onPick,
}: {
  book: ScriptBook;
  onChange: (b: ScriptBook) => void;
  now: Date;
  ownerId: string;
  layout: 'desktop' | 'phone';
  startOn?: string | null;
  startPasting?: boolean;
  /** So the page he reads opens on the script he was editing. */
  onPick?: (id: string) => void;
}) {
  const views = useMemo(() => listScripts(book), [book]);
  const [pickId, setPick] = useState<string | null>(startOn);
  const setPickId = (id: string | null) => (setPick(id), id && onPick?.(id));
  const [sure, setSure] = useState(false);
  const view = views.find((v) => v.script.id === pickId) ?? views[0];
  const nameId = useId();
  const pasteId = useId();
  /** What he is pasting. Null: not pasting. */
  const [pasting, setPasting] = useState<string | null>(startPasting ? '' : null);
  /** What was just pasted in, and the book from before it. */
  const [added, setAdded] = useState<{ text: string; was: ScriptBook } | null>(null);
  /** Any other change ends the Undo, which would take that change back too. */
  const onChange = (b: ScriptBook) => (setAdded(null), save(b));
  const found = useMemo(() => (pasting ? readScripts(pasting) : []), [pasting]);
  const { me } = useSettings();
  const ctx = () => ({ ownerId, now, newId: () => crypto.randomUUID() });
  const pasteBox =
    pasting !== null ? (
      <section className="fb-card fb-stack" aria-label="Paste a script">
        <label className="fb-field-label" htmlFor={pasteId}>
          Your script, with a blank line between steps
        </label>
        <textarea id={pasteId} className="fb-field" rows={10} value={pasting} placeholder={'# Referral\nFor: referral\n\nIntro: Hi {first}, this is {me}…\n\nSet the time: Is {time1} or {time2} better?'} onChange={(e) => setPasting(e.target.value)} />
        <div className="fb-muted fb-small">{'Start each script with # and its name. “For: referral”, “For: pos” or “For: reschedule” under the name says who it is for.'}</div>
        <div className="fb-row">
          <Button
            variant="action"
            disabled={!found.length}
            onClick={() => {
              const r = addScripts(book, found, ctx());
              setAdded({ text: `Added ${found.map((f) => f.name).join(', ')}.`, was: book });
              save(r.book);
              setPickId(r.ids[0]!);
              setPasting(null);
            }}
          >
            {found.length ? `Add ${found.map((f) => `${f.name} (${f.steps.length} step${f.steps.length === 1 ? '' : 's'})`).join(', ')}` : 'Add'}
          </Button>
          <Button onClick={() => setPasting(null)}>Cancel</Button>
        </div>
      </section>
    ) : null;
  if (!view) {
    return (
      <div className="fb-stack">
        <p className="fb-muted">No scripts yet.</p>
        <Button variant="action" onClick={() => onChange(addScript(book, 'My script', ctx()).book)}>
          Add a script
        </Button>
        {pasteBox ?? <Button onClick={() => setPasting('')}>Paste a script</Button>}
      </div>
    );
  }
  const sample = { me, name: 'Dana Whitfield', sponsor: 'Marcus Lee, brother' };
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
        <button type="button" className="fb-c-pick fb-c-pick--add" aria-expanded={pasting !== null} onClick={() => setPasting(pasting === null ? '' : null)}>
          Paste a script
        </button>
      </div>

      {added ? (
        <p role="status" className="fb-row" style={{ margin: 0 }}>
          <span>{added.text}</span>
          <Button onClick={() => (onChange(added.was), setPickId(null))}>Undo</Button>
        </p>
      ) : null}
      {pasteBox}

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
