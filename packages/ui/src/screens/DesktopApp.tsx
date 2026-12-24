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
import { AddPlace } from './AddPlace';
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
  /** A page inside More, opened from another section. */
  const [inMore, setInMore] = useState<string | null>(null);
  const pick = useCallback((s: DesktopSection) => (setPerson(null), setInMore(null), setSection(s), setVisit((n) => n + 1)), []);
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
    <ReviewContext.Provider value={desk}>
    <LightContext.Provider value={recorder}>
    <div className="fb-desktop">
      <SideMenu active={section} onSelect={pick} sections={sections} />
      <div className="fb-desktop__main">
        {person ? <PersonPage data={data} now={now} live={live} leadId={person} layout="desktop" backLabel={DESKTOP_SECTIONS.find((s) => s.id === section)!.label} onBack={() => setPerson(null)} onOpen={setPerson} /> : null}
        {person ? null : section === 'calls' ? <DesktopCalls data={data} now={now} recorder={recorder} update={live.update} reminders={reminders} /> : null}
        {person ? null : section === 'field' ? <Field key={visit} data={data} now={now} bridge={sheetBridge} live={live} onOpen={setPerson} onTexts={openTexts} /> : null}
        {person ? null : section === 'knock' ? <Knock key={visit} data={data} now={now} apply={apply} /> : null}
        {person ? null : section === 'leads' ? <Leads data={data} now={now} onOpen={setPerson} /> : null}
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

