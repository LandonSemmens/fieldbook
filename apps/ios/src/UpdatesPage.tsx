/** More, App updates: what is running, and what the last look found. It all happens by itself; the button is for not waiting. */
import { clockOf, formatDay, formatTime, toISODate } from '@fieldbook/core/dates';
import { Button } from '@fieldbook/ui/components/Button';
import { useEffect, useState } from 'react';
import type { UpdateState } from './autoUpdate';
import { signedUntilNow, soon } from './expiry';
import { canUpdate, currentVersion, updates } from './ota';

const WORDS: Record<UpdateState, string> = {
  'up-to-date': 'You have the newest version.',
  ready: 'A new version is downloaded. Close Fieldbook all the way and open it again to use it now, or just carry on: it switches by itself the next time it opens.',
  'needs-new-ipa': 'There is a new version, and this one has to come through SideStore: install the new Fieldbook.ipa over this one. Your clients stay.',
  'did-not-start': 'The newest version didn’t start on this phone, so Fieldbook went back to the one you had. Tell Claude. “Check now” tries it again.',
};
export const updateHint = (): string => (updates.state() === 'needs-new-ipa' ? 'A new one is waiting for SideStore' : updates.state() === 'did-not-start' ? 'The newest one didn’t start' : 'They install by themselves');

export default function UpdatesPage() {
  const [version, setVersion] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void currentVersion().then(setVersion, () => {}), []);
  if (!canUpdate) return <p className="fb-muted">Updates only install by themselves in the iPhone app.</p>;
  const state = updates.state();
  const until = signedUntilNow();
  const check = async () => {
    setBusy(true);
    setSaid('Checking…');
    try {
      setSaid(WORDS[await updates.check(true)]);
    } catch (e) {
      // The phone's own words, so a failure can be found and not guessed at.
      const why = e instanceof Error ? e.message : '';
      setSaid(navigator.onLine ? `The update didn’t come through.${why ? ` The phone said: ${why}` : ''} You can install the new Fieldbook.ipa over this one instead.` : 'No signal. Try again when you have one.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="fb-card fb-stack">
      <p style={{ margin: 0 }}>Fieldbook looks for a new version when you open it, downloads it quietly, and switches to it the next time it opens. Never in the middle of a call.</p>
      <p role="status" style={{ margin: 0 }}>
        {said ?? (state ? WORDS[state] : 'It hasn’t looked yet.')}
      </p>
      <Button disabled={busy} onClick={() => void check()}>
        Check now
      </Button>
      {until ? (
        <p style={{ margin: 0 }} className={soon(until, new Date()) ? 'fb-result fb-result--bad' : undefined}>
          Refresh Fieldbook in SideStore by {formatDay(toISODate(new Date(until)))} at {formatTime(clockOf(new Date(until)))}, or it stops opening. You get a reminder the evening before.
        </p>
      ) : null}
      {version ? <span className="fb-muted fb-small">Running {version}</span> : null}
    </section>
  );
}
