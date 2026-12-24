/**
 * More > Widgets and live card: the settings from the approved board, plus the
 * Phase 2b test buttons (one made-up stop, nothing real).
 */
import { Capacitor } from '@capacitor/core';
import { Button } from '@fieldbook/ui/components/Button';
import { SwitchRow } from '@fieldbook/ui/components/Switch';
import { useLock } from '@fieldbook/ui/lock';
import { useState } from 'react';
import { changeLive, FieldbookLive, type LiveStatus, type NextStop, useLiveSettings } from './live';

const MINUTE = 60_000;

/** Fictional, and always 46 minutes out, so the countdown has something to count. */
function testStop(): NextStop {
  const startsAt = Date.now() + 46 * MINUTE;
  return { name: 'Andrea Fuller', street: '908 Magnolia Ct', startsAt, leaveAt: startsAt - 18 * MINUTE, driveMin: 18, stopsAfter: 4 };
}

const SHOW = [
  ['route', 'My route'],
  ['knocking', 'Knocking'],
  ['virtual', 'Virtual calls'],
] as const;

type Said = { ok: boolean; text: string } | null;

export default function WidgetsPage() {
  const live = useLiveSettings();
  const pin = useLock().lock !== null;
  const native = Capacitor.isNativePlatform();
  const [said, setSaid] = useState<Said>(null);

  const run = async (what: () => Promise<LiveStatus>, done: string) => {
    try {
      const s = await what();
      setSaid(s.sharedFolder ? { ok: true, text: done } : { ok: false, text: "This install has no shared folder, so widgets can't show anything. The live card can still work." });
    } catch (e) {
      setSaid({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };

  const turn = (on: boolean) => {
    changeLive({ on });
    if (native && !on) void run(() => FieldbookLive.endCard(), 'The card is gone from the Lock Screen and the island.');
  };

  return (
    <>
      <section className="fb-card" style={{ padding: '4px 14px' }}>
        <SwitchRow
          label="Live card and Dynamic Island"
          hint={live.on ? 'On. iPhone turns these two on and off together.' : 'Off. Nothing shows on the Lock Screen or island.'}
          on={live.on}
          onChange={turn}
        />
      </section>
      <div className="fb-label">Show it during</div>
      <section className="fb-card" style={{ padding: '0 14px', opacity: live.on ? 1 : 0.5 }}>
        {SHOW.map(([key, label]) => (
          <SwitchRow key={key} label={label} hint={live[key] ? 'On' : 'Off'} on={live[key]} disabled={!live.on} onChange={(v) => changeLive({ [key]: v })} />
        ))}
      </section>
      <div className="fb-label">Privacy</div>
      <section className="fb-card" style={{ padding: '4px 14px' }}>
        <SwitchRow label="Hide names when locked" hint={pin ? 'Your PIN is on, so the widget and the card show times only: no names, no streets.' : 'Shows the time and street only'} on={pin || live.hideNames} disabled={pin} onChange={(hideNames) => changeLive({ hideNames })} />
      </section>
      <div className="fb-label">Test them</div>
      <section className="fb-card fb-stack">
        <p className="fb-muted fb-phone__small" style={{ margin: 0 }}>
          Uses a made-up stop. {native ? '' : 'Only works in the iPhone app, not in a browser.'}
        </p>
        <Button disabled={!native} onClick={() => run(() => FieldbookLive.save({ next: testStop(), hideNames: live.hideNames }), 'Sent. Add the Fieldbook "Next stop" widget to your Home Screen.')}>
          Fill the test widget
        </Button>
        <Button
          variant="action"
          disabled={!native || !live.on}
          onClick={() => run(() => FieldbookLive.startCard({ next: testStop(), hideNames: live.hideNames }), 'Started. Go to the Home Screen for the island, then lock the phone for the card.')}
        >
          Start the test card
        </Button>
        <Button disabled={!native} onClick={() => run(() => FieldbookLive.endCard(), 'The card is gone from the Lock Screen and the island.')}>
          End the test card
        </Button>
        {said ? (
          <div className={said.ok ? 'fb-result fb-result--ok' : 'fb-result fb-result--bad'} role="status">
            {said.text}
          </div>
        ) : null}
      </section>
    </>
  );
}
