import type { ChangeSet } from '@fieldbook/core/booking';
import { useCallback, useState } from 'react';
import type { RecorderState } from '../components/RecorderPill';
import { TabBar } from '../components/TabBar';
import { type AppData, applyChanges } from '../data';
import type { PhoneTab } from '../sections';
import { browserBridge, type SheetBridge } from '../sheet/bridge';
import { useOldPhotoSweep } from '../sheet/useSheets';
import { useNow } from '../useNow';
import type { ReminderDevice } from '@fieldbook/core/reminders';
import { PhoneCalls } from './PhoneCalls';
import { PhoneField } from './PhoneField';
import { PhoneKnock } from './PhoneKnock';
import { PhoneLeads } from './PhoneLeads';
import { type MoreItem, PhoneMore } from './PhoneMore';

const IDLE: RecorderState = { recording: false };
const NO_ITEMS: readonly MoreItem[] = [];
const BROWSER = browserBridge('phone');

/** iPhone layout: one screen per tab, over the bottom tab bar. Tapping a tab again goes back to its start. */
export function PhoneApp({
  initial,
  fixedNow,
  recorder = IDLE,
  phoneItems = NO_ITEMS,
  sheetBridge = BROWSER,
  reminders,
}: {
  /** Made-up data for now. Changes live in memory until the database replaces it. */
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
}) {
  const now = useNow(fixedNow);
  useOldPhotoSweep();
  const [data, setData] = useState(initial);
  const [tab, setTab] = useState<PhoneTab>('calls');
  const [visit, setVisit] = useState(0);
  const apply = useCallback((c: ChangeSet) => setData((d) => applyChanges(d, c)), []);
  const select = useCallback((t: PhoneTab) => {
    setTab(t);
    setVisit((n) => n + 1);
  }, []);

  return (
    <div className="fb-phone">
      <main className="fb-phone__main" key={visit}>
        {tab === 'calls' ? <PhoneCalls data={data} now={now} recorder={recorder} update={setData} reminders={reminders} /> : null}
        {tab === 'field' ? <PhoneField data={data} now={now} /> : null}
        {tab === 'knock' ? <PhoneKnock data={data} now={now} apply={apply} /> : null}
        {tab === 'leads' ? <PhoneLeads data={data} now={now} apply={apply} /> : null}
        {tab === 'more' ? <PhoneMore data={data} now={now} phoneItems={phoneItems} bridge={sheetBridge} apply={apply} update={setData} /> : null}
      </main>
      <TabBar active={tab} onSelect={select} />
    </div>
  );
}
