import { HistoryKeeper } from '../called/HistoryKeeper';
import type { ChangeSet } from '@fieldbook/core/booking';
import { formatDay, formatTime, toISODate } from '@fieldbook/core/dates';
import { knockStats, placeProgress, progressText, searchPlaces } from '@fieldbook/core/knock';
import type { Door, DoorStatus } from '@fieldbook/core/schema';
import { createContext, type Dispatch, lazy, type ReactNode, type SetStateAction, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BookingBoard, type SeatRef } from '../components/BookingBoard';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { RecorderPill, type RecorderState, SavedPill } from '../components/RecorderPill';
import { Segments } from '../components/Segments';
import { SideMenu } from '../components/SideMenu';
import { type Stat, StatsBar } from '../components/StatsBar';
import { GROUP_WORDS, type GroupId } from '@fieldbook/core/settings';
import { SettingsGroupPage, SettingsIndex } from './SettingsPage';
import { type AppData, type CallRow, callsView, type CallsView, leadsView } from '../data';
import { DaySwitch } from '../components/DaySwitch';
import { DayMap } from '../field/DayMap';
import { FieldList } from '../field/FieldList';
import { FieldKeeper } from '../field/keep';
import { FieldContext, type FieldServices, NO_SERVICES } from '../field/services';
import { driveStat } from '../field';
import { useFieldPages } from '../field/useFieldPages';
import { DOOR_STATE } from '../knock';
import { type LiveData, useLiveData } from '../live';
import { LookOnline } from '../lookup';
import { DESKTOP_SECTIONS, type DesktopSection, desktopSections } from '../sections';
import { settingsOf } from '@fieldbook/core/settings';
import { LookEffects, SettingsProvider } from '../settings';
import { browserBridge, type SheetBridge } from '../sheet/bridge';
import { SheetFrame } from '../sheet/Frame';
import { useOldPhotoSweep } from '../sheet/useSheets';
import { useNow } from '../useNow';
import type { ReviewApi } from '../review/api';
import { ReviewContext, useReviewDesk } from '../review/desk';
import { RecordAsk } from '../review/prompt';
import { ReviewPage } from '../review/ReviewPage';
import { ScriptsPage } from '../calls/ScriptsPage';
import { AI_SUB, AiChanges } from './AiChanges';
import { DesktopCalls } from './DesktopCalls';
import { PersonPage } from './PersonPage';
import { AskContext, type AskEngine } from '../ask';
import { DesktopKnock } from './DesktopKnock';
import { DesktopLeads } from './DesktopLeads';
import { AskAi } from './AskAi';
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

const DaySheets = lazy(() => import('../sheet/DaySheets').then((m) => ({ default: m.DaySheets })));

const IDLE: RecorderState = { recording: false };
const BROWSER = browserBridge('pc');

const NO_ITEMS: readonly MoreItem[] = [];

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
  /** The shell's own rows on More. */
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
  const { apply } = live;
  useOldPhotoSweep();
  // Claude Code can't reach anything while the PIN screen is up.
  const { locked } = useLock();
  useEffect(() => (locked ? undefined : connect?.(live)), [connect, live, locked]);
  const settings = settingsOf(data.settings);
  // Call Review: the real Recording light, and the joining of calls and recordings.
  const desk = useReviewDesk({ api: review, data, live, now, recordingOn: settings.recording.on, start: settings.recording.start });
  const recorder = recorderOverride ?? desk.light;
  const sections = useMemo(() => desktopSections(settings.menus), [settings.menus]);
  const [section, setSection] = useState<DesktopSection>(() => settings.menus.desktopFirst as DesktopSection);
  /** Someone's page, open over the section it was opened from. */
  const [person, setPerson] = useState<string | null>(null);
  /** Picking a section goes to its front page, even from a page inside it. Calls keeps the call he is on. */
  const [visit, setVisit] = useState(0);
  /** Knock opens on Try again when it was asked for from Field. */
  const [knockTry, setKnockTry] = useState(false);
  /** A page inside More, opened from another section. */
  const [inMore, setInMore] = useState<string | null>(null);
  const pick = useCallback((s: DesktopSection) => (setPerson(null), setInMore(null), setSection(s), setVisit((n) => n + 1), setKnockTry(false)), []);
  const openTry = useCallback(() => (pick('knock'), setKnockTry(true)), [pick]);
  const openTexts = useCallback(() => (pick('more'), setInMore(TEXTS_PAGE)), [pick]);
  const openSync = useCallback(() => (pick('more'), setInMore(SYNC_PAGE)), [pick]);
  return (
    <SettingsProvider data={data} live={live}>
    <LookEffects />
    <TeamGate api={team} data={data} now={now} live={live} device={device} layout="desktop">
    <SyncPageContext.Provider value={openSync}>
    <AskContext.Provider value={askEngine}>
    <FieldContext.Provider value={field}>
    <FieldKeeper data={data} now={now} live={live} />
    <HistoryKeeper data={data} now={now} live={live} />
    <ReviewContext.Provider value={desk}>
    <LightContext.Provider value={recorder}>
    <div className="fb-desktop">
      <SideMenu active={section} onSelect={pick} sections={sections} />
      <div className="fb-desktop__main">
        {person ? <PersonPage data={data} now={now} live={live} leadId={person} layout="desktop" backLabel={DESKTOP_SECTIONS.find((s) => s.id === section)!.label} onBack={() => setPerson(null)} onOpen={setPerson} /> : null}
        {person ? null : section === 'calls' ? <DesktopCalls data={data} now={now} recorder={recorder} update={live.update} reminders={reminders} /> : null}
        {person ? null : section === 'field' ? <Field key={visit} data={data} now={now} bridge={sheetBridge} live={live} onOpen={setPerson} onTexts={openTexts} onTry={openTry} /> : null}
        {person ? null : section === 'knock' ? <Knock key={visit} data={data} now={now} live={live} onOpen={setPerson} start={knockTry ? 'try' : undefined} /> : null}
        {person ? null : section === 'leads' ? <Leads data={data} now={now} live={live} onOpen={setPerson} /> : null}
        {person ? null : section === 'review' ? <Review data={data} now={now} live={live} bridge={sheetBridge} recorder={recorder} onOpen={setPerson} /> : null}
        {person ? null : section === 'scripts' ? <Scripts data={data} now={now} update={live.update} /> : null}
        {person ? null : section === 'groupme' ? <GroupMe data={data} now={now} /> : null}
        {person ? null : section === 'ask' ? <Ask data={data} now={now} live={live} bridge={sheetBridge} /> : null}
        {person ? null : section === 'more' ? <More key={visit} data={data} now={now} live={live} device={device} hasTeam={team !== null} items={moreItems} start={inMore} /> : null}
        {person ? null : section === 'settings' ? <Settings key={visit} data={data} now={now} live={live} /> : null}
      </div>
    </div>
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

function Header({ section, now, day, stats, pill }: { section: DesktopSection; now: Date; /** The day shown, when it is not today. */ day?: string; stats?: readonly Stat[]; pill?: ReactNode }) {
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
      <span style={{ marginLeft: 'auto' }}>{pill}</span>
    </header>
  );
}

