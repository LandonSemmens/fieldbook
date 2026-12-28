import { backupDay, backupName, backupText } from '@fieldbook/core/backup';
import { formatDay, toISODate } from '@fieldbook/core/dates';
import { callsCsv, peopleCsv } from '@fieldbook/core/export';
import { useCallback, useEffect, useId, useState } from 'react';
import { backupLocked, lockText, setBackupPassword } from '../backupLock';
import { Button } from '../components/Button';
import { SureButton } from '../components/Sure';
import { type BackupPlace, saveBackup } from '../device';
import { BringBack, count } from './BringBack';
import { useRun } from './context';
import type { PageProps } from './pages';

export default function BackupPage({ data, now, live, device }: PageProps) {
  const place = device.backups;
  const [where, setWhere] = useState<{ path: string; note?: string } | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [said, setSaid] = useState<string | null>(null);
  const { busy, problem, run } = useRun();
  const today = toISODate(now);

  const load = useCallback(async () => {
    if (!place) return;
    setWhere(await place.where());
    setFiles((await place.list()).filter((f) => backupDay(f)).sort().reverse());
  }, [place]);
  useEffect(() => void run(load), [run, load]);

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
                <Button disabled={busy} onClick={() => void run(async () => device.giveFile(backupName(today), await lockText(backupText(await live.tables(), live.now())), 'application/json'))}>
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
              <Button variant="primary" disabled={busy} onClick={() => void run(async () => (await device.giveFile(backupName(today), await lockText(backupText(await live.tables(), live.now())), 'application/json'), setSaid('The copy is in your downloads.')))}>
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
        <p className="fb-muted fb-small">Only your own data, with your call write-ups. It isn’t sent anywhere. Day sheet photos and call recordings aren’t in it.</p>
        <Password place={place} />
      </section>

      <section className="fb-team__part" aria-label="Bring something back">
        <h2>Bring something back</h2>
        <BringBack data={data} live={live} device={device} refresh={files} />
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
      <section className="fb-team__part" aria-label="Calls spreadsheet">
        <h2>Your calls as a spreadsheet</h2>
        <p>Every call you made through Fieldbook, with the people who never booked: when, the number, the name, how it ended and your note. Only you have this.</p>
        <div>
          <Button disabled={busy || data.call_attempts.length === 0} onClick={() => void run(() => device.giveFile(`fieldbook-calls-${today}.csv`, callsCsv(data.call_attempts, data.leads), 'text/csv'))}>
            {data.call_attempts.length ? `Save ${count(data.call_attempts.length, 'call', 'calls')}` : 'No calls to save yet'}
          </Button>
        </div>
      </section>
    </div>
  );
}

const SHORTEST = 6;

/** The lock on the files themselves. The PIN keeps people out of the app, not out of a file. */
function Password({ place }: { place: BackupPlace | null }) {
  const [on, setOn] = useState(backupLocked);
  const [text, setText] = useState('');
  const { busy, problem, run } = useRun();
  const id = useId();
  const set = (password: string | null) =>
    void run(async () => {
      await setBackupPassword(place, password, (n) => backupDay(n) !== null);
      setOn(password !== null);
      setText('');
    });
  return (
    <form className="fb-stack" aria-label="Password for backups" onSubmit={(e) => (e.preventDefault(), set(text))}>
      <p style={{ margin: 0 }}>
        {on ? <b>Your backups have a password. </b> : <b>Your backups have no password, so anyone who opens the file can read it. </b>}
        {on ? 'This device opens them by itself. Any other one asks for it.' : 'Add one to lock them, the copies you already have too.'}
      </p>
      {on ? (
        <SureButton sure="Tap again: anyone can read the files" disabled={busy} onSure={() => set(null)}>
          Take the password off
        </SureButton>
      ) : (
        <>
          <label className="fb-field-label" htmlFor={id}>
            Password, {SHORTEST} letters or more
          </label>
          <div className="fb-row">
            {/* In sight on purpose: there is no way to get a mistyped one back. */}
            <input id={id} className="fb-field" style={{ flex: 1 }} autoComplete="off" autoCapitalize="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
            <Button type="submit" disabled={busy || text.trim().length < SHORTEST}>
              {busy ? 'Locking…' : 'Lock them'}
            </Button>
          </div>
          <p className="fb-muted fb-small">Write it down. If you forget it and lose this device, nobody can open the copies, not even Fieldbook.</p>
        </>
      )}
      {problem ? (
        <p className="fb-settings__problem" role="alert">
          {problem}
        </p>
      ) : null}
    </form>
  );
}
