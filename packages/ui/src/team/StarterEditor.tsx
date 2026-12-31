import { emptyPack, packFrom, packRows, readPack, type StarterPack } from '@fieldbook/core/starter';
import type { TeamApi } from '@fieldbook/core/team';
import { type SetStateAction, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScriptsPage } from '../calls/ScriptsPage';
import { Button } from '../components/Button';
import { Segments } from '../components/Segments';
import { SureButton } from '../components/Sure';
import { type AppData, makeCtx, myName } from '../data';
import { SettingsGroupPage } from '../screens/SettingsPage';
import { SettingsProvider } from '../settings';
import { useRun } from './context';
import type { PageProps } from './pages';

type Tab = 'scripts' | 'messages' | 'schedule';

/**
 * The same editors as his own scripts and settings, working on the pack
 * instead. Nothing here touches his own until he saves, and saving only
 * changes the pack.
 */
export function StarterEditor({ data, now, live, layout, api, onDone }: PageProps & { api: TeamApi; onDone: (said: string | null) => void }) {
  const mine = useCallback((pack: StarterPack): AppData => ({ ...data, ...packRows(pack, { settings: [] }, { ...makeCtx(data, live.now()) }) }), [data, live]);
  const [draft, setDraft] = useState<AppData | null>(null);
  const kept = useRef('');
  const [tab, setTab] = useState<Tab>('scripts');
  const { busy, problem, run } = useRun();
  useEffect(() => {
    void run(async () => {
      const pack = readPack(await api.starter()) ?? emptyPack();
      const rows = mine(pack);
      kept.current = JSON.stringify(packFrom(rows, ''));
      setDraft(rows);
    });
    // Once: later changes to his own rows must not write over what he is typing here.
  }, [api, run]);
  const update = useCallback((next: SetStateAction<AppData>) => setDraft((d) => (d === null ? d : typeof next === 'function' ? next(d) : next)), []);
  const pseudo = useMemo(() => ({ ...live, update }), [live, update]);
  // Checked by its words, so opening a page and closing it again isn't a change.
  const changed = useMemo(() => draft !== null && JSON.stringify(packFrom(draft, '')) !== kept.current, [draft]);
  if (!draft)
    return (
      <div className="fb-team">
        {problem ? (
          <p className="fb-settings__problem" role="alert">
            {problem}
          </p>
        ) : (
          <p className="fb-muted">Getting the starter pack…</p>
        )}
        <Button style={{ alignSelf: 'flex-start' }} onClick={() => onDone(null)}>
          Back to Admin
        </Button>
      </div>
    );
  return (
    <div className="fb-team">
      <section className="fb-team__part" aria-label="Starter pack">
        <h2>Starter pack</h2>
        <p>{'Write {me} where an agent says their own name. Each agent’s first name goes in.'}</p>
        <div className="fb-team__buttons">
          <Button variant="primary" disabled={busy || !changed} onClick={() => void run(async () => (await api.admin.saveStarter(packFrom(draft, '')), onDone('The starter pack is saved. New agents get it from now on.')))}>
            Save the pack
          </Button>
          <SureButton sure="Tap again: replaces what is here" onSure={() => setDraft(mine(packFrom(data, myName(data))))}>
            Use my own
          </SureButton>
          {changed ? (
            <SureButton sure="Tap again: changes are lost" onSure={() => onDone(null)}>
              Leave without saving
            </SureButton>
          ) : (
            <Button onClick={() => onDone(null)}>Back to Admin</Button>
          )}
        </div>
        <p className="fb-muted">{changed ? 'Not saved yet.' : '“Use my own” copies your scripts, wording and schedule here, with your name taken out.'}</p>
        {problem ? (
          <p className="fb-settings__problem" role="alert">
            {problem}
          </p>
        ) : null}
      </section>
      <Segments<Tab>
        label="Part of the pack"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'scripts', label: 'Scripts' },
          { id: 'messages', label: 'GroupMe' },
          { id: 'schedule', label: 'Schedule' },
        ]}
      />
      <SettingsProvider data={draft} live={pseudo}>
        {tab === 'scripts' ? <ScriptsPage data={draft} now={now} update={update} layout={layout} startEditing /> : <SettingsGroupPage group={tab} data={draft} now={now} live={pseudo} layout={layout} />}
      </SettingsProvider>
    </div>
  );
}
