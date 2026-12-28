import { HistoryKeeper } from '../called/HistoryKeeper';
import { lightFromRows } from '@fieldbook/core/review';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RecorderState } from '../components/RecorderPill';
import { Button } from '../components/Button';
import { DeletedBar } from '../components/DeletedBar';
import { TabBar } from '../components/TabBar';
import { type AppData, makeCtx } from '../data';
import { useLiveData } from '../live';
import { AskContext, type AskEngine } from '../ask';
import { FieldKeeper } from '../field/keep';
import { FieldContext, type FieldServices, NO_SERVICES } from '../field/services';
import { type GroupMeBridge, GroupMeContext } from '../groupme';
import { lineEmpty } from '@fieldbook/core/call-line';
import { StartCallContext } from '../calls/CallLink';
import { useVirtualReminders } from '../calls/reminders';
import { lineStore } from '../calls/lineStore';
import { firstSection, PHONE_TABS, type PhoneTab, phoneTabs } from '../sections';
import { OPENS_BY_TIME, settingsOf } from '@fieldbook/core/settings';
import { CallGuard } from '../calls/CallGuard';
import { LookEffects, SettingsProvider } from '../settings';
import { browserBridge, type SheetBridge } from '../sheet/bridge';
import { useOldPhotoSweep } from '../sheet/useSheets';
import { useNow } from '../useNow';
import type { ReminderDevice } from '@fieldbook/core/reminders';
import { PhoneCalls } from './PhoneCalls';
import { PhoneField } from './PhoneField';
import { PhoneKnock } from './PhoneKnock';
import { PhoneLeads } from './PhoneLeads';
import { PersonPage } from './PersonPage';
import { type MoreItem, morePages, PhoneMore } from './PhoneMore';
import { SearchHost, type SearchPage, settingsPages } from './Search';
import type { TeamApi } from '@fieldbook/core/team';
import { type DeviceBridge, WEB_DEVICE } from '../device';
import { LockGate } from '../lock';
import { SYNC_PAGE, SyncPageContext } from '../online/context';
import { TeamGate } from '../team/Gate';
import { TEXTS_PAGE } from '../team/pages';
import type { OpenSource } from '../widgets/open';
import { type Begin, useOpens } from '../widgets/useOpens';
import { WidgetKeeper } from '../widgets/WidgetKeeper';
import { CallerKeeper } from '../callers/CallerKeeper';
import type { CallerService } from '../callers/feed';

const NO_ITEMS: readonly MoreItem[] = [];
const BROWSER = browserBridge('phone');
const AWAY_MS = 30 * 60_000;

export interface PhoneAppProps {
  /** The rows it opens with: this agent's own, or made-up people (online/Start.tsx). */
  initial: AppData;
  /** Holds the clock still, for screenshots. Left out, the app keeps real time. */
  fixedNow?: Date;
  /** The phone's pill mirrors the PC recorder's state. */
  recorder?: RecorderState;
  /** The iPhone shell's own rows on More: widgets, sign in, device tests. */
  phoneItems?: readonly MoreItem[];
  /** How a day sheet photo gets to Claude or Gemini. */
  sheetBridge?: SheetBridge;
  /** The iPhone's own reminder list. Left out, virtual reminders only fire while the app is open. */
  reminders?: ReminderDevice;
  /** The iPhone shell's way to open GroupMe after Copy. Left out: Copy only copies. */
  groupMe?: GroupMeBridge | null;
  /** How this phone finds addresses, gets driving times and shows the live card. */
  field?: FieldServices;
  /** What was tapped on a widget, the live card or in Control Center. */
  opens?: OpenSource | null;
  /** Shows a name when someone in Fieldbook calls. Only the iPhone app can. */
  callers?: CallerService | null;
  /** Loads Ask AI's engine (the connector's rules) when it is opened. Left out: Ask AI says it isn't in this build. */
  askEngine?: (() => Promise<AskEngine>) | null;
  /** What this phone can do by itself: backups, Face ID, sharing a file. */
  device?: DeviceBridge;
  /** The team this agent is on. Left out: no team screens. */
  team?: TeamApi | null;
}

/** iPhone layout: one screen per tab, over the bottom tab bar. Tapping a tab again goes back to its start. */
export function PhoneApp(props: PhoneAppProps) {
  return (
    <LockGate device={props.device}>
      <PhoneInner {...props} />
    </LockGate>
  );
}

