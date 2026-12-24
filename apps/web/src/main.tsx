import { roadsService } from '@fieldbook/core/sync/roads';
import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { Start } from '@fieldbook/ui/online/Start';
import type { MoreItem } from '@fieldbook/ui/screens/PhoneMore';
import { connectShell } from '@fieldbook/ui/theme';
import { clockFromAddress } from '@fieldbook/ui/useNow';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { startOffline } from './offline';

// One layout is loaded, not both.
const PhoneApp = lazy(() => import('@fieldbook/ui/screens/PhoneApp').then((m) => ({ default: m.PhoneApp })));
const DesktopApp = lazy(() => import('@fieldbook/ui/screens/DesktopApp').then((m) => ({ default: m.DesktopApp })));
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
];

// Picked once, when it opens: turning a tablet or dragging a window edge must not throw away what he is typing.
const wide = matchMedia('(min-width: 960px)').matches;

// The browser's own bar takes the color of the app's top edge.
const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
const paintBar = () => void (bar.content = getComputedStyle(document.documentElement).getPropertyValue(wide ? '--fb-paper' : '--fb-surface').trim());
new MutationObserver(paintBar).observe(document.documentElement, { attributeFilter: ['data-theme'] });
connectShell(paintBar);

const fixedNow = clockFromAddress();
// A web page can't ask the US Census for an address, so new ones get their pin by hand. Driving times work.
const field = { find: null, roads: roadsService(import.meta.env as Record<string, string | undefined>), live: null };
const shared = { fixedNow, field, askEngine: () => import('@fieldbook/connector/ask') };

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Start env={import.meta.env} fixedNow={fixedNow}>
        {(who) => (wide ? <DesktopApp {...shared} {...who} moreItems={ITEMS} /> : <PhoneApp {...shared} {...who} phoneItems={ITEMS} />)}
      </Start>
    </Suspense>
  </StrictMode>,
);

if (import.meta.env.PROD) void startOffline();