function Field({ data, now, bridge, live, onOpen, onTexts }: { onTexts: () => void; data: AppData; now: Date; bridge: SheetBridge; live: LiveData; onOpen: (leadId: string) => void }) {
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
          <FieldList view={view} data={data} now={now} live={live} onStop={f.openStop} bar />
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

function Knock({ data, now, apply }: { data: AppData; now: Date; apply: (c: ChangeSet) => void }) {
  const searchBox = useRef<HTMLInputElement>(null);
  const [placeId, setPlaceId] = useState(data.places[0]?.id);
  const [filter, setFilter] = useState<DoorStatus | null>(null);
  const [find, setFind] = useState('');
  const [doorId, setDoorId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const hits = useMemo(() => searchPlaces(find, data.places, data.doors), [find, data.places, data.doors]);
  const today = toISODate(now);
  const stats = knockStats(data.doors, today);
  const place = data.places.find((p) => p.id === placeId);
  const doors = data.doors.filter((d) => d.place_id === placeId);
  const progress = placeProgress(doors);
  const rows = doors.filter((d) => d.id === doorId || (filter ? d.status === filter : d.status !== 'open'));

  /** What happens at this door next: the visit he booked, or the day he said he'd come back. */
  const nextFor = (d: Door): string => {
    if (d.status === 'come_back') return d.come_back_date ? `Come back ${formatDay(d.come_back_date)}` : 'Come back any day';
    const visit = d.lead_id ? data.appointments.find((a) => a.lead_id === d.lead_id && a.status === 'booked') : undefined;
    return visit ? `${formatDay(visit.day)}${visit.exact_time ? ` ${formatTime(visit.exact_time)}` : ''}` : '';
  };

  const card = (p: (typeof data.places)[number]) => {
    const n = placeProgress(data.doors.filter((d) => d.place_id === p.id));
    return (
      <button key={p.id} type="button" className="fb-place" aria-pressed={p.id === placeId} onClick={() => (setDoorId(null), setPlaceId(p.id))}>
        <b>{p.name}</b>
        <span className="fb-place__booked">{n.booked ? `${n.booked} booked` : ''}</span>
        <span className="fb-muted fb-small">{p.kind === 'street' && n.total ? `${n.total} doors` : progressText(n)}</span>
      </button>
    );
  };

  if (adding)
    return (
      <>
        <Header section="knock" now={now} />
        <div className="fb-desktop__body">
          <AddPlace
            data={data}
            now={now}
            apply={apply}
            layout="desktop"
            onCancel={() => setAdding(false)}
            onDone={(id, text) => {
              setAdding(false);
              setSaid(text);
              setFind('');
              setFilter(null);
              setDoorId(null);
              setPlaceId(id);
            }}
          />
        </div>
      </>
    );
  return (
    <>
      <Header
        section="knock"
        now={now}
        stats={[
          { label: 'Doors', value: stats.doors },
          { label: 'Talked', value: stats.talked },
          { label: 'Booked', value: stats.booked, good: true },
        ]}
      />
      <div className="fb-desktop__body">
        <aside aria-label="Places" className="fb-side">
          <input ref={searchBox} type="search" className="fb-field" aria-label="Find a house or apartment complex" placeholder="Find a house or complex" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
          {find.trim() ? (
            <>
              {hits.map((h) => (
                <button key={h.id} type="button" className="fb-place" aria-pressed={h.doorId ? h.doorId === doorId : !doorId && h.kind !== 'house' && h.placeId === placeId} onClick={() => (setFilter(null), setPlaceId(h.placeId), setDoorId(h.doorId))}>
                  <b style={{ gridColumn: '1 / -1' }}>{h.title}</b>
                  <span className="fb-muted fb-small" style={{ gridColumn: '1 / -1' }}>{[h.sub, h.status ? DOOR_STATE[h.status][0] : null].filter(Boolean).join(' · ')}</span>
                </button>
              ))}
              {hits.length ? null : <p className="fb-muted">None of your saved places match that.</p>}
              <LookOnline find={find} data={data} now={now} apply={apply} layout="desktop" onAdded={(id) => (setFind(''), setFilter(null), setDoorId(null), setPlaceId(id))} />
            </>
          ) : (
            <>
              <div className="fb-side__title">Apartments</div>
              {data.places.filter((p) => p.kind === 'complex').map(card)}
              <div className="fb-side__title" style={{ marginTop: 8 }}>
                Streets
              </div>
              {data.places.filter((p) => p.kind === 'street').map(card)}
            </>
          )}
          <Button variant="dashed" onClick={() => (setSaid(null), setAdding(true))}>
            + Add a complex or street
          </Button>
        </aside>
        <main className="fb-desktop__content" style={{ padding: '18px 22px', gap: 14 }}>
          {said ? (
            <div className="fb-result fb-result--ok" role="status">
              {said}
            </div>
          ) : null}
          {place ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 'calc(22px * var(--fb-text))', letterSpacing: '-0.01em' }}>{place.name}</h2>
                <div className="fb-muted">
                  {[place.address, progress.total ? `${progress.knocked} of ${progress.total} knocked` : progressText(progress)].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div role="group" aria-label="Show" style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                {FILTERS.map(([label, status]) => (
                  <button key={label} type="button" className="fb-filter" aria-pressed={filter === status} onClick={() => setFilter(status)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="fb-card" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="fb-table">
              <thead>
                <tr>
                  <th>{place?.kind === 'street' ? 'House' : 'Apt'}</th>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Last knock</th>
                  <th>Status</th>
                  <th>Next</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const [state, tone] = DOOR_STATE[d.status];
                  const at = d.last_knock_at ? new Date(d.last_knock_at) : null;
                  const day = at ? toISODate(at) : null;
                  return (
                    <tr key={d.id} className={d.id === doorId ? 'fb-table__found' : undefined}>
                      <td className="fb-mono" style={{ fontWeight: 600 }}>
                        {d.building}
                        {d.unit}
                      </td>
                      <td style={{ fontWeight: 600 }}>{d.name ?? 'No name'}</td>
                      <td className="fb-mono">{d.phone}</td>
                      <td className="fb-muted">
                        {at && day ? (day === today ? `Today ${formatTime(`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`)}` : formatDay(day)) : ''}
                      </td>
                      <td>
                        <Chip tone={tone}>{state}</Chip>
                      </td>
                      <td>{nextFor(d)}</td>
                    </tr>
                  );
                })}
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="fb-muted">
                      {doors.length ? 'None here.' : 'No doors here yet.'}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </main>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- Leads

function Leads({ data, now, onOpen }: { data: AppData; now: Date; onOpen: (leadId: string) => void }) {
  const view = useMemo(() => leadsView(data, now), [data, now]);
  const cols = settingsOf(data.settings).lists.leadColumns;
  const has = (c: string) => cols.includes(c);
  const [show, setShow] = useState<'all' | 'clients' | 'year'>('all');
  const rows = show === 'clients' ? view.all.filter((r) => r.client) : view.all;
  return (
    <>
      <Header section="leads" now={now} />
      <main className="fb-desktop__content">
        <div style={{ width: 340 }}>
          <Segments
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { id: 'all', label: 'All' },
              { id: 'clients', label: 'Clients' },
              { id: 'year', label: `1 year (${view.due.length})` },
            ]}
          />
        </div>
        <div className="fb-card" style={{ padding: 0, overflowX: 'auto' }}>
          {show === 'year' ? (
            <table className="fb-table">
              <thead>
                <tr>
                  <th>Name</th>
                  {has('has') ? <th>Has</th> : null}
                  {has('phone') ? <th>Phone</th> : null}
                  {has('ask') ? <th>Ask about</th> : null}
                  <th>1 year</th>
                </tr>
              </thead>
              <tbody>
                {view.due.map((d) => (
                  <tr key={d.id}>
                    <td style={{ fontWeight: 600 }}>
                      <button type="button" className="fb-namelink" onClick={() => onOpen(d.id)} aria-label={`Open ${d.name}`}>
                        {d.name}
                      </button>
                    </td>
                    {has('has') ? <td>{d.has}</td> : null}
                    {has('phone') ? (
                      <td className="fb-mono">
                        {d.phone} {d.doNotCall ? <Chip tone="late">Do not call</Chip> : null}
                      </td>
                    ) : null}
                    {has('ask') ? <td>{d.ask}</td> : null}
                    <td>
                      <Chip tone="check">{d.isToday ? 'Today' : `Met ${d.met}`}</Chip>
                    </td>
                  </tr>
                ))}
                {view.soon.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 600 }}>{s.name}</td>
                    {has('has') ? <td>{s.has}</td> : null}
                    {has('phone') ? <td /> : null}
                    {has('ask') ? <td /> : null}
                    <td className="fb-mono">{s.on}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="fb-table">
              <thead>
                <tr>
                  <th>Name</th>
                  {has('phone') ? <th>Phone</th> : null}
                  {has('where') ? <th>Where</th> : null}
                  {has('status') ? <th>Status</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>
                      <button type="button" className="fb-namelink" onClick={() => onOpen(r.id)} aria-label={`Open ${r.name}`}>
                        {r.name}
                      </button>
                    </td>
                    {has('phone') ? (
                      <td className="fb-mono">
                        {r.phone} {r.doNotCall ? <Chip tone="late">Do not call</Chip> : null}
                      </td>
                    ) : null}
                    {has('where') ? <td className="fb-muted">{r.sub}</td> : null}
                    {has('status') ? (
                    <td>
                      <Chip tone={r.tone}>{r.state}</Chip>
                    </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </>
  );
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
