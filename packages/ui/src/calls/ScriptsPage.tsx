import type { Dispatch, SetStateAction } from 'react';
import { useCallback } from 'react';
import type { AppData } from '../data';
import { SettingsGroupPage } from '../screens/SettingsPage';
import { ScriptEditor } from './ScriptEditor';

/** What to say on a call. The messages for the team's GroupMe chat have their own page. */
export function ScriptsPage({
  data,
  now,
  update,
  layout,
}: {
  data: AppData;
  now: Date;
  update: Dispatch<SetStateAction<AppData>>;
  layout: 'desktop' | 'phone';
}) {
  const book = { scripts: data.scripts, steps: data.script_steps };
  const setBook = useCallback(
    (b: { scripts: AppData['scripts']; steps: AppData['script_steps'] }) => update((d) => ({ ...d, scripts: b.scripts, script_steps: b.steps })),
    [update],
  );
  const live = { update, now: () => now };
  return (
    <div className="fb-stack">
      <ScriptEditor book={book} onChange={setBook} now={now} ownerId={data.ownerId} layout={layout} />
      <section className="fb-card" aria-label="Rebuttals">
        <h2 className="fb-title">When they push back</h2>
        <SettingsGroupPage group="rebuttals" data={data} now={now} live={live} layout={layout} />
      </section>
    </div>
  );
}
