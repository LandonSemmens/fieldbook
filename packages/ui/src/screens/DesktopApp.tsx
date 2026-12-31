import { HistoryKeeper } from '../called/HistoryKeeper';
import { useVirtualReminders } from '../calls/reminders';
import { formatDay, toISODate } from '@fieldbook/core/dates';
import { createContext, type Dispatch, lazy, type ReactNode, type SetStateAction, Suspense, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { RecorderPill, type RecorderState, SavedPill } from '../components/RecorderPill';
import { SideMenu } from '../components/SideMenu';
import { DeletedBar } from '../components/DeletedBar';
import { type Stat, StatsBar } from '../components/StatsBar';
import { SettingsGroupPage, SettingsIndex, WithChoices } from './SettingsPage';
import { isSettingsPage, PAGE_WORDS } from './settingsList';
import type { AppData } from '../data';
import { DaySwitch } from '../components/DaySwitch';
import { DayMap } from '../field/DayMap';
import { FieldList, useMarked } from '../field/FieldList';
import { FieldKeeper } from '../field/keep';
import { FieldContext, type FieldServices, NO_SERVICES } from '../field/services';
import { driveStat } from '../field';
import { useFieldPages } from '../field/useFieldPages';
import { type LiveData, useLiveData } from '../live';
import { allSections, DESKTOP_SECTIONS, firstSection, type DesktopSection, desktopSections } from '../sections';
import { settingsOf } from '@fieldbook/core/settings';
import { CallGuard } from '../calls/CallGuard';
import { LookEffects, SettingsProvider } from '../settings';
import { browserBridge, type SheetBridge } from '../sheet/bridge';
import { SheetFrame } from '../sheet/Frame';
import './wide.css';
import { useOldPhotoSweep } from '../sheet/useSheets';
import { useNow } from '../useNow';
import type { ReviewApi } from '../review/api';
import { ReviewContext, useReviewDesk } from '../review/desk';
import { RecordAsk } from '../review/prompt';
import { ReviewPage } from '../review/ReviewPage';
import { PrintPage } from '../calls/PrintPage';
import { ScriptsPage } from '../calls/ScriptsPage';
import { DesktopCalls } from './DesktopCalls';
import { PersonPage } from './PersonPage';
import { AskContext, type AskEngine } from '../ask';
import { DesktopKnock } from './DesktopKnock';
import { DesktopLeads } from './DesktopLeads';
import { GroupMePage } from './GroupMePage';
import type { ReminderDevice } from '@fieldbook/core/reminders';
import type { TeamApi } from '@fieldbook/core/team';
import { type DeviceBridge, WEB_DEVICE } from '../device';
import { LockGate, useLock } from '../lock';
import { useSettings } from '../settings';
import { SYNC_PAGE, SyncPageContext } from '../online/context';
import { TeamGate, TextsLine } from '../team/Gate';
import { teamPages, TEXTS_PAGE } from '../team/pages';
import { Group, type MoreItem } from './PhoneMore';
import { StartCallContext } from '../calls/CallLink';
import { SearchButton, SearchHost, type SearchPage, settingsPages } from './Search';

const AiPage = lazy(() => import('./AiPage').then((m) => ({ default: m.AiPage })));
const DaySheets = lazy(() => import('../sheet/DaySheets').then((m) => ({ default: m.DaySheets })));

const IDLE: RecorderState = { recording: false };
const BROWSER = browserBridge('pc');

const NO_ITEMS: readonly MoreItem[] = [];
/** Any day, blank or filled in. The days he is working on print from Calls. */
const PRINT: MoreItem = { id: 'print', label: 'Print another day', hint: 'Any day, or a blank sheet to write on', icon: 'print' };
const SECTION_HINTS: Record<DesktopSection, string> = {
  calls: 'The sheet, callbacks and virtual calls',
  field: 'Today’s stops',
  knock: 'Doors, houses and apartments',
  leads: 'Everyone you have',
  review: 'Your recorded calls',
  scripts: 'What to say on a call',
  groupme: 'The messages for your team chat',
  ask: 'Say what to change, and see what AI changed',
  more: '',
  settings: 'How Fieldbook works, sign in and backups',
};

export interface DesktopAppProps {
  /** The rows it opens with: this agent's own, or made-up people (online/Start.tsx). */
  initial: AppData;
  fixedNow?: Date;
  recorder?: RecorderState;
  /** How a day sheet photo gets to Claude or Gemini. */
  sheetBridge?: SheetBridge;
  /** The PC's own reminder list. Left out, reminders fire while the app is open. */
  reminders?: ReminderDevice;
  /** The Windows shell's way in for Claude Code. Returns how to stop. */
  connect?: (live: LiveData) => () => void;
  /** How this PC finds addresses and gets driving times. */
  field?: FieldServices;
  /** Loads Ask AI's engine (the connector's rules) when it is opened. */
  askEngine?: (() => Promise<AskEngine>) | null;
  /** What this PC can do by itself: nightly backups, saving a file. */
  device?: DeviceBridge;
  /** The team this agent is on. Left out: no team screens. */
  team?: TeamApi | null;
  /** The shell's own rows, last in Settings. */
  moreItems?: readonly MoreItem[];
  /** Call Review on this PC. Left out: the Review page says what it needs, and nothing is recorded. */
  review?: ReviewApi | null;
}

/** Windows layout: 84 px menu, header with the day's numbers, then the section. */
export function DesktopApp(props: DesktopAppProps) {
  return (
    <LockGate device={props.device}>
      <DesktopInner {...props} />
    </LockGate>
  );
}

function DesktopInner({
  initial,
  fixedNow,
  recorder: recorderOverride,
  review = null,
  sheetBridge = BROWSER,
  reminders,
  connect,
  field = NO_SERVICES,
  askEngine = null,
  device = WEB_DEVICE,
  team = null,
  moreItems = NO_ITEMS,
}: DesktopAppProps) {
  const now = useNow(fixedNow);
  const { data, live } = useLiveData(initial, now);
  useOldPhotoSweep();
  // Here, not in Calls: reminders are kept right even if he never opens Calls.
  useVirtualReminders(data, now, reminders);
  // Claude Code can't reach anything while the PIN screen is up.
  const { locked } = useLock();
  useEffect(() => (locked ? undefined : connect?.(live)), [connect, live, locked]);
  const settings = settingsOf(data.settings);
  // Call Review: the real Recording light, and the joining of calls and recordings.
  const desk = useReviewDesk({ api: review, data, live, now, auto: settings.recording.auto });
  const recorder = recorderOverride ?? desk.light;
  const sections = useMemo(() => desktopSections(settings), [settings.menus, settings.messages]);
  const [section, setSection] = useState<DesktopSection>(() => {
    const first = firstSection(settings.menus, data.appointments, now, 'desktop') as DesktopSection;
    return allSections(settings).some((s) => s.id === first) ? first : 'calls';
  });
  /** Someone's page, open over the section it was opened from. */
  const [person, setPerson] = useState<string | null>(null);
  /** Picking a section goes to its front page, even from a page inside it. Calls keeps the call he is on. */
  const [visit, setVisit] = useState(0);
  /** Knock opens on Try again when it was asked for from Field. */
  const [knockTry, setKnockTry] = useState(false);
  /** A page inside More, opened from another section. */
  const [inMore, setInMore] = useState<string | null>(null);
  const pick = useCallback((s: DesktopSection) => (setPerson(null), setInMore(null), setInSettings(null), setToCall(null), setSection(s), setVisit((n) => n + 1), setKnockTry(false)), []);
  /** Someone he tapped Call on, on another page. */
  const [toCall, setToCall] = useState<string | null>(null);
  const startCall = useCallback((id: string) => (pick('calls'), setToCall(id)), [pick]);
  const openTry = useCallback(() => (pick('knock'), setKnockTry(true)), [pick]);
  const openTexts = useCallback(() => (pick('more'), setInMore(TEXTS_PAGE)), [pick]);
  /** A page inside Settings, opened from somewhere else. */
  const [inSettings, setInSettings] = useState<string | null>(null);
  const openSettings = useCallback((id: string) => (pick('settings'), setInSettings(id)), [pick]);
  const openSync = useCallback(() => openSettings(SYNC_PAGE), [openSettings]);
  const openScripts = useCallback(() => pick('scripts'), [pick]);
  const openMore = (id: string) => (DESKTOP_SECTIONS.some((s) => s.id === id) ? pick(id as DesktopSection) : (pick('more'), setInMore(id)));
  const pages = (): SearchPage[] => {
    const more = teamPages({ data, now, live, device, layout: 'desktop', settings, hasTeam: team !== null });
    return [
      ...allSections(settings).map((s) => ({ id: s.id, label: s.label, icon: s.icon, open: () => pick(s.id) })),
      ...[PRINT, ...more.work, ...more.team].map((m) => ({ id: m.id, label: m.label, words: m.hint, icon: m.icon, open: () => openMore(m.id) })),
      ...[...more.device, ...moreItems].map((m) => ({ id: m.id, label: m.label, words: m.hint, icon: m.icon, open: () => openSettings(m.id) })),
      ...settingsPages(openSettings),
    ];
  };
  return (
    <SettingsProvider data={data} live={live}>
    <LookEffects />
    <CallGuard data={data} now={now} />
    <TeamGate api={team} data={data} now={now} live={live} device={device} layout="desktop">
    <SyncPageContext.Provider value={openSync}>
    <AskContext.Provider value={askEngine}>
    <FieldContext.Provider value={field}>
    <FieldKeeper data={data} now={now} live={live} />
    <HistoryKeeper data={data} now={now} live={live} />
    <ReviewContext.Provider value={desk}>
    <LightContext.Provider value={recorder}>
    <StartCallContext.Provider value={startCall}>
    <SearchHost data={data} now={now} pages={pages} onPerson={setPerson} layout="desktop">
    <div className="fb-desktop">
      <SideMenu active={sections.some((s) => s.id === section) ? section : 'more'} onSelect={pick} sections={sections} />
      <div className="fb-desktop__main">
        {person ? <PersonPage data={data} now={now} live={live} leadId={person} layout="desktop" backLabel={DESKTOP_SECTIONS.find((s) => s.id === section)!.label} onBack={() => setPerson(null)} onOpen={setPerson} /> : null}
        {person ? null : section === 'calls' ? <DesktopCalls data={data} now={now} update={live.update} onPerson={setPerson} onScripts={openScripts} startLead={toCall} top={(middle, stats) => <Header section="calls" now={now} stats={stats} middle={middle} />} /> : null}
        {person ? null : section === 'field' ? <Field key={visit} data={data} now={now} bridge={sheetBridge} live={live} onOpen={setPerson} onTexts={openTexts} onTry={openTry} /> : null}
        {person ? null : section === 'knock' ? <Knock key={visit} data={data} now={now} live={live} onOpen={setPerson} start={knockTry ? 'try' : undefined} /> : null}
        {person ? null : section === 'leads' ? <Leads data={data} now={now} live={live} onOpen={setPerson} /> : null}
        {person ? null : section === 'review' ? <Review data={data} now={now} live={live} bridge={sheetBridge} recorder={recorder} onOpen={setPerson} /> : null}
        {person ? null : section === 'scripts' ? <Scripts data={data} now={now} update={live.update} /> : null}
        {person ? null : section === 'groupme' ? <GroupMe data={data} now={now} live={live} /> : null}
        {person ? null : section === 'ask' ? <Ask data={data} now={now} live={live} bridge={sheetBridge} /> : null}
        {person ? null : section === 'more' ? <More key={visit} data={data} now={now} live={live} device={device} hasTeam={team !== null} start={inMore} menu={sections} onSection={pick} /> : null}
        {person ? null : section === 'settings' ? <Settings key={visit} data={data} now={now} live={live} device={device} hasTeam={team !== null} items={moreItems} start={inSettings} /> : null}
        {person ? null : <DeletedBar live={live} />}
      </div>
    </div>
    </SearchHost>
    </StartCallContext.Provider>
    <RecordAsk />
    </LightContext.Provider>
    </ReviewContext.Provider>
    </FieldContext.Provider>
    </AskContext.Provider>
    </SyncPageContext.Provider>
    </TeamGate>
    </SettingsProvider>
  );
}

/** Whether the PC is recording right now: the light shows in every header, never only on Calls and Review. */
const LightContext = createContext<RecorderState>(IDLE);

function Header({ section, now, day, stats, pill, middle }: { /** What he just did, with Undo. */ middle?: ReactNode; section: DesktopSection; now: Date; /** The day shown, when it is not today. */ day?: string; stats?: readonly Stat[]; pill?: ReactNode }) {
  const light = useContext(LightContext);
  pill ??= light.recording ? <RecorderPill state={light} layout="desktop" /> : <SavedPill device="PC" />;
  return (
    <header className="fb-desktop__header">
      <div>
        <h1 className="fb-title" style={{ margin: 0 }}>
          {DESKTOP_SECTIONS.find((s) => s.id === section)!.label}
        </h1>
        <div className="fb-muted">{day && day !== toISODate(now) ? `${formatDay(day)}, not today` : formatDay(toISODate(now))}</div>
      </div>
      {stats ? <StatsBar stats={stats} layout="desktop" /> : null}
      {middle}
      <span className="fb-desktop__tools" style={{ marginLeft: 'auto' }}>
        <SearchButton />
        {pill}
      </span>
    </header>
  );
}

// ---------------------------------------------------------------- Field

function Field({ data, now, bridge, live, onOpen, onTexts, onTry }: { onTexts: () => void; onTry: () => void; data: AppData; now: Date; bridge: SheetBridge; live: LiveData; onOpen: (leadId: string) => void }) {
  const f = useFieldPages({ data, now, live, layout: 'desktop', onPerson: onOpen });
  const [marked, setMarked] = useMarked(f.day);
  const { view, day } = f;
  const [photos, setPhotos] = useState(false);
  if (photos)
    return (
      <Suspense fallback={null}>
        <DaySheets layout="desktop" data={data} now={now} bridge={bridge} apply={live.apply} backLabel="Today" onBack={() => setPhotos(false)} />
      </Suspense>
    );
  if (f.page) return f.page;
  return (
    <>
      <Header
        section="field"
        now={now}
        day={day}
        stats={[
          { label: 'Left', value: view.left },
          driveStat(view),
          { label: 'Done', value: view.done, good: true },
        ]}
        pill={
          <span className="fb-desktop__tools">
            <Button onClick={() => setPhotos(true)}>
              <Icon name="camera" size={16} />
              Day sheet photos
            </Button>
            <SavedPill device="PC" />
          </span>
        }
      />
      <div className="fb-f-split">
        <main>
          <DaySwitch day={day} today={f.today} days={f.days} onPick={f.pickDay} />
          <FieldList view={view} data={data} now={now} live={live} onStop={f.openStop} onGap={onTry} bar after={<TextsLine data={data} now={now} onOpen={onTexts} />} here={{ layout: 'desktop', marked, onMarked: setMarked, onPerson: onOpen, onPin: f.openPin }} />
        </main>
        <aside aria-label="Map" className="fb-f-side">
          <DayMap view={view} data={data} live={live} onStop={f.openStop} onGo={f.go} />
        </aside>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Knock

function Knock({ data, now, live, onOpen, start }: { data: AppData; now: Date; live: LiveData; onOpen: (leadId: string) => void; start?: 'try' }) {
  return <DesktopKnock data={data} now={now} live={live} onOpen={onOpen} start={start} header={(stats) => <Header section="knock" now={now} stats={stats} />} />;
}

// ---------------------------------------------------------------- Leads

function Leads({ data, now, live, onOpen }: { data: AppData; now: Date; live: LiveData; onOpen: (leadId: string) => void }) {
  return <DesktopLeads data={data} now={now} live={live} onOpen={onOpen} header={<Header section="leads" now={now} />} />;
}

// ---------------------------------------------------------------- Review, Scripts, Settings

function Review({ data, now, live, bridge, recorder, onOpen }: { data: AppData; now: Date; live: LiveData; bridge: SheetBridge; recorder: RecorderState; onOpen: (leadId: string) => void }) {
  return (
    <>
      <Header section="review" now={now} pill={<RecorderPill state={recorder} layout="desktop" />} />
      <ReviewPage data={data} now={now} live={live} bridge={bridge} onOpenPerson={onOpen} />
    </>
  );
}

function Scripts({ data, now, update }: { data: AppData; now: Date; update: Dispatch<SetStateAction<AppData>> }) {
  return (
    <>
      <Header section="scripts" now={now} />
      <main className="fb-desktop__content fb-wide">
        <ScriptsPage data={data} now={now} update={update} layout="desktop" />
      </main>
    </>
  );
}

function Ask({ data, now, live, bridge }: { data: AppData; now: Date; live: LiveData; bridge: SheetBridge }) {
  return (
    <>
      <Header section="ask" now={now} />
      <main className="fb-desktop__content fb-wide fb-wide--ask">
        <Suspense fallback={null}><AiPage data={data} now={now} live={live} bridge={bridge} layout="desktop" /></Suspense>
      </main>
    </>
  );
}

function GroupMe({ data, now, live }: { data: AppData; now: Date; live: LiveData }) {
  return (
    <>
      <Header section="groupme" now={now} />
      <main className="fb-desktop__content fb-wide">
        <WithChoices label="Change how they read" group="messages" data={data} now={now} live={live} layout="desktop">
          <GroupMePage data={data} now={now} />
        </WithChoices>
      </main>
    </>
  );
}

function More({ data, now, live, device, hasTeam, start, menu, onSection }: { menu: readonly { id: string }[]; onSection: (s: DesktopSection) => void; data: AppData; now: Date; live: LiveData; device: DeviceBridge; hasTeam: boolean; start: string | null }) {
  const { settings } = useSettings();
  const [page, setPage] = useState<string | null>(start);
  const more = teamPages({ data, now, live, device, layout: 'desktop', settings, hasTeam });
  // Sections he doesn't keep in the menu are rows here, so nothing is ever out of reach.
  const kept = allSections(settings).filter((s) => s.id !== 'more' && !menu.some((m) => m.id === s.id)).map((s): MoreItem => ({ id: s.id, label: s.label, hint: SECTION_HINTS[s.id], icon: s.icon, render: () => null }));
  const print: MoreItem = { ...PRINT, render: () => <WithChoices label="Blank rows and more" group="printed" data={data} now={now} live={live} layout="desktop"><PrintPage data={data} now={now} layout="desktop" /></WithChoices> };
  const open = [print, ...more.work, ...more.team].find((m) => m.id === page);
  const go = (id: string) => (kept.some((k) => k.id === id) ? onSection(id as DesktopSection) : setPage(id));
  if (open?.render)
    return (
      <SheetFrame layout="desktop" title={open.label} sub={open.sub ?? open.hint} backLabel="More" onBack={() => setPage(null)}>
        {open.render()}
      </SheetFrame>
    );
  return (
    <>
      <Header section="more" now={now} />
      <main className="fb-desktop__content fb-morecols">
        <Group label="Work" items={[...kept.filter((k) => k.id !== 'settings'), print, ...more.work, ...kept.filter((k) => k.id === 'settings')]} onOpen={go} />
        {more.team.length ? <Group label="Team" items={more.team} onOpen={go} /> : null}
      </main>
    </>
  );
}

function Settings({ data, now, live, device, hasTeam, items, start }: { data: AppData; now: Date; live: LiveData; device: DeviceBridge; hasTeam: boolean; items: readonly MoreItem[]; start: string | null }) {
  const { settings } = useSettings();
  const [page, setPage] = useState<string | null>(start);
  const own = [...teamPages({ data, now, live, device, layout: 'desktop', settings, hasTeam }).device, ...items];
  const open = own.find((m) => m.id === page);
  if (page && isSettingsPage(page))
    return (
      <SheetFrame layout="desktop" title={PAGE_WORDS[page].title} sub={PAGE_WORDS[page].line} backLabel="Settings" onBack={() => setPage(null)}>
        <SettingsGroupPage group={page} data={data} now={now} live={live} layout="desktop" />
      </SheetFrame>
    );
  if (open?.render)
    return (
      <SheetFrame layout="desktop" title={open.label} sub={open.sub ?? open.hint} backLabel="Settings" onBack={() => setPage(null)}>
        {open.render()}
      </SheetFrame>
    );
  return (
    <>
      <Header section="settings" now={now} />
      <main className="fb-desktop__content fb-wide">
        <SettingsIndex items={own} itemsTitle={device.kind === 'web' ? 'You and this device' : 'You and this PC'} onOpen={setPage} />
      </main>
    </>
  );
}
