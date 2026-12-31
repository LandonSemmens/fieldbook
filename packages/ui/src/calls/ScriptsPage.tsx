import { BUTTONS, linesFor, USUAL } from '@fieldbook/core/rebuttals';
import { fillParts, listScripts, type ScriptWho } from '@fieldbook/core/scripts';
import { type Dispatch, type SetStateAction, useCallback, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import type { AppData } from '../data';
import { SettingsGroupPage } from '../screens/SettingsPage';
import { useSettings } from '../settings';
import './calls.css';
import { ScriptEditor } from './ScriptEditor';

const PUSHBACK = 'pushback';

/** A line the way he says it, with the words that change marked. */
function Filled({ line, who }: { line: string; who: ScriptWho }) {
  return (
    <>
      {fillParts(line, who).map((p, i) => (p.filled ? <mark key={i}>{p.text}</mark> : p.text))}
    </>
  );
}

/**
 * What to say on a call, laid out to be read: one script at a time, big lines,
 * names and times filled in. Edit opens the boxes. The messages for the team's
 * GroupMe chat have their own page.
 */
export function ScriptsPage({
  data,
  now,
  update,
  layout,
  startEditing = false,
}: {
  data: AppData;
  now: Date;
  update: Dispatch<SetStateAction<AppData>>;
  layout: 'desktop' | 'phone';
  /** The starter set (Admin) is there to be edited. */
  startEditing?: boolean;
}) {
  const book = { scripts: data.scripts, steps: data.script_steps };
  const setBook = useCallback(
    (b: { scripts: AppData['scripts']; steps: AppData['script_steps'] }) => update((d) => ({ ...d, scripts: b.scripts, script_steps: b.steps })),
    [update],
  );
  const live = { update, now: () => now };
  const views = useMemo(() => listScripts({ scripts: data.scripts, steps: data.script_steps }), [data.scripts, data.script_steps]);
  const { me, settings } = useSettings();
  const [pick, setPick] = useState<string | null>(null);
  const [edit, setEdit] = useState<'edit' | 'paste' | null>(startEditing ? 'edit' : null);
  const pushback = pick === PUSHBACK;
  const view = pushback ? undefined : (views.find((v) => v.script.id === pick) ?? views[0]);
  const who: ScriptWho = { me, name: 'Dana Whitfield', sponsor: 'Marcus Lee' };

  if (edit)
    return (
      <div className="fb-stack">
        <div>
          <Button variant="action" onClick={() => setEdit(null)}>
            Done editing
          </Button>
        </div>
        {pushback && edit === 'edit' ? null : <ScriptEditor key={edit} book={book} onChange={setBook} now={now} ownerId={data.ownerId} layout={layout} startOn={view?.script.id} startPasting={edit === 'paste'} onPick={setPick} />}
        {pushback || startEditing ? (
          <section className="fb-card" aria-label="Rebuttals">
            <h2 className="fb-title">When they push back</h2>
            <SettingsGroupPage group="rebuttals" data={data} now={now} live={live} layout={layout} />
          </section>
        ) : null}
      </div>
    );

  const name = (id: string, label: string, on: boolean) => (
    <button key={id} type="button" className="fb-read__name" aria-pressed={on} onClick={() => setPick(id)}>
      {label}
    </button>
  );
  return (
    <div className="fb-stack">
      <div className="fb-row fb-read__bar">
        <Button onClick={() => setEdit('edit')}>{views.length || pushback ? 'Edit' : 'Write a script'}</Button>
        <Button onClick={() => setEdit('paste')}>Paste a script</Button>
      </div>
      <div className={`fb-read fb-read--${layout}`}>
        <div className="fb-read__names" role="group" aria-label="Scripts">
          {views.map((v) => name(v.script.id, v.script.name, v === view))}
          {name(PUSHBACK, 'When they push back', pushback)}
        </div>
        <div className="fb-read__page">
          {view ? (
            <ol className="fb-read__steps" aria-label={view.script.name}>
              {view.steps.map((s) => (
                <li key={s.id}>
                  <h3>{s.title}</h3>
                  {s.line
                    .split('\n')
                    .filter((l) => l.trim())
                    .map((l, i) => (
                      <p key={i}>
                        <Filled line={l} who={who} />
                      </p>
                    ))}
                </li>
              ))}
            </ol>
          ) : !pushback ? (
            <p>No scripts yet.</p>
          ) : (
            <dl className="fb-read__qa" aria-label="When they push back">
              {BUTTONS.map((k) => (
                <div key={k}>
                  <dt>{USUAL[k].label}</dt>
                  {linesFor(k, settings.rebuttals, true).map((l, i) => (
                    <dd key={i}>
                      <Filled line={l} who={who} />
                    </dd>
                  ))}
                </div>
              ))}
            </dl>
          )}
          {view || pushback ? <p className="fb-muted fb-small">Marked words change with each call: their name, who sent them, and the day and times you have open.</p> : null}
        </div>
      </div>
    </div>
  );
}
