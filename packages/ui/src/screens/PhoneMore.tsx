import { lazy, type ReactNode, Suspense, useState } from 'react';
import { PrintPage } from '../calls/PrintPage';
import { ScriptsPage } from '../calls/ScriptsPage';
import { AskAi } from './AskAi';
import { GroupMePage } from './GroupMePage';
import { Icon, type IconName } from '../components/icons';
import { GROUP_WORDS, type GroupId } from '@fieldbook/core/settings';
import { SheetFrame } from '../sheet/Frame';
import { SettingsGroupPage, SettingsIndex } from './SettingsPage';
import type { AppData } from '../data';
import type { DeviceBridge } from '../device';
import { useSettings } from '../settings';
import { teamPages } from '../team/pages';
import type { LiveData } from '../live';
import type { SheetBridge } from '../sheet/bridge';
import { AI_SUB, AiChanges } from './AiChanges';
import { SyncedCalls } from '../review/PhoneReview';
import { PhoneScreen } from './PhoneScreen';

// Opened now and then, so it stays out of the first screen.
const DaySheets = lazy(() => import('../sheet/DaySheets').then((m) => ({ default: m.DaySheets })));

export interface MoreItem {
  id: string;
  label: string;
  hint: string;
  icon: IconName;
  /** Under the title once it's open. The hint, when left out. */
  sub?: string;
  /** The page shown when the row is tapped. Left out: not built yet, and the row says so. */
  render?: () => ReactNode;
}

const PHOTOS = 'photos';
const WORK = (data: AppData, now: Date, live: LiveData, bridge: SheetBridge): MoreItem[] => [
  { id: 'review', label: 'Call Review', hint: 'From your PC', icon: 'review', sub: 'The calls your PC recorded, written out. The audio stays on the PC.', render: () => <SyncedCalls data={data} now={now} live={live} /> },
  {
    id: 'scripts',
    label: 'Call scripts',
    hint: 'What to say on a call',
    icon: 'scripts',
    render: () => <ScriptsPage data={data} now={now} update={live.update} layout="phone" />,
  },
  { id: 'groupme', label: 'GroupMe', hint: 'The messages for your team chat', icon: 'chat', render: () => <GroupMePage data={data} now={now} /> },
  { id: 'ask', label: 'Ask AI', hint: 'Say what to change, an AI app does it', icon: 'sparkle', sub: 'You say what you want. Claude, Gemini or ChatGPT works it out. You check it, then save.', render: () => <AskAi data={data} now={now} live={live} bridge={bridge} layout="phone" /> },
  { id: PHOTOS, label: 'Day sheet photos', hint: 'Read your paper sheet', icon: 'camera', render: () => null },
  { id: 'print', label: 'Print or share a sheet', hint: 'Make a PDF of any day', icon: 'print', render: () => <PrintPage data={data} now={now} layout="phone" /> },
  { id: 'ai', label: 'AI changes', hint: 'What your AI apps changed', icon: 'sparkle', sub: AI_SUB, render: () => <AiChanges rows={data.ai_changes} now={now} live={live} /> },
];

const SETTINGS: MoreItem = {
  id: 'settings',
  label: 'Settings',
  hint: 'Schedule, messages, look, menus and more',
  icon: 'settings',
  // Has its own pages, so More draws it (below).
  render: () => null,
};

export function PhoneMore({
  data,
  now,
  phoneItems,
  bridge,
  live,
  device,
  hasTeam,
  start = null,
}: {
  data: AppData;
  now: Date;
  phoneItems: readonly MoreItem[];
  bridge: SheetBridge;
  live: LiveData;
  device: DeviceBridge;
  hasTeam: boolean;
  /** Opens on this page. */
  start?: string | null;
}) {
  const { settings } = useSettings();
  const [page, setPage] = useState<string | null>(start);
  const [group, setGroup] = useState<GroupId | null>(null);
  const more = teamPages({ data, now, live, device, layout: 'phone', settings, hasTeam });
  const work = [...more.work, ...WORK(data, now, live, bridge)];
  const phone = [...more.device, ...phoneItems, SETTINGS];
  const open = [...work, ...more.team, ...phone].find((m) => m.id === page);

  // Has its own frame: it takes the whole screen.
  if (page === PHOTOS)
    return (
      <Suspense fallback={null}>
        <DaySheets layout="phone" data={data} now={now} bridge={bridge} apply={live.apply} backLabel="More" onBack={() => setPage(null)} />
      </Suspense>
    );
  if (page === 'settings')
    return group ? (
      <SheetFrame layout="phone" title={GROUP_WORDS[group].title} sub={GROUP_WORDS[group].line} backLabel="Settings" onBack={() => setGroup(null)}>
        <SettingsGroupPage group={group} data={data} now={now} live={live} layout="phone" />
      </SheetFrame>
    ) : (
      <PhoneScreen title="Settings" sub="Change how Fieldbook works for you" pill={null} onBack={() => setPage(null)} backLabel="More">
        <SettingsIndex onOpen={setGroup} />
      </PhoneScreen>
    );
  if (open?.render)
    return (
      <PhoneScreen title={open.label} sub={open.sub ?? open.hint} pill={null} onBack={() => setPage(null)} backLabel="More">
        {open.render()}
      </PhoneScreen>
    );

  return (
    <PhoneScreen title="More" sub="Everything else">
      <Group label="Work" items={work} onOpen={setPage} />
      {more.team.length ? <Group label="Team" items={more.team} onOpen={setPage} /> : null}
      <Group label={device.kind === 'web' ? 'This device' : 'Phone'} items={phone} onOpen={setPage} />
    </PhoneScreen>
  );
}

export function Group({ label, items, onOpen }: { label: string; items: readonly MoreItem[]; onOpen: (id: string) => void }) {
  return (
    <div>
      <div className="fb-label" style={{ margin: '2px 0' }}>
        {label}
      </div>
      {items.map((m) => {
        const body = (
          <>
            <span className="fb-line__icon">
              <Icon name={m.icon} />
            </span>
            <span className="fb-line__main">
              <span className="fb-line__name">{m.label}</span>
              <span className="fb-muted fb-line__sub">{m.hint}</span>
            </span>
          </>
        );
        return m.render ? (
          <button type="button" key={m.id} className="fb-line" style={{ minHeight: 60 }} onClick={() => onOpen(m.id)}>
            {body}
            <span className="fb-muted" style={{ display: 'flex' }}>
              <Icon name="chevron" />
            </span>
          </button>
        ) : (
          <div key={m.id} className="fb-line" style={{ minHeight: 60 }}>
            {body}
            <span className="fb-muted fb-phone__small">Coming</span>
          </div>
        );
      })}
    </div>
  );
}
