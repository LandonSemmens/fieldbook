import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { Capacitor } from '@capacitor/core';
import { Start } from '@fieldbook/ui/online/Start';
import { PhoneApp } from '@fieldbook/ui/screens/PhoneApp';
import type { MoreItem } from '@fieldbook/ui/screens/PhoneMore';
import { connectShell } from '@fieldbook/ui/theme';
import { clockFromAddress } from '@fieldbook/ui/useNow';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { phoneCallers } from './callers';
import { phoneDevice } from './device';
import { FieldbookLive } from './live';
import { phoneField } from './field';
import { markBundleHealthy } from './ota';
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
  { id: 'reminders', label: 'Reminders', hint: 'Calls, virtuals and check-ins', icon: 'bell' },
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
if (native) connectShell((theme) => void FieldbookLive.setTheme({ theme }).catch(() => {}));

const fixedNow = native ? undefined : clockFromAddress();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Start env={import.meta.env} device={native ? phoneDevice : undefined} fixedNow={fixedNow}>
      {(who) => <PhoneApp {...who} fixedNow={fixedNow} phoneItems={PHONE_ITEMS} sheetBridge={native ? phoneSheets : undefined} reminders={native ? phoneReminders : undefined} groupMe={native ? phoneGroupMe : null} field={phoneField} opens={phoneOpens} callers={phoneCallers} askEngine={() => import('@fieldbook/connector/ask')} />}
    </Start>
  </StrictMode>,
);
