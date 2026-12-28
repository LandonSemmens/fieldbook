import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { Capacitor } from '@capacitor/core';
import { connectSheetFile } from '@fieldbook/ui/calls/printer';
import { Start } from '@fieldbook/ui/online/Start';
import { PhoneApp } from '@fieldbook/ui/screens/PhoneApp';
import type { MoreItem } from '@fieldbook/ui/screens/PhoneMore';
import { connectShell } from '@fieldbook/ui/theme';
import { clockFromAddress } from '@fieldbook/ui/useNow';
import { Button } from '@fieldbook/ui/components/Button';
import { Segments } from '@fieldbook/ui/components/Segments';
import { lazy, StrictMode, Suspense, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { phoneCallers } from './callers';
import { LocalNotifications } from '@capacitor/local-notifications';
import { phoneDevice } from './device';
import { watchExpiry } from './expiry';
import { FieldbookLive } from './live';
import { phoneField } from './field';
import { canUpdate, keepUpdated, markBundleHealthy, updates } from './ota';
import UpdatesPage, { updateHint } from './UpdatesPage';
import { phoneGroupMe } from './groupme';
import { phoneOpens } from './opens';
import { phoneReminders } from './reminders';
import { phoneSheets } from './sheets';

// Loaded only when opened: keeps the test code out of the first screen.
const DeviceTests = lazy(() => import('./DeviceTests'));
const WidgetsPage = lazy(() => import('./WidgetsPage'));
const CallersPage = lazy(() => import('./CallersPage'));

/** Both need the iPhone's own extensions, which only an install through SideStore has. LiveContainer can't run them. */
function Outside() {
  const [show, setShow] = useState<'widgets' | 'callers'>('widgets');
  return (
    <>
      <p className="fb-muted fb-phone__small" style={{ margin: 0 }}>These only work when Fieldbook is installed with SideStore. Opened inside LiveContainer, nothing shows.</p>
      <Segments label="Which one" value={show} onChange={setShow} options={[{ id: 'widgets', label: 'Widgets' }, { id: 'callers', label: 'Who’s calling' }]} />
      <Suspense fallback={loading}>{show === 'widgets' ? <WidgetsPage /> : <CallersPage />}</Suspense>
    </>
  );
}
/** The newest version, and under it the checks for when something on this phone seems off. */
function Updates() {
  const [tests, setTests] = useState(false);
  return (
    <>
      <UpdatesPage />
      <Button style={{ alignSelf: 'flex-start' }} aria-expanded={tests} onClick={() => setTests(!tests)}>
        {tests ? 'Close' : 'Test this phone'}
      </Button>
      {tests ? <Suspense fallback={loading}><DeviceTests /></Suspense> : null}
    </>
  );
}

const loading = <div className="fb-muted">Loading…</div>;
const PHONE_ITEMS: MoreItem[] = [
  {
    id: 'widgets',
    label: 'Widgets and caller names',
    hint: 'Not when opened in LiveContainer',
    icon: 'widgets',
    render: () => <Outside />,
  },
  {
    id: 'updates',
    label: 'App updates',
    hint: updateHint(),
    icon: 'check',
    render: () => <Updates />,
  },
];

// In a desktop browser, ?frame adds the iPhone 17's status-bar and home-bar space,
// so the layout can be checked at 402 x 874 the way it sits on the phone.
const native = Capacitor.isNativePlatform();
if (!native && new URLSearchParams(location.search).has('frame')) {
  document.documentElement.style.setProperty('--fb-safe-top', '50px');
  document.documentElement.style.setProperty('--fb-safe-bottom', '34px');
}

void markBundleHealthy();
if (native) connectSheetFile((name, text) => phoneDevice(false).giveFile(name, text, 'application/pdf'));
if (native) connectShell((theme) => void FieldbookLive.setTheme({ theme }).catch(() => {}));

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const fixedNow = native ? undefined : clockFromAddress();

// A version downloaded earlier is switched to here, before anything is on the screen. If the phone hasn't switched
// after a moment, the app opens as it is: an update never stands between him and his day.
if (canUpdate && (await Promise.race([updates.useWaiting(), wait(4000).then(() => false)]))) await wait(4000);
keepUpdated();
if (native)
  watchExpiry({
    status: () => FieldbookLive.status(),
    async allowed(ask) {
      const { display } = await LocalNotifications.checkPermissions();
      return display === 'granted' || (ask && display !== 'denied' && (await LocalNotifications.requestPermissions()).display === 'granted');
    },
    cancel: (ids) => LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) }),
    schedule: async (items) => void (await LocalNotifications.schedule({ notifications: items.map((n) => ({ id: n.id, title: n.title, body: n.body, schedule: { at: n.at, allowWhileIdle: true } })) })),
  });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Start env={import.meta.env} device={native ? phoneDevice : undefined} fixedNow={fixedNow}>
      {(who) => <PhoneApp {...who} fixedNow={fixedNow} phoneItems={PHONE_ITEMS} sheetBridge={native ? phoneSheets : undefined} reminders={native ? phoneReminders : undefined} groupMe={native ? phoneGroupMe : null} field={phoneField} opens={phoneOpens} callers={phoneCallers} askEngine={() => import('@fieldbook/connector/ask')} />}
    </Start>
  </StrictMode>,
);
