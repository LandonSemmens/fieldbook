import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { Capacitor } from '@capacitor/core';
import { connectSheetFile } from '@fieldbook/ui/calls/printer';
import { Start } from '@fieldbook/ui/online/Start';
import { PhoneApp } from '@fieldbook/ui/screens/PhoneApp';
import type { MoreItem } from '@fieldbook/ui/screens/PhoneMore';
import { connectShell } from '@fieldbook/ui/theme';
import { clockFromAddress } from '@fieldbook/ui/useNow';
import { lazy, StrictMode, Suspense } from 'react';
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

const loading = <div className="fb-muted">Loading…</div>;
const PHONE_ITEMS: MoreItem[] = [
  {
    id: 'widgets',
    label: 'Widgets and live card',
    hint: 'Lock Screen and Dynamic Island',
    icon: 'widgets',
    render: () => (
      <Suspense fallback={loading}>
        <WidgetsPage />
      </Suspense>
    ),
  },
  {
    id: 'callers',
    label: 'Who’s calling',
    hint: 'A name when they call you',
    icon: 'phone',
    render: () => (
      <Suspense fallback={loading}>
        <CallersPage />
      </Suspense>
    ),
  },
  {
    id: 'updates',
    label: 'App updates',
    hint: updateHint(),
    icon: 'check',
    render: () => <UpdatesPage />,
  },
  {
    id: 'tests',
    label: 'Device tests',
    hint: 'Reminders and Apple Intelligence',
    icon: 'check',
    render: () => (
      <Suspense fallback={loading}>
        <DeviceTests />
      </Suspense>
    ),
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