// ---------------------------------------------------------------- Calls


function CallbackList({ view }: { view: CallsView }) {
  return (
    <>
      <div className="fb-label">Callbacks due</div>
      {view.due.map((row) => (
        <DueRow key={row.id} row={row} />
      ))}
      <div className="fb-label" style={{ marginTop: 4 }}>
        Later this week
      </div>
      {view.later.map((row) => (
        <div className="fb-later" key={row.id}>
          <span>
            <span style={{ fontWeight: 500 }}>{row.name}</span>
            <br />
            <span className="fb-muted fb-small">{row.sub}</span>
          </span>
          <span className="fb-mono fb-muted fb-small">{row.when}</span>
        </div>
      ))}
      <Button variant="dashed" style={{ marginTop: 10 }} disabled>
        + New call
      </Button>
      <p className="fb-muted fb-small" style={{ margin: 0 }}>
        Calling someone from your company's lead app? Start a blank card. They're saved only if they book or ask for a callback.
      </p>
    </>
  );
}

function VirtualList({ view }: { view: CallsView }) {
  const next = view.nextVirtual;
  return (
    <>
      {next ? <VirtualRow name={next.name} sub={[next.doNotCall ? 'Do not call' : next.phone, next.chips.at(-1)].filter(Boolean).join(', ')} when={next.time} /> : <p className="fb-muted">No virtual calls booked.</p>}
      {view.virtuals.map((v) => (
        <VirtualRow key={v.id} name={v.name} sub={v.sub} when={v.when} />
      ))}
      <Button variant="dashed" style={{ marginTop: 10 }} disabled>
        + Start a virtual now
      </Button>
      <p className="fb-muted fb-small" style={{ margin: 0 }}>
        Your phone reminds you 10 minutes before each one.
      </p>
    </>
  );
}

function VirtualRow({ name, sub, when }: { name: string; sub: string; when: string }) {
  return (
    <div className="fb-cb" style={{ cursor: 'default' }}>
      <span className="fb-cb__top">
        <span className="fb-cb__name">{name}</span>
        <span className="fb-mono fb-cb__when">{when}</span>
      </span>
      <span className="fb-muted fb-small">{sub}</span>
    </div>
  );
}

function DueRow({ row }: { row: CallRow }) {
  const late = row.state === 'overdue' || row.state === 'late';
  return (
    <div className="fb-cb" style={{ cursor: 'default' }}>
      <span className="fb-cb__top">
        <span className="fb-cb__name">{row.name}</span>
        <span className={late ? 'fb-mono fb-cb__when fb-cb__when--late' : 'fb-mono fb-cb__when'}>{row.when}</span>
      </span>
      <span className="fb-muted fb-small">{row.sub}</span>
    </div>
  );
}

// ---------------------------------------------------------------- Field

