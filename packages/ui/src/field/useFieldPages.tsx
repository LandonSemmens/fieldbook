/** The pages inside Field, the same on the phone and the PC: one stop, where its pin goes, and (on the phone) the map. */
import { type ISODate, toISODate } from '@fieldbook/core/dates';
import { headTo, type PlannedStop, withStop } from '@fieldbook/core/day-plan';
import { type ReactNode, useMemo, useState } from 'react';
import { type AppData, makeCtx } from '../data';
import { fieldDays, type FieldView, fieldView } from '../field';
import type { LiveData } from '../live';
import { PinPage } from './DayMap';
import { existingOf, useDayPlan, useKeepDay } from './keep';
import { droveOff } from '../widgets/signs';
import { StopPage } from './StopPage';

type Page = { at: 'list' } | { at: 'map' } | { at: 'stop' | 'pin'; id: string; day: ISODate; from: 'list' | 'map'; move?: boolean };

export interface FieldPages {
  day: ISODate;
  today: ISODate;
  days: { day: ISODate; count: number }[];
  pickDay: (day: ISODate | null) => void;
  view: FieldView;
  onMap: boolean;
  openStop: (id: string, day?: ISODate, move?: boolean) => void;
  openPin: (id: string) => void;
  openMap: () => void;
  openList: () => void;
  /** He left for this stop from the map. */
  go: (stop: PlannedStop) => void;
  /** A stop or pin page. Null: the list or the map shows. */
  page: ReactNode;
}

/** `startStop`: a stop to open on, for a tap on a widget. */
export function useFieldPages({ data, now, live, layout, onPerson, startStop = null }: { data: AppData; now: Date; live: Pick<LiveData, 'apply' | 'update' | 'now' | 'practice'>; layout: 'phone' | 'desktop'; onPerson: (leadId: string) => void; startStop?: { id: string; day: ISODate } | null }): FieldPages {
  const today = toISODate(now);
  /** Null is today, so it follows the clock past midnight. */
  const [picked, setPicked] = useState<ISODate | null>(null);
  const [page, setPage] = useState<Page>(() => (startStop ? { at: 'stop', ...startStop, from: 'list' } : { at: 'list' }));
  const day = picked ?? today;
  const plan = useDayPlan(data, now, day);
  useKeepDay(plan, data, live);
  const view = useMemo(() => fieldView(data, now, day, plan), [data, now, day, plan]);
  const days = useMemo(() => fieldDays(data, today), [data, today]);
  const openStop = (id: string, on: ISODate = day, move = false) => setPage((p) => ({ at: 'stop', id, day: on, move, from: p.at === 'map' ? 'map' : 'from' in p ? p.from : 'list' }));

  let shown: ReactNode = null;
  if (page.at === 'stop')
    shown = (
      <StopPage
        key={page.id}
        data={data}
        now={now}
        live={live}
        day={page.day}
        stopId={page.id}
        moving={page.move}
        layout={layout}
        backLabel={page.from === 'map' ? 'Map' : page.day === today ? 'Today' : 'The day'}
        onBack={() => setPage({ at: page.from })}
        onPerson={onPerson}
        onStop={(id) => openStop(id, page.day)}
        onPin={(id) => setPage({ ...page, at: 'pin', id })}
      />
    );
  if (page.at === 'pin') shown = <PinPage data={data} now={now} live={live} stopId={page.id} layout={layout} onBack={() => setPage({ ...page, at: 'stop', move: false })} />;

  return {
    day,
    today,
    days,
    pickDay: setPicked,
    view,
    onMap: page.at === 'map',
    openStop,
    openPin: (id) => setPage({ at: 'pin', id, day, from: 'list' }),
    openMap: () => setPage({ at: 'map' }),
    openList: () => setPage({ at: 'list' }),
    go: (stop) => {
      if (!plan.isToday || (stop.state !== 'ahead' && stop.state !== 'now')) return;
      live.apply((plan.started ? headTo : withStop)(day, stop.id, existingOf(data), makeCtx(data, now)));
      droveOff();
    },
    page: shown,
  };
}
