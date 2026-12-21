import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { Capacitor } from '@capacitor/core';
import { toISODate } from '@fieldbook/core/dates';
import { buildSeed } from '@fieldbook/core/seed';
import { type MoreItem, PhoneApp } from '@fieldbook/ui/screens/PhoneApp';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { markBundleHealthy } from './ota';

// Loaded only when opened: keeps supabase-js and the test code out of the first screen.
const DeviceTests = lazy(() => import('./DeviceTests'));
const SignIn = lazy(() => import('./SignIn'));

const loading = <div className="fb-muted">Loading…</div>;
const MORE: MoreItem[] = [
  {
    id: 'tests',
    label: 'Device tests',
    hint: 'Reminders and Apple Intelligence',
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
    render: () => (
      <Suspense fallback={loading}>
        <SignIn />
      </Suspense>
    ),
  },
];

// In a desktop browser, ?frame adds the iPhone 17's status-bar and home-bar space,
// so the layout can be checked at 402 x 874 the way it sits on the phone.
if (!Capacitor.isNativePlatform() && new URLSearchParams(location.search).has('frame')) {
  document.documentElement.style.setProperty('--fb-safe-top', '50px');
  document.documentElement.style.setProperty('--fb-safe-bottom', '34px');
}

void markBundleHealthy();

// Phase 2: fictional demo data only. The local PowerSync database replaces it once sync is set up.
const now = new Date();
const data = buildSeed(toISODate(now));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PhoneApp data={data} now={now} moreItems={MORE} />
  </StrictMode>,
);
