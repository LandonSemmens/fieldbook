import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { demoStart } from '@fieldbook/ui/demo';
import type { MoreItem } from '@fieldbook/ui/screens/PhoneMore';
import { connectShell } from '@fieldbook/ui/theme';
import { clockFromAddress } from '@fieldbook/ui/useNow';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { startOffline } from './offline';

// One layout is loaded, not both.
const PhoneApp = lazy(() => import('@fieldbook/ui/screens/PhoneApp').then((m) => ({ default: m.PhoneApp })));
const DesktopApp = lazy(() => import('@fieldbook/ui/screens/DesktopApp').then((m) => ({ default: m.DesktopApp })));
const SignIn = lazy(() => import('@fieldbook/ui/online/SignIn'));
const WebPage = lazy(() => import('./WebPage'));

const loading = <div className="fb-muted">Loading…</div>;
const ITEMS: MoreItem[] = [
  {
    id: 'web',
    label: 'About the web version',
    hint: 'What it can’t do, and adding it to a home screen',
    icon: 'globe',
    render: () => (
      <Suspense fallback={loading}>
        <WebPage />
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

// Picked once, when it opens: turning a tablet or dragging a window edge must not throw away what he is typing.
const wide = matchMedia('(min-width: 960px)').matches;

// The browser's own bar takes the color of the app's top edge.
const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
const paintBar = () => void (bar.content = getComputedStyle(document.documentElement).getPropertyValue(wide ? '--fb-paper' : '--fb-surface').trim());
new MutationObserver(paintBar).observe(document.documentElement, { attributeFilter: ['data-theme'] });
connectShell(paintBar);

// Fictional demo data only. The local PowerSync database replaces it once sync is set up.
const fixedNow = clockFromAddress();
const { data, team } = demoStart(fixedNow);
const shared = { initial: data, team, fixedNow, askEngine: () => import('@fieldbook/connector/ask') };

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>{wide ? <DesktopApp {...shared} moreItems={ITEMS} /> : <PhoneApp {...shared} phoneItems={ITEMS} />}</Suspense>
  </StrictMode>,
);

if (import.meta.env.PROD) void startOffline();
