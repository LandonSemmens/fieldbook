/** What stands between opening the app and the screens: removed agents, the first-time steps, and tonight's backup. */
import type { TeamApi } from '@fieldbook/core/team';
import { lazy, type ReactNode, Suspense, useEffect } from 'react';
import { Icon } from '../components/icons';
import type { AppData } from '../data';
import { nightlyBackup } from '../device';
import { useSettings } from '../settings';
import { TeamProvider, useTeam } from './context';
import { type PageProps, textsReady } from './pages';
import './team.css';

const FirstTime = lazy(() => import('./Walkthrough').then((m) => ({ default: m.FirstTime })));
const RemovedScreen = lazy(() => import('./Walkthrough').then((m) => ({ default: m.RemovedScreen })));

export function TeamGate({ api, children, ...p }: PageProps & { api: TeamApi | null; children: ReactNode }) {
  return (
    <TeamProvider api={api}>
      <Gate {...p}>{children}</Gate>
    </TeamProvider>
  );
}

function Gate({ children, ...p }: PageProps & { children: ReactNode }) {
  const { api, me } = useTeam();
  const mine = p.data.profiles[0];
  const { live, device } = p;
  const place = device.backups;
  // Made-up people are never written to his disk by themselves.
  const nightly = place !== null && api !== null && !api.demo;
  useEffect(() => {
    if (!nightly) return;
    const go = () => void nightlyBackup(place!, live.tables, live.now()).catch(() => {});
    const soon = setTimeout(go, 5_000);
    const later = setInterval(go, 30 * 60_000);
    return () => {
      clearTimeout(soon);
      clearInterval(later);
    };
  }, [nightly, place, live]);

  if (me?.status === 'removed' || mine?.status === 'removed')
    return (
      <Suspense fallback={null}>
        <RemovedScreen />
      </Suspense>
    );
  if (api && mine && !mine.welcome_done_at)
    return (
      <Suspense fallback={null}>
        <FirstTime {...p} />
      </Suspense>
    );
  return children;
}

/** From 4 pm, while there are texts to send for tomorrow. */
export function TextsLine({ data, now, onOpen }: { data: AppData; now: Date; onOpen: () => void }) {
  const { settings } = useSettings();
  const ready = now.getHours() >= 16 ? textsReady(data, settings, now) : null;
  if (!ready) return null;
  return (
    <button type="button" className="fb-line" onClick={onOpen}>
      <span className="fb-line__icon">
        <Icon name="send" />
      </span>
      <span className="fb-line__main">
        <span className="fb-line__name">
          {ready} {ready === 1 ? 'text' : 'texts'} ready for tomorrow
        </span>
        <span className="fb-muted fb-line__sub">Confirm the visits before the day starts</span>
      </span>
      <span className="fb-muted" style={{ display: 'flex' }}>
        <Icon name="chevron" />
      </span>
    </button>
  );
}
