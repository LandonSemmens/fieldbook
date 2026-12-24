/**
 * Keeps the iPhone's widgets and live card right, wherever he is in the app.
 * Does nothing in the Windows and web versions, which have neither.
 */
import { toISODate } from '@fieldbook/core/dates';
import { useContext, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { AppData } from '../data';
import { useDayPlan } from '../field/keep';
import { FieldContext, type LiveService } from '../field/services';
import { useLock } from '../lock';
import { cardFor } from './card';
import { useSigns } from './signs';
import { snapshotOf } from './snapshot';

export function WidgetKeeper({ data, now }: { data: AppData; now: Date }) {
  const { live } = useContext(FieldContext);
  return live ? <Keeper data={data} now={now} live={live} /> : null;
}

const HALF_HOUR = 30 * 60_000;

function Keeper({ data, now, live }: { data: AppData; now: Date; live: LiveService }) {
  const plan = useDayPlan(data, now, toISODate(now));
  const choices = useSyncExternalStore(live.subscribe, live.choices);
  const signs = useSigns();
  const pin = useLock().lock !== null;
  const snapshot = useMemo(() => snapshotOf(data, now, { private: pin || choices.hideNames, today: plan }), [data, now, plan, pin, choices.hideNames]);
  const card = useMemo(() => cardFor(data, now, plan, choices, signs), [data, now, plan, choices, signs]);

  // The clock alone changes nothing, but the time it was saved is moved on now and then, so "as of" stays honest.
  const news = JSON.stringify([{ ...snapshot, savedAt: 0 }, card, Math.floor(now.getTime() / HALF_HOUR)]);
  const taps = useRef(signs.taps);
  const latest = useRef({ snapshot, card });
  latest.current = { snapshot, card };
  useEffect(() => {
    const start = taps.current !== signs.taps;
    taps.current = signs.taps;
    live.show(latest.current.snapshot, latest.current.card, start);
  }, [live, news, signs.taps]);
  return null;
}
