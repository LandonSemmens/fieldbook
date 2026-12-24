import { backupDay, backupName, backupText, planRestore, readBackup, restore, type RestoreHow, type RestorePlan } from '@fieldbook/core/backup';
import { formatDay, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { peopleCsv } from '@fieldbook/core/export';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { SureButton } from '../components/Sure';
import { saveBackup } from '../device';
import { useRun } from './context';
import type { PageProps } from './pages';

const some = (names: readonly string[]) => (names.length <= 6 ? names.join(', ') : `${names.slice(0, 6).join(', ')} and ${names.length - 6} more`);
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function BackupPage({ data, now, live, device }: PageProps) {
  const place = device.backups;
  const [where, setWhere] = useState<{ path: string; note?: string } | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  const [plan, setPlan] = useState<RestorePlan | null>(null);
  const { busy, problem, run } = useRun();
  const pick = useRef<HTMLInputElement>(null);
  const today = toISODate(now);

  const load = useCallback(async () => {
    if (!place) return;
    setWhere(await place.where());
    setFiles((await place.list()).filter((f) => backupDay(f)).sort().reverse());
  }, [place]);
  useEffect(() => void run(load), [run, load]);

  const look = async (text: string) => {
    const rows = await live.tables();
    setSaid(null);
    setPlan(planRestore(readBackup(text, data.ownerId), rows));
  };
  const put = (how: RestoreHow) => {
    if (!plan) return;
    live.update((d) => restore(d, plan, how, live.now()));
    setPlan(null);
    setSaid(how === 'older' ? 'Done. What was missing is back, and what had changed is how the backup had it.' : 'Done. What was missing is back. Nothing else changed.');
  };

  return (
    <div className="fb-team">
      <section className="fb-team__part" aria-label="Backups">
        <h2>Backups</h2>
        {place ? (
          <>
            <p>
              {device.kind === 'windows' ? 'Every night this PC saves a copy of everything you have in Fieldbook. If the PC is off, it does it the next time Fieldbook opens.' : 'Once a day, when you open Fieldbook, this phone saves a copy of everything you have in it.'} The last 14 are kept, and one a week for 8 weeks before that.
            </p>
            <div>
              <div className="fb-field-label">Saved in</div>
              <div className="fb-team__box fb-mono">{where?.path ?? 'Looking…'}</div>
            </div>
            {where?.note ? <p className="fb-teamnote">{where.note}</p> : null}
            <div className="fb-team__buttons">
              <Button
                variant="primary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await saveBackup(place, await live.tables(), live.now());
                    await load();
                    setSaid('Saved a copy just now.');
                  })
                }
              >
                Save a copy now
              </Button>
              {device.kind === 'iphone' ? (
                <Button disabled={busy} onClick={() => void run(async () => device.giveFile(backupName(today), backupText(await live.tables(), live.now()), 'application/json'))}>
                  Send a copy somewhere else
                </Button>
              ) : null}
              {place.choose ? (
                <Button disabled={busy} onClick={() => void run(async () => void ((await place.choose!()) && (await load())))}>
                  Pick another folder
                </Button>
              ) : null}
            </div>
            <p className="fb-muted">{files[0] ? `Newest: ${formatDay(backupDay(files[0])!)}. ${count(files.length, 'copy', 'copies')} kept.` : 'No copies yet.'}</p>
          </>
        ) : (
          <>
            <p>A web page can’t save a file by itself at night, so this version has no nightly backup. Save one by hand when you want one, or use the Windows app or the iPhone app, which do it for you.</p>
            <div>
              <Button variant="primary" disabled={busy} onClick={() => void run(async () => (await device.giveFile(backupName(today), backupText(await live.tables(), live.now()), 'application/json'), setSaid('The copy is in your downloads.')))}>
                Save a copy now
              </Button>
            </div>
          </>
        )}
        {problem ? (
          <p className="fb-settings__problem" role="alert">
            {problem}
          </p>
        ) : null}
        <p role="status">{said}</p>
        <p className="fb-muted fb-small">Only your own data, and it isn’t sent anywhere. Anyone who opens the file can read it, so treat it like your paper sheets. Day sheet photos aren’t in it.</p>
      </section>

      <section className="fb-team__part" aria-label="Bring something back">
        <h2>Bring something back</h2>
        {plan ? (
          <Preview plan={plan} onPut={put} onCancel={() => setPlan(null)} />
        ) : (
          <>
            <p>Pick a copy to see what is in it that you don’t have now. Nothing changes until you say so.</p>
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
      </section>

      <section className="fb-team__part" aria-label="Spreadsheet">
        <h2>Your people as a spreadsheet</h2>
        <p>One row for each person: name, phone, address, next booking, what they have and your notes. Opens in Excel, Numbers and Google Sheets.</p>
        <div>
          <Button disabled={busy || data.leads.length === 0} onClick={() => void run(() => device.giveFile(`fieldbook-people-${today}.csv`, peopleCsv(data.leads, data.appointments, data.sales), 'text/csv'))}>
            {data.leads.length ? `Save ${count(data.leads.length, 'person', 'people')}` : 'Nobody to save yet'}
          </Button>
        </div>
      </section>
    </div>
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
