// The Windows app's own two options. Both start OFF; each is his to turn on (electron/main.cjs keeps them).
import { SwitchRow } from '@fieldbook/ui/components/Switch';
import { Button } from '@fieldbook/ui/components/Button';
import { useEffect, useState } from 'react';

export interface ShellPrefs {
  get(): Promise<{ tray: boolean; startWithWindows: boolean }>;
  set(key: 'tray' | 'startWithWindows', value: boolean): Promise<{ tray: boolean; startWithWindows: boolean }>;
}

export function WindowsOptions({ prefs, openCallReview }: { prefs: ShellPrefs; openCallReview: () => Promise<void> }) {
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
      <div>
        <Button onClick={() => void openCallReview().then(() => setClosed(false), () => setClosed(true))}>Microphone and call sound setup</Button>
        <p className="fb-muted fb-small" role="status" style={{ margin: '6px 0 0' }}>
          {closed ? 'Call Review isn’t running. Open the Review page first, then try again.' : 'Opens Call Review’s own window, where your microphone and automatic recording are set.'}
        </p>
      </div>
    </div>
  );
}
