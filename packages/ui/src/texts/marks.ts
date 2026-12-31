/**
 * What he did with his texts, for every screen: the synced rows, and where his
 * marks are kept until the online part knows about texts.
 *
 * An account that hasn't been updated yet would hold back every other change
 * behind a text mark it can't take (sync/connector.ts, "setup"). So marks stay
 * on this device until the account says it is ready, and then they go up.
 * Made-up people are always ready.
 */
import { applyChanges, emptyTables } from '@fieldbook/core/apply';
import type { ChangeSet } from '@fieldbook/core/booking';
import { addDays, toISODate } from '@fieldbook/core/dates';
import type { TextRow } from '@fieldbook/core/schema';
import type { TextsOnline } from '@fieldbook/core/texts';
import type { TeamApi } from '@fieldbook/core/team';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { AppData } from '../data';
import type { LiveData } from '../live';

const ONLINE = 'fieldbook.texts.online';
const LOCAL = 'fieldbook.texts.local';

interface State {
  /** The account can take texts and first draft dates. Once it can, it always can. */
  ready: boolean;
  online: TextsOnline | null;
  local: readonly TextRow[];
}
const read = (): State => {
  try {
    const rows = JSON.parse(localStorage.getItem(LOCAL) ?? '[]') as unknown;
    return { ready: localStorage.getItem(ONLINE) === '1', online: null, local: Array.isArray(rows) ? (rows as TextRow[]) : [] };
  } catch {
    return { ready: false, online: null, local: [] };
  }
};
let state: State | null = null;
const watchers = new Set<() => void>();
const get = (): State => (state ??= read());
function set(patch: Partial<State>) {
  state = { ...get(), ...patch };
  try {
    if (patch.ready) localStorage.setItem(ONLINE, '1');
    if (patch.local) localStorage.setItem(LOCAL, JSON.stringify(patch.local));
  } catch {
    /* A private window: it lasts until the app closes. */
  }
  watchers.forEach((w) => w());
}
const subscribe = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};
const useMarks = () => useSyncExternalStore(subscribe, get);
/** For tests: as if the app was opened again. */
export const forgetMarks = () => {
  state = null;
};

/** Asks the account once each time the app opens, and hands over what was kept here once it is ready. */
export function useTextsKeeper(api: TeamApi | null, data: AppData, live: Pick<LiveData, 'apply' | 'practice'>) {
  const { ready, local } = useMarks();
  useEffect(() => {
    let on = true;
    void api?.texts.state().then((online) => on && online && set({ ready: true, online }), () => {});
    return () => {
      on = false;
    };
  }, [api]);
  useEffect(() => {
    if (!ready || live.practice || !local.length) return;
    const have = new Set(data.texts.map((t) => t.id));
    const leads = new Set(data.leads.map((l) => l.id));
    const rows = local.filter((t) => t.owner_id === data.ownerId && !have.has(t.id) && leads.has(t.lead_id));
    set({ local: [] });
    if (rows.length) live.apply({ insert: { ...emptyTables(), texts: rows }, update: {} } as unknown as ChangeSet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, local.length]);
}

/** The rows every texts rule reads (core/texts.ts). */
export function useTextRows(data: AppData): AppData {
  const { local } = useMarks();
  return useMemo(() => {
    const mine = local.filter((t) => t.owner_id === data.ownerId && !data.texts.some((x) => x.id === t.id));
    return mine.length ? { ...data, texts: [...data.texts, ...mine] } : data;
  }, [data, local]);
}

/** Saves a mark where it can be kept, and says whether the account is ready. */
export function useTextWork(data: AppData, live: Pick<LiveData, 'apply' | 'practice' | 'now'>) {
  const { ready, online } = useMarks();
  const synced = ready || live.practice;
  return {
    synced,
    online,
    setOnline: (o: TextsOnline | null) => set({ online: o }),
    save(changes: ChangeSet) {
      if (synced) return live.apply(changes);
      const old = addDays(toISODate(live.now()), -30);
      const kept = get().local.filter((t) => t.created_at >= old || t.owner_id !== data.ownerId);
      set({ local: applyChanges({ ...emptyTables(), texts: kept }, changes).texts });
    },
  };
}
export const useTextsReady = (live: Pick<LiveData, 'practice'>): boolean => useMarks().ready || live.practice;