function Field({ data, now, bridge, live, onOpen, onTexts, onTry }: { onTexts: () => void; onTry: () => void; data: AppData; now: Date; bridge: SheetBridge; live: LiveData; onOpen: (leadId: string) => void }) {
  const f = useFieldPages({ data, now, live, layout: 'desktop', onPerson: onOpen });
  const { view, day } = f;
  const [photos, setPhotos] = useState(false);
  if (photos)
    return (
      <Suspense fallback={null}>
        <DaySheets layout="desktop" data={data} now={now} bridge={bridge} apply={live.apply} backLabel="Field" onBack={() => setPhotos(false)} />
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
          <TextsLine data={data} now={now} onOpen={onTexts} />
          <FieldList view={view} data={data} now={now} live={live} onStop={f.openStop} onGap={onTry} bar />
        </main>
        <aside aria-label="Map" className="fb-f-side">
          <DayMap view={view} data={data} live={live} onStop={f.openStop} onGo={f.go} />
        </aside>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Knock

const FILTERS: [string, DoorStatus | null][] = [
  ['All', null],
  ['Not home', 'not_home'],
  ['Come back', 'come_back'],
  ['Booked', 'booked'],
];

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
      <main className="fb-desktop__content" style={{ maxWidth: 640 }}>
        <ScriptsPage data={data} now={now} update={update} layout="desktop" />
      </main>
    </>
  );
}

function Ask({ data, now, live, bridge }: { data: AppData; now: Date; live: LiveData; bridge: SheetBridge }) {
  return (
    <>
      <Header section="ask" now={now} />
      <main className="fb-desktop__content" style={{ maxWidth: 680 }}>
        <p className="fb-muted" style={{ margin: 0 }}>
          You say what you want. Claude, Gemini or ChatGPT works it out in your own account. You check it, then save. Every change can be undone in AI changes.
        </p>
        <AskAi data={data} now={now} live={live} bridge={bridge} layout="desktop" />
      </main>
    </>
  );
}

function GroupMe({ data, now }: { data: AppData; now: Date }) {
  return (
    <>
      <Header section="groupme" now={now} />
      <main className="fb-desktop__content" style={{ maxWidth: 640 }}>
        <GroupMePage data={data} now={now} />
      </main>
    </>
  );
}

function More({ data, now, live, device, hasTeam, items, start }: { data: AppData; now: Date; live: LiveData; device: DeviceBridge; hasTeam: boolean; items: readonly MoreItem[]; start: string | null }) {
  const { settings } = useSettings();
  const [page, setPage] = useState<string | null>(start);
  const more = teamPages({ data, now, live, device, layout: 'desktop', settings, hasTeam });
  const pc = [...more.device, ...items];
  const open = [...more.work, ...more.team, ...pc].find((m) => m.id === page);
  if (open?.render)
    return (
      <SheetFrame layout="desktop" title={open.label} sub={open.sub ?? open.hint} backLabel="More" onBack={() => setPage(null)}>
        {open.render()}
      </SheetFrame>
    );
  return (
    <>
      <Header section="more" now={now} />
      <main className="fb-desktop__content" style={{ maxWidth: 640 }}>
        <Group label="Work" items={more.work} onOpen={setPage} />
        {more.team.length ? <Group label="Team" items={more.team} onOpen={setPage} /> : null}
        <Group label={device.kind === 'web' ? 'This device' : 'This PC'} items={pc} onOpen={setPage} />
      </main>
    </>
  );
}

function Settings({ data, now, live }: { data: AppData; now: Date; live: LiveData }) {
  const [ai, setAi] = useState(false);
  const [group, setGroup] = useState<GroupId | null>(null);
  if (group)
    return (
      <SheetFrame layout="desktop" title={GROUP_WORDS[group].title} sub={GROUP_WORDS[group].line} backLabel="Settings" onBack={() => setGroup(null)}>
        <SettingsGroupPage group={group} data={data} now={now} live={live} layout="desktop" />
      </SheetFrame>
    );
  if (ai)
    return (
      <SheetFrame layout="desktop" title="AI changes" sub={AI_SUB} backLabel="Settings" onBack={() => setAi(false)}>
        <AiChanges rows={data.ai_changes} now={now} live={live} />
      </SheetFrame>
    );
  return (
    <>
      <Header section="settings" now={now} />
      <main className="fb-desktop__content" style={{ maxWidth: 640 }}>
        <section className="fb-card" style={{ padding: '0 16px' }}>
          <SettingsIndex onOpen={setGroup} />
        </section>
        <button type="button" className="fb-line" onClick={() => setAi(true)}>
          <span className="fb-line__icon">
            <Icon name="sparkle" />
          </span>
          <span className="fb-line__main">
            <span className="fb-line__name">AI changes</span>
            <span className="fb-muted fb-line__sub">What your AI apps changed</span>
          </span>
          <span className="fb-muted" style={{ display: 'flex' }}>
            <Icon name="chevron" />
          </span>
        </button>
      </main>
    </>
  );
}
