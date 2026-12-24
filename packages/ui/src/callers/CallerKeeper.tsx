/** Keeps the iPhone's caller list right, wherever he is in the app. Does nothing in the Windows and web versions. */
import { callerFile, callerList } from '@fieldbook/core/callers';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { AppData } from '../data';
import { useLock } from '../lock';
import type { CallerService } from './feed';
import { callersIn } from './sources';

export function CallerKeeper({ data, service }: { data: AppData; service?: CallerService | null }) {
  return service ? <Keeper data={data} service={service} /> : null;
}

function Keeper({ data, service }: { data: AppData; service: CallerService }) {
  const { on, namesWithPin } = useSyncExternalStore(service.subscribe, service.choices);
  const names = useLock().lock === null || namesWithPin;
  const { leads, doors, sales, call_attempts, settings } = data;
  const list = useMemo(() => (on ? { ...callerFile(callerList(callersIn({ leads, doors, sales, call_attempts, settings }), { names })), namesWithPin } : null), [on, names, namesWithPin, leads, doors, sales, call_attempts, settings]);
  useEffect(() => service.show(list), [service, list]);
  return null;
}
