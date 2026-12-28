/**
 * The Phase 5c pages as rows, so the phone and the PC show the same
 * ones: work and team in More, device in Settings. Each page loads when it is first opened.
 */
import { confirmList } from '@fieldbook/core/confirm';
import { addDays, toISODate } from '@fieldbook/core/dates';
import type { Settings } from '@fieldbook/core/settings';
import { type ComponentType, lazy, type ReactNode, Suspense } from 'react';
import { type AppData, myName } from '../data';
import type { DeviceBridge } from '../device';
import type { LiveData } from '../live';
import { SYNC_PAGE } from '../online/context';
import type { MoreItem } from '../screens/PhoneMore';
import { WithChoices } from '../screens/SettingsPage';

export interface PageProps {
  data: AppData;
  now: Date;
  live: LiveData;
  device: DeviceBridge;
  layout: 'phone' | 'desktop';
}

const page = (load: () => Promise<{ default: ComponentType<PageProps> }>) => {
  const Page = lazy(load);
  return (props: PageProps): ReactNode => (
    <Suspense fallback={<p className="fb-muted">Opening…</p>}>
      <Page {...props} />
    </Suspense>
  );
};
const texts = page(() => import('./TextsPage'));
const best = page(() => import('./BestTimesPage'));
const numbers = page(() => import('./TeamPage'));
const admin = page(() => import('./AdminPage'));
const security = page(() => import('./SecurityPage'));
const backup = page(() => import('./BackupPage'));
const sync = page(() => import('../online/SyncPage'));
const you = page(() => import('./YouPage'));
const start = page(() => import('./Walkthrough').then((m) => ({ default: m.WalkthroughAgain })));

/** How many texts are waiting for tomorrow, or null when he has them off. */
export function textsReady(data: AppData, settings: Settings, now: Date): number | null {
  if (!settings.confirm.on) return null;
  const today = toISODate(now);
  return confirmList(data.appointments, data.leads, settings.confirm, myName(data), today, addDays(today, 1)).ready.length;
}

export const TEXTS_PAGE = 'texts';

export function teamPages(p: PageProps & { settings: Settings; hasTeam: boolean }): { work: MoreItem[]; team: MoreItem[]; device: MoreItem[] } {
  const isAdmin = p.data.profiles[0]?.role === 'admin';
  const ready = textsReady(p.data, p.settings, p.now);
  const item = (id: string, icon: MoreItem['icon'], label: string, hint: string, sub: string, render: (p: PageProps) => ReactNode): MoreItem => ({ id, icon, label, hint, sub, render: () => render(p) });
  return {
    work: [
      item(TEXTS_PAGE, 'send', 'Texts for tomorrow', ready === null ? 'Off' : ready ? `${ready} ready to send` : 'No visits to confirm', 'Opens your own Messages app with the words filled in. You press send.', (q) => (
        <WithChoices label="Change what it says" group="confirm" data={q.data} now={q.now} live={q.live} layout={q.layout}>
          {texts(q)}
        </WithChoices>
      )),
      item('best', 'clock', 'Best times', 'Which days and times end in a sale', 'What happened at your visits over the last year', best),
    ],
    team: p.hasTeam
      ? [
          item('numbers', 'team', 'Numbers and goals', 'Your week, your goals and the scoreboard', 'What you did, and what is left this week', numbers),
          ...(isAdmin ? [item('admin', 'key', 'Admin', 'Agents, invites and team rules', 'Only you see this page. It never shows another agent’s clients.', admin)] : []),
        ]
      : [],
    device: [
      item(SYNC_PAGE, 'sync', 'Sync and account', 'What’s saved and what’s waiting', 'Where your changes are', sync),
      ...(p.hasTeam ? [item('you', 'leads', 'You', 'The name on your sheet and in your scripts', 'Your name', you)] : []),
      item('lock', 'lock', 'Lock and devices', 'PIN, auto-lock and a lost phone', 'Keep people out of Fieldbook on this device', security),
      item('backup', 'folder', 'Backup and spreadsheet', 'Your own copies of your own clients', 'Only your data, saved where you choose', backup),
      ...(p.hasTeam ? [item('start', 'check', 'Getting started', 'The first-time steps again', 'Go through any step again. Nothing is reset.', start)] : []),
    ],
  };
}
