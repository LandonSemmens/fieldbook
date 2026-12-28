/** Putting things back: from a backup, or day sheet photos taken before there was an account. Shows what it would do first. */
import { backupDay, planRestore, readBackup, restore, type RestoreHow, type RestorePlan } from '@fieldbook/core/backup';
import { formatDay, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { useEffect, useRef, useState } from 'react';
import { NeedsPassword, openText } from '../backupLock';
import { Button } from '../components/Button';
import { SureButton } from '../components/Sure';
import { bringSheets, oldSheets } from '../sheet/before';
import { sheetsChanged, sheetStore } from '../sheet/useSheets';
import { useRun } from './context';
import type { PageProps } from './pages';

const some = (names: readonly string[]) => (names.length <= 6 ? names.join(', ') : `${names.slice(0, 6).join(', ')} and ${names.length - 6} more`);
export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function BringBack({ data, live, device, first = false, refresh }: Pick<PageProps, 'data' | 'live' | 'device'> & { /** In the first-time steps. */ first?: boolean; /** Changes when a new copy was made, so the list is read again. */ refresh?: unknown }) {
  const place = device.backups;
  const [files, setFiles] = useState<string[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  const [plan, setPlan] = useState<RestorePlan | null>(null);
  const { busy, problem, run } = useRun();
  /** A copy with a password this device doesn't have. */
  const [shut, setShut] = useState<{ text: string; why: string } | null>(null);
  const [password, setPassword] = useState('');
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let on = true;
    // A folder that can't be read just means no list: picking a file still works.
    void place?.list().then((all) => on && setFiles(all.filter((f) => backupDay(f)).sort().reverse()), () => {});
    return () => void (on = false);
  }, [place, refresh]);

  const look = async (text: string, typed?: string) => {
    setSaid(null);
    let plain: string;
    try {
      plain = await openText(text, typed);
    } catch (e) {
      if (!(e instanceof NeedsPassword)) throw e;
      return setShut({ text, why: e.message });
    }
    setShut(null);
    setPassword('');
    setPlan(planRestore(readBackup(plain, data.ownerId), await live.tables()));
  };
  const put = (how: RestoreHow) => {
    if (!plan) return;
    live.update((d) => restore(d, plan, how, live.now()));
    setPlan(null);
    setSaid(how === 'older' ? 'Done. What was missing is back, and what had changed is how the backup had it.' : 'Done. What was missing is back. Nothing else changed.');
  };
  return (
    <div className="fb-team__part">
      {plan ? (
        <Preview plan={plan} onPut={put} onCancel={() => setPlan(null)} />
      ) : (
        <>
          <p>{first ? 'Used Fieldbook before? What synced is already here. If something isn’t, pick a backup and see what is in it. New to it? Skip this.' : 'Pick a copy to see what is in it that you don’t have now. Nothing changes until you say so.'}</p>
          <div className="fb-team__buttons">
            {place
              ? files.slice(0, 5).map((f) => (
                  <Button key={f} disabled={busy} onClick={() => void run(async () => look(await place.read(f)))}>
                    {formatDay(backupDay(f)!)}
                  </Button>
                ))
              : null}
            <Button disabled={busy} onClick={() => pick.current?.click()}>
              Pick a file
            </Button>
            <input
              ref={pick}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void run(async () => look(await f.text()));
              }}
            />
          </div>
        </>
      )}
      {shut && !plan ? (
        <form className="fb-stack" onSubmit={(e) => (e.preventDefault(), void run(async () => look(shut.text, password)))}>
          <label className="fb-stack">
            <span role="status">{shut.why}</span>
            <input className="fb-field" autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label="Backup password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <div className="fb-team__buttons">
            <Button type="submit" variant="primary" disabled={busy || !password}>
              {busy ? 'Opening…' : 'Open it'}
            </Button>
            <Button onClick={() => (setShut(null), setPassword(''))}>Never mind</Button>
          </div>
        </form>
      ) : null}
      {problem ? (
        <p className="fb-settings__problem" role="alert">
          {problem}
        </p>
      ) : null}
      <p role="status">{said}</p>
      {live.practice ? null : <OldSheets ownerId={data.ownerId} now={live.now} />}
    </div>
  );
}

/** Only shows when there are some: photos he took while everyone in the app was made up. */
function OldSheets({ ownerId, now }: { ownerId: string; now: () => Date }) {
  const [n, setN] = useState(0);
  const [said, setSaid] = useState('');
  const { busy, problem, run } = useRun();
  useEffect(() => {
    let on = true;
    void oldSheets().then((s) => on && setN(s.length), () => {});
    return () => void (on = false);
  }, []);
  if (!n) return said ? <p role="status">{said}</p> : null;
  return (
    <section className="fb-team__part" aria-label="Day sheet photos from before">
      <h2>Day sheet photos from before</h2>
      <p>
        {count(n, 'day sheet photo is', 'day sheet photos are')} on this device from when Fieldbook only had practice people. If {n === 1 ? 'it is a sheet' : 'they are sheets'} of yours, bring {n === 1 ? 'it' : 'them'} in, then check {n === 1 ? 'it' : 'each one'} again in Day sheet photos to book the people on it.
      </p>
      <div>
        <Button
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const got = await bringSheets(sheetStore(), ownerId, now());
              sheetsChanged();
              setN(0);
              setSaid(`Done. ${count(got, 'photo is', 'photos are')} in Day sheet photos, ready to check.`);
            })
          }
        >
          Bring {n === 1 ? 'it' : 'them'} in
        </Button>
      </div>
      {problem ? (
        <p className="fb-settings__problem" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  );
}

function Preview({ plan, onPut, onCancel }: { plan: RestorePlan; onPut: (how: RestoreHow) => void; onCancel: () => void }) {
  const { counts, peopleBack, peopleChanged } = plan;
  const day = formatDay(toISODate(parseTimestamp(plan.madeAt)));
  const same = !counts.missing && !counts.changed;
  const otherBack = counts.missing - peopleBack.length;
  const otherChanged = counts.changed - peopleChanged.length;
  return (
    <div className="fb-team__part">
      <p>
        The copy from <b>{day}</b> has {count(plan.people, 'person', 'people')} in it.
      </p>
      {same ? <p>You have everything that’s in it, just as it was. There is nothing to bring back.</p> : null}
      {counts.missing ? (
        <div>
          <b>Missing now</b>
          <p>{[peopleBack.length ? some(peopleBack) : '', otherBack ? count(otherBack, 'other record', 'other records') + ' (calls, visits, scripts and so on)' : ''].filter(Boolean).join('. ')}.</p>
        </div>
      ) : null}
      {counts.changed ? (
        <div>
          <b>Changed since</b>
          <p>{[peopleChanged.length ? some(peopleChanged) : '', otherChanged ? count(otherChanged, 'other record', 'other records') : ''].filter(Boolean).join('. ')}.</p>
        </div>
      ) : null}
      <div className="fb-team__buttons">
        {counts.missing ? (
          <Button variant="primary" onClick={() => onPut('missing')}>
            Bring back what’s missing
          </Button>
        ) : null}
        {counts.changed ? (
          <SureButton sure="Tap again: newer changes are lost" onSure={() => onPut('older')}>
            {counts.missing ? 'Bring back, and undo the changes too' : 'Undo the changes'}
          </SureButton>
        ) : null}
        <Button onClick={onCancel}>{same ? 'Done' : 'Never mind'}</Button>
      </div>
      <p className="fb-muted fb-small">Nothing you have added since is ever taken away.</p>
    </div>
  );
}
