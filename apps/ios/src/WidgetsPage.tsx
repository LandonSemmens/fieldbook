/** More > Widgets and live card: what shows outside the app, what stays hidden, and a picture of each widget. */
import { Capacitor } from '@capacitor/core';
import { formatDay, toISODate } from '@fieldbook/core/dates';
import { Button } from '@fieldbook/ui/components/Button';
import { Icon } from '@fieldbook/ui/components/icons';
import { SwitchRow } from '@fieldbook/ui/components/Switch';
import { useLock } from '@fieldbook/ui/lock';
import type { CardKind, LiveCard } from '@fieldbook/ui/widgets/card';
import { useEffect, useState } from 'react';
import { changeLive, FieldbookLive, type LiveStatus, tryCard, useLiveSettings, useShown } from './live';
import WidgetPreviews, { WIDGET_COUNT } from './WidgetPreviews';
import './widgets.css';

const native = Capacitor.isNativePlatform();
const MIN = 60_000;

const SHOW = [
  ['route', 'My route', 'Next stop and when to leave'],
  ['knocking', 'Knocking', 'Doors, talked, booked'],
  ['virtual', 'Virtual calls', 'Countdown, then a timer'],
] as const;

/** Made-up people, with times close enough to watch one change. */
function madeUp(kind: CardKind): LiveCard {
  const now = Date.now();
  const base = { session: `try-${kind}-${now}`, stopId: 'none' };
  if (kind === 'knock') return { ...base, kind, staleAt: now + 2 * MIN, street: 'Laurel Ln', doors: 18, talked: 7, booked: 2, nextAt: now + 20 * MIN, leaveAt: now + 2 * MIN };
  if (kind === 'virtual') return { ...base, kind, staleAt: now + 2 * MIN, name: 'Chloe Barnes', ask: 'The new house', startsAt: now + 2 * MIN, endsAt: now + 42 * MIN, minutes: 40, canCall: false };
  return { ...base, kind, staleAt: now + 2 * MIN, name: 'Andrea Fuller', place: '908 Magnolia Ct', street: 'Magnolia Ct', startsAt: now + 20 * MIN, leaveAt: now + 2 * MIN, driveMin: 18, stopsAfter: 4 };
}

type Said = { ok: boolean; text: string } | null;

export default function WidgetsPage() {
  const live = useLiveSettings();
  const shown = useShown();
  const pin = useLock().lock !== null;
  const [status, setStatus] = useState<LiveStatus | null>(null);
  const [all, setAll] = useState(false);
  const [said, setSaid] = useState<Said>(null);

  // Again when he comes back: he may have been in iPhone Settings.
  useEffect(() => {
    if (!native) return;
    const look = () => void FieldbookLive.status().then(setStatus, () => {});
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);

  const run = async (what: () => Promise<LiveStatus>, done: string) => {
    try {
      setStatus(await what());
      setSaid({ ok: true, text: done });
    } catch (e) {
      setSaid({ ok: false, text: e instanceof Error ? e.message : String(e) });
    }
  };
  const until = status?.signedUntil ?? null;

  return (
    <>
      {status && !status.sharedFolder ? <p className="fb-result fb-result--bad">This install has no shared folder, so widgets stay blank. The live card still works. Installing Fieldbook again in SideStore fixes it.</p> : null}
      <section className="fb-card" style={{ padding: '4px 14px' }}>
        <SwitchRow
          label="Live card and Dynamic Island"
          hint={live.on ? 'On. iPhone turns these two on and off together.' : 'Off. Nothing shows on the Lock Screen or island.'}
          on={live.on}
          onChange={(on) => changeLive({ on })}
        />
      </section>
      {live.on && status && !status.allowed ? <p className="fb-result fb-result--bad">iPhone is blocking both. Turn on Live Activities in iPhone Settings, Apps, Fieldbook.</p> : null}
      <div className="fb-label">Show it during</div>
      <section className="fb-card" style={{ padding: '0 14px', opacity: live.on ? 1 : 0.5 }}>
        {SHOW.map(([key, label, hint]) => (
          <SwitchRow key={key} label={label} hint={hint} on={live[key]} disabled={!live.on} onChange={(v) => changeLive({ [key]: v })} />
        ))}
      </section>
      <div className="fb-label">Privacy</div>
      <section className="fb-card" style={{ padding: '4px 14px' }}>
        <SwitchRow
          label="Hide names when locked"
          hint={pin ? 'Your PIN is on, so widgets and the live card show times and counts only.' : live.hideNames ? 'Widgets leave out names and streets. The live card shows the street.' : 'Anyone who picks up this phone can read names on it.'}
          on={pin || live.hideNames}
          disabled={pin}
          onChange={(hideNames) => changeLive({ hideNames })}
        />
      </section>
      <p className="fb-muted fb-phone__small wp-how">
        iPhone can’t change a Home Screen widget the moment it locks, so hidden means hidden on an open phone too.
      </p>

      <div className="fb-label">Widgets</div>
      <div className="fb-menu">
        <button type="button" className="fb-menu__row" aria-expanded={all} onClick={() => setAll(!all)}>
          <span>
            <span className="fb-menu__label">{all ? 'Hide the pictures' : `See all ${WIDGET_COUNT} widgets`}</span>
            <span className="fb-muted fb-menu__hint">{all ? 'What each one shows right now' : 'What each one shows right now, and how to add it'}</span>
          </span>
          <span style={{ transform: all ? 'rotate(90deg)' : undefined }}>
            <Icon name="chevron" />
          </span>
        </button>
      </div>
      {all ? shown ? <WidgetPreviews snapshot={shown} now={shown.savedAt} signedUntil={until} /> : <p className="fb-muted">Loading…</p> : null}

      <div className="fb-label">SideStore</div>
      <section className="fb-card fb-stack">
        <p style={{ margin: 0 }}>{until ? until > Date.now() ? `Fieldbook opens until ${formatDay(toISODate(new Date(until)))}. Refresh it in SideStore before then.` : 'You refreshed since this was installed, but only SideStore knows the new date.' : 'The iPhone app counts the days until its next refresh.'}</p>
        <Button disabled={!native} onClick={() => run(() => FieldbookLive.refreshed(), 'Counting 7 days from now.')}>
          I refreshed it just now
        </Button>
        <p className="fb-muted fb-phone__small" style={{ margin: 0 }}>
          SideStore doesn’t tell Fieldbook when it refreshes, so tap this each time.
        </p>
      </section>

      <div className="fb-label">Try the live card</div>
      <section className="fb-card fb-stack">
        <p className="fb-muted fb-phone__small" style={{ margin: 0 }}>
          Made-up people. Each one changes by itself after 2 minutes. {native ? '' : 'Only works in the iPhone app.'}
        </p>
        {SHOW.map(([key, label]) => (
          <Button key={key} disabled={!native || !live.on} onClick={() => run(() => tryCard(madeUp(key === 'knocking' ? 'knock' : key)), 'It’s up. Go to the Home Screen for the island, then lock the phone for the card.')}>
            {label}
          </Button>
        ))}
        <Button disabled={!native} onClick={() => run(() => tryCard(null), 'The made-up card is gone.')}>
          Take it down
        </Button>
      </section>
      {said ? (
        <div className={said.ok ? 'fb-result fb-result--ok' : 'fb-result fb-result--bad'} role="status">
          {said.text}
        </div>
      ) : null}
    </>
  );
}
