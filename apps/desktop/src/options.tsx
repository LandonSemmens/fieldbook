// The Windows app's own two options. Both start OFF; each is his to turn on (electron/main.cjs keeps them).
import { SwitchRow } from '@fieldbook/ui/components/Switch';
import { Button } from '@fieldbook/ui/components/Button';
import { clockOf, formatDay, formatTime, toISODate } from '@fieldbook/core/dates';
import { useCallback, useEffect, useState } from 'react';
import type { ShellCallReview } from './callreview';

export interface ShellPrefs {
  get(): Promise<{ tray: boolean; startWithWindows: boolean }>;
  set(key: 'tray' | 'startWithWindows', value: boolean): Promise<{ tray: boolean; startWithWindows: boolean }>;
}

interface Copy {
  dir: string;
  last: string;
  calls: number;
  error: '' | 'away' | 'full' | 'failed';
  running: boolean;
  same_drive: boolean;
}
const when = (iso: string) => `${formatDay(toISODate(new Date(iso)))} at ${formatTime(clockOf(new Date(iso)))}`;

/** What the copy is doing, in one or two sentences. */
export function copyWords(c: Copy): string {
  const last = c.last ? `Last copied ${when(c.last)}.` : 'Nothing copied yet.';
  if (!c.dir) return 'Your recordings are only on this PC. Plug in a USB drive and pick it: new calls are then copied to it by themselves.';
  if (c.running) return `Copying to ${c.dir}…`;
  if (c.error === 'away') return `${c.dir} isn’t plugged in. ${last} It catches up when you plug it in.`;
  if (c.error === 'full') return `${c.dir} is full, so new calls aren’t being copied. ${last}`;
  if (c.error === 'failed') return `The last copy to ${c.dir} didn’t finish. It tries again within half an hour. ${last}`;
  return `${c.calls === 1 ? '1 call is' : `${c.calls} calls are`} copied to ${c.dir}. ${last}${c.same_drive ? ' That is on this PC too, so it won’t help if the PC dies. A USB drive is safer.' : ' Anyone holding the drive can open them, so keep it somewhere safe.'}`;
}

function RecordingsCopy({ shell }: { shell: ShellCallReview }) {
  const [copy, setCopy] = useState<Copy | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const load = useCallback(() => void shell.call('GET', '/api/fb/copy').then((r) => setCopy(r.ok ? (r.json as unknown as Copy) : null), () => setCopy(null)), [shell]);
  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]);
  if (!copy) return null;
  const pick = async () => {
    const r = await shell.pickCopy();
    if (r) setSaid(r.ok ? null : (r.json?.error ?? 'That folder didn’t work. Pick another one.'));
    load();
  };
  return (
    <div>
      <div className="fb-row">
        <Button onClick={() => void pick()}>{copy.dir ? 'Copy recordings somewhere else' : 'Copy my recordings to a USB drive'}</Button>
        {copy.dir ? <Button onClick={() => void shell.call('POST', '/api/fb/copy', { dir: '' }).then(load)}>Stop copying</Button> : null}
      </div>
      <p className="fb-muted fb-small" role="status" style={{ margin: '6px 0 0' }}>
        {said ?? copyWords(copy)}
      </p>
    </div>
  );
}

export function WindowsOptions({ prefs, openCallReview, callReview }: { prefs: ShellPrefs; openCallReview: () => Promise<void>; callReview: ShellCallReview }) {
  const [closed, setClosed] = useState(false);
  const [v, setV] = useState<{ tray: boolean; startWithWindows: boolean } | null>(null);
  useEffect(() => void prefs.get().then(setV), [prefs]);
  if (!v) return null;
  const put = (key: 'tray' | 'startWithWindows') => (on: boolean) => void prefs.set(key, on).then(setV);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 560 }}>
      <SwitchRow
        label="Keep Fieldbook in the tray"
        hint={v.tray ? 'On. Closing the window tucks Fieldbook next to the clock. Quit it from the tray icon.' : 'Off. Closing the window quits Fieldbook.'}
        on={v.tray}
        onChange={put('tray')}
      />
      <SwitchRow
        label="Start Fieldbook with Windows"
        hint={v.startWithWindows ? 'On. Fieldbook opens when you sign in to Windows.' : 'Off. You open Fieldbook yourself.'}
        on={v.startWithWindows}
        onChange={put('startWithWindows')}
      />
      <RecordingsCopy shell={callReview} />
      <div>
        <Button onClick={() => void openCallReview().then(() => setClosed(false), () => setClosed(true))}>Microphone and call sound setup</Button>
        <p className="fb-muted fb-small" role="status" style={{ margin: '6px 0 0' }}>
          {closed ? 'Call Review isn’t running. Open the Review page first, then try again.' : 'Opens Call Review’s own window, where your microphone and automatic recording are set.'}
        </p>
      </div>
    </div>
  );
}
