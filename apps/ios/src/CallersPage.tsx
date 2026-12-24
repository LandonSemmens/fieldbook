/** More > Who's calling: names on the phone's own ringing screen. */
import { Capacitor } from '@capacitor/core';
import { Button } from '@fieldbook/ui/components/Button';
import { SwitchRow } from '@fieldbook/ui/components/Switch';
import type { CallerStatus } from '@fieldbook/ui/callers/feed';
import { useLock } from '@fieldbook/ui/lock';
import { useState } from 'react';
import { changeCallers, openCallerSettings, useCallers } from './callers';
import './callers.css';

const native = Capacitor.isNativePlatform();
const WHERE = 'Settings, Apps, Phone, Call Blocking & Identification';

/** What stands in the way, or that nothing does. */
function word(status: CallerStatus | null, count: number): { ok: boolean; text: string } | null {
  if (!status) return null;
  if (!status.installed) return { ok: false, text: 'This install left out the part that names callers. Install Fieldbook again in SideStore and keep its app extensions.' };
  if (!status.sharedFolder) return { ok: false, text: 'This install has no shared folder, so iPhone can’t read the names. Installing Fieldbook again in SideStore fixes it.' };
  if (status.problem) return { ok: false, text: `iPhone didn’t take the list. Fieldbook tries again the next time you open it. iPhone said: ${status.problem}` };
  if (status.iphone === 'off') return { ok: false, text: 'One switch to go: iPhone’s own, below.' };
  if (!status.loaded) return null;
  return { ok: true, text: count === 1 ? 'On. iPhone knows 1 number.' : `On. iPhone knows ${count.toLocaleString('en-US')} numbers.` };
}

export default function CallersPage() {
  const { choices, status, count } = useCallers();
  const pin = useLock().lock !== null;
  const [failed, setFailed] = useState(false);
  const { on } = choices;
  const names = !pin || choices.namesWithPin;
  const said = on ? word(status, count) : null;

  return (
    <>
      <section className="fb-card" style={{ padding: '4px 14px' }}>
        <SwitchRow
          label="Show who’s calling"
          hint={on ? (names ? 'A name and one word, such as Client, Lead or Do not call.' : 'It says “Fieldbook contact” and nothing else.') : 'Off. iPhone has no names from Fieldbook.'}
          on={on}
          onChange={(v) => changeCallers({ on: v })}
        />
        {on && pin ? (
          <SwitchRow
            label="Names with a PIN on"
            hint={choices.namesWithPin ? 'Names show, even though Fieldbook has a PIN.' : 'You have a PIN, so callers show as “Fieldbook contact”.'}
            on={choices.namesWithPin}
            onChange={(namesWithPin) => changeCallers({ namesWithPin })}
          />
        ) : null}
      </section>
      <p className="fb-muted fb-phone__small cp-note">When the phone rings, this shows on a locked screen too. Anyone near it can read it.</p>
      {said ? (
        <div className={said.ok ? 'fb-result fb-result--ok' : 'fb-result fb-result--bad'} role="status">
          {said.text}
        </div>
      ) : null}
      {on && !native ? <p className="fb-muted">{count.toLocaleString('en-US')} numbers are ready. Only the iPhone app can hand them over.</p> : null}

      {on && status?.iphone !== 'on' ? (
        <>
          <div className="fb-label">Turn it on in iPhone Settings</div>
          <section className="fb-card fb-stack">
            <ol className="cp-steps">
              <li>Open {WHERE}. On iOS 17 or older, Phone is in the main list.</li>
              <li>Turn on Fieldbook.</li>
              <li>Come back here. This page says when it works.</li>
            </ol>
            <Button variant="primary" disabled={!native} onClick={() => openCallerSettings().then(() => setFailed(false), () => setFailed(true))}>
              Open iPhone Settings
            </Button>
            {failed ? (
              <p style={{ margin: 0 }} role="status">
                iPhone didn’t open it. Go there yourself: {WHERE}.
              </p>
            ) : null}
          </section>
        </>
      ) : null}

      <div className="fb-label">Good to know</div>
      <ul className="fb-muted cp-know">
        <li>If someone is in your own Contacts, iPhone shows that name instead.</li>
        <li>Fieldbook never blocks a call, and never learns who called.</li>
        <li>Notes and addresses are never part of it.</li>
        <li>Signing out takes every name off this phone.</li>
      </ul>
    </>
  );
}
