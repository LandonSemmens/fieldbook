import { lazy, type ReactNode, Suspense, useState } from 'react';
import { PrintPage } from '../calls/PrintPage';
import { ScriptsPage } from '../calls/ScriptsPage';
import { GroupMePage } from './GroupMePage';
import { Icon, type IconName } from '../components/icons';
import { GROUP_WORDS, type GroupId, settingsOf } from '@fieldbook/core/settings';
import { SheetFrame } from '../sheet/Frame';
import { SettingsGroupPage, SettingsIndex } from './SettingsPage';
import type { AppData } from '../data';
import type { DeviceBridge } from '../device';
import { teamPages } from '../team/pages';
import type { LiveData } from '../live';
import type { SheetBridge } from '../sheet/bridge';
import { SyncedCalls } from '../review/PhoneReview';
import { PhoneScreen } from './PhoneScreen';

// Opened now and then, so it stays out of the first screen.
const AiPage = lazy(() => import('./AiPage').then((m) => ({ default: m.AiPage })));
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
  { id: 'ask', label: 'Ask AI', hint: 'Say what to change, an AI app does it', icon: 'sparkle', sub: 'Your own AI app works it out. You check it, then save.', render: () => <Suspense fallback={null}><AiPage data={data} now={now} live={live} bridge={bridge} layout="phone" /></Suspense> },
  { id: PHOTOS, label: 'Day sheet photos', hint: 'Read your paper sheet', icon: 'camera', render: () => null },
  { id: 'print', label: 'Print another day', hint: 'Any day, or a blank sheet to write on', icon: 'print', render: () => <PrintPage data={data} now={now} layout="phone" /> },
];

const SETTINGS: MoreItem = {
  id: 'settings',
  label: 'Settings',
  hint: 'Schedule, messages, look, menus and more',
  icon: 'settings',
  // Has its own pages, so More draws it (below).
  render: () => null,
};

interface MoreProps {
  data: AppData;
  now: Date;
  phoneItems: readonly MoreItem[];
  bridge: SheetBridge;
  live: LiveData;
  device: DeviceBridge;
  hasTeam: boolean;
}

const TEAM = 'team-rows';
const PHONE = 'phone-rows';

function moreRows({ data, now, live, bridge, device, hasTeam, phoneItems }: MoreProps) {
  const { work, team, device: own } = teamPages({ data, now, live, device, layout: 'phone', settings: settingsOf(data.settings), hasTeam });
  return { work: [...WORK(data, now, live, bridge), ...work], team, phone: [...own, ...phoneItems] };
}
/** Everything in More, for Search. */
export function morePages(p: MoreProps): MoreItem[] {
  const { work, team, phone } = moreRows(p);
  return [...work, ...team, ...phone, SETTINGS].filter((m) => m.render);
}

export function PhoneMore({ start = null, ...props }: MoreProps & { /** Opens on this page, or on a group of settings ("set-look"). */ start?: string | null }) {
  const { data, now, bridge, live, device } = props;
  const [page, setPage] = useState<string | null>(start?.startsWith('set-') ? 'settings' : start);
  const [group, setGroup] = useState<GroupId | null>(start?.startsWith('set-') ? (start.slice(4) as GroupId) : null);
  const { work, team, phone } = moreRows(props);
  const open = [...work, ...team, ...phone].find((m) => m.id === page);
  const inside = team.some((m) => m.id === page) ? TEAM : phone.some((m) => m.id === page) ? PHONE : null;
  const phoneWord = device.kind === 'web' ? 'This device' : 'This phone';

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
      <PhoneScreen title={open.label} sub={open.sub ?? open.hint} pill={null} onBack={() => setPage(inside)} backLabel={inside === TEAM ? 'Team' : inside === PHONE ? phoneWord : 'More'}>
        {open.render()}
      </PhoneScreen>
    );

  if (page === TEAM || page === PHONE)
    return (
      <PhoneScreen title={page === TEAM ? 'Team' : phoneWord} sub={page === TEAM ? 'The people you work with' : 'Sign in, backups and what this phone can do'} pill={null} onBack={() => setPage(null)} backLabel="More">
        <Group items={page === TEAM ? team : phone} onOpen={setPage} />
      </PhoneScreen>
    );
  const last: MoreItem[] = [
    ...(team.length ? [{ id: TEAM, label: 'Team', hint: 'The people you work with', icon: 'leads', render: () => null } satisfies MoreItem] : []),
    { id: PHONE, label: phoneWord, hint: 'Sign in, backups, widgets', icon: 'phone', render: () => null },
    SETTINGS,
  ];
  return (
    <PhoneScreen title="More" sub="Everything else">
      <Group items={[...work, ...last]} onOpen={setPage} />
    </PhoneScreen>
  );
}

export function Group({ label, items, onOpen }: { label?: string; items: readonly MoreItem[]; onOpen: (id: string) => void }) {
  return (
    <div>
      {label ? (
        <div className="fb-label" style={{ margin: '2px 0' }}>
          {label}
        </div>
      ) : null}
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