function PhoneInner({
  initial,
  fixedNow,
  recorder: recorderOverride,
  phoneItems = NO_ITEMS,
  sheetBridge = BROWSER,
  reminders,
  groupMe = null,
  field = NO_SERVICES,
  opens = null,
  callers = null,
  askEngine = null,
  device = WEB_DEVICE,
  team = null,
}: PhoneAppProps) {
  const now = useNow(fixedNow);
  useOldPhotoSweep();
  const { data, live } = useLiveData(initial, now);
  const { apply } = live;
  const settings = settingsOf(data.settings);
  // Here, not in Calls: reminders are kept right even if he never opens Calls.
  useVirtualReminders(data, now, reminders);
  // The PC says when it is recording, in a row that syncs. The phone only shows it.
  const recorder = recorderOverride ?? lightFromRows(data.call_reviews, now);
  const tabs = useMemo(() => phoneTabs(settings.menus), [settings.menus]);
  const [tab, setTab] = useState<PhoneTab>(() => firstSection(settings.menus, data.appointments, now, 'phone') as PhoneTab);
  const [visit, setVisit] = useState(0);
  /** Knock opens on Try again when it was asked for from Field. */
  const [knockTry, setKnockTry] = useState(false);
  /** Someone's page, open over the tab it was opened from. */
  const [person, setPerson] = useState<string | null>(null);
  /** A page inside More, opened from another tab. */
  const [inMore, setInMore] = useState<string | null>(null);
  /** Where a tap on a widget began. Gone once he goes anywhere himself. */
  const [begin, setBegin] = useState<Begin | null>(null);
  const select = useCallback((t: PhoneTab) => {
    setTab(t);
    setPerson(null);
    setInMore(null);
    setBegin(null);
    setVisit((n) => n + 1);
    setKnockTry(false);
  }, []);
  const onBegin = useCallback(
    (b: Begin) => {
      select(b.tab);
      setBegin(b);
      setInMore(b.page ?? null);
    },
    [select],
  );
  // Back after a while, he is likely doing something else: open where he needs to be, unless a call is half filled in.
  const later = useRef(() => {});
  later.current = () => {
    if (settings.menus.phoneFirst !== OPENS_BY_TIME || !lineEmpty(lineStore(makeCtx(data, now).ownerId).get().line)) return;
    const to = firstSection(settings.menus, data.appointments, live.now(), 'phone') as PhoneTab;
    if (to !== tab) select(to);
  };
  useEffect(() => {
    let left = 0;
    const onSee = () => {
      if (document.hidden) left = Date.now();
      else if (left && Date.now() - left > AWAY_MS) later.current();
    };
    document.addEventListener('visibilitychange', onSee);
    return () => document.removeEventListener('visibilitychange', onSee);
  }, []);
  const openMore = (id: string) => (select('more'), setInMore(id));
  const pages = (): SearchPage[] => [
    ...PHONE_TABS.map((t) => ({ id: t.id, label: t.label, icon: t.icon, open: () => select(t.id) })),
    ...morePages({ data, now, phoneItems, bridge: sheetBridge, live, device, hasTeam: team !== null }).map((m) => ({ id: m.id, label: m.label, words: m.hint, icon: m.icon, open: () => openMore(m.id) })),
    ...settingsPages((g) => openMore(`set-${g}`)),
  ];

  const startCall = useCallback((id: string) => (select('calls'), setBegin({ tab: 'calls', calls: { lead: id } })), [select]);
  const openTry = useCallback(() => (select('knock'), setKnockTry(true)), [select]);

  const openTexts = useCallback(() => {
    select('more');
    setInMore(TEXTS_PAGE);
  }, [select]);

  const openSync = useCallback(() => {
    select('more');
    setInMore(SYNC_PAGE);
  }, [select]);

  return (
    <SettingsProvider data={data} live={live}>
    <LookEffects />
    <CallGuard data={data} now={now} />
    <TeamGate api={team} data={data} now={now} live={live} device={device} layout="phone">
    <SyncPageContext.Provider value={openSync}>
    <AskContext.Provider value={askEngine}>
    <GroupMeContext.Provider value={groupMe}>
    <FieldContext.Provider value={field}>
    <FieldKeeper data={data} now={now} live={live} />
    <WidgetKeeper data={data} now={now} />
    <CallerKeeper data={data} service={callers} />
    <HistoryKeeper data={data} now={now} live={live} />
    <Opener source={opens} data={data} now={now} live={live} bridge={sheetBridge} onBegin={onBegin} />
    <StartCallContext.Provider value={startCall}>
    <SearchHost data={data} now={now} pages={pages} onPerson={setPerson} layout="phone">
    <div className="fb-phone">
      <main className="fb-phone__main" key={visit}>
        {person ? <PersonPage data={data} now={now} live={live} leadId={person} layout="phone" backLabel={PHONE_TABS.find((t) => t.id === tab)!.label} onBack={() => setPerson(null)} onOpen={setPerson} /> : null}
        {person ? null : tab === 'calls' ? <PhoneCalls data={data} now={now} recorder={recorder} update={live.update} start={begin?.calls} onPerson={setPerson} /> : null}
        {person ? null : tab === 'field' ? <PhoneField data={data} now={now} live={live} onOpen={setPerson} onTexts={openTexts} onTry={openTry} startStop={begin?.stop} /> : null}
        {person ? null : tab === 'knock' ? <PhoneKnock key={visit} data={data} now={now} live={live} onOpen={setPerson} start={knockTry ? 'try' : undefined} openAt={begin?.door} /> : null}
        {person ? null : tab === 'leads' ? <PhoneLeads data={data} now={now} live={live} onOpen={setPerson} startOn={begin?.year ? 'year' : 'all'} /> : null}
        {person ? null : tab === 'more' ? <PhoneMore key={inMore} data={data} now={now} phoneItems={phoneItems} bridge={sheetBridge} live={live} device={device} hasTeam={team !== null} start={inMore} /> : null}
      </main>
      {begin?.said ? (
        <div className="fb-opened" role="status">
          <span>{begin.said}</span>
          <Button onClick={() => setBegin({ ...begin, said: undefined })}>OK</Button>
        </div>
      ) : null}
      {person ? null : <DeletedBar live={live} />}
      <TabBar active={tab} onSelect={select} tabs={tabs} />
    </div>
    </SearchHost>
    </StartCallContext.Provider>
    </FieldContext.Provider>
    </GroupMeContext.Provider>
    </AskContext.Provider>
    </SyncPageContext.Provider>
    </TeamGate>
    </SettingsProvider>
  );
}

/** Inside the providers, so it can reach the map, GroupMe and the PIN. */
function Opener(props: Parameters<typeof useOpens>[0]) {
  useOpens(props);
  return null;
}
