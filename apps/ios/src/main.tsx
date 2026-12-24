import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { Capacitor } from '@capacitor/core';
import { demoStart } from '@fieldbook/ui/demo';
import { PhoneApp } from '@fieldbook/ui/screens/PhoneApp';
import type { MoreItem } from '@fieldbook/ui/screens/PhoneMore';
import { connectShell } from '@fieldbook/ui/theme';
import { clockFromAddress } from '@fieldbook/ui/useNow';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { phoneDevice } from './device';
import { FieldbookLive } from './live';
import { markBundleHealthy } from './ota';
import { phoneGroupMe } from './groupme';
import { phoneReminders } from './reminders';
import { phoneSheets } from './sheets';

// Loaded only when opened: keeps supabase-js and the test code out of the first screen.
const DeviceTests = lazy(() => import('./DeviceTests'));
const SignIn = lazy(() => import('@fieldbook/ui/online/SignIn'));
const WidgetsPage = lazy(() => import('./WidgetsPage'));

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
  { id: 'reminders', label: 'Reminders', hint: 'Calls, virtuals and check-ins', icon: 'bell' },
  { id: 'sync', label: 'Sync', hint: 'Comes with sign in', icon: 'sync' },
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
  {
    id: 'signin',
    label: 'Sign in',
    hint: 'Email code, for sync',
    icon: 'leads',
    render: () => (
      <Suspense fallback={loading}>
        <SignIn env={import.meta.env} />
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

// Fictional demo data only. The local PowerSync database replaces it once sync is set up.
const fixedNow = native ? undefined : clockFromAddress();
const { data, team } = demoStart(fixedNow);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PhoneApp initial={data} team={team} device={native ? phoneDevice(team.demo) : undefined} fixedNow={fixedNow} phoneItems={PHONE_ITEMS} sheetBridge={native ? phoneSheets : undefined} reminders={native ? phoneReminders : undefined} groupMe={native ? phoneGroupMe : null} askEngine={() => import('@fieldbook/connector/ask')} />
  </StrictMode>,
);
