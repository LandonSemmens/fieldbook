import { backupDay, backupName, backupText } from '@fieldbook/core/backup';
import { formatDay, toISODate } from '@fieldbook/core/dates';
import { callsCsv, peopleCsv } from '@fieldbook/core/export';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { saveBackup } from '../device';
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
