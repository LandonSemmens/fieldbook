/**
 * His settings for the screens. The rows are the synced `settings` table (one
 * row); core/settings.ts reads and writes them. Every screen that depends on a
 * setting reads it here, so one change reaches the whole app.
 */
import { type GroupId, resetGroup, saveGroup, type Settings, scheduleFor, settingsOf } from '@fieldbook/core/settings';
import type { Schedule } from '@fieldbook/core/slots';
import { createContext, type ReactNode, useCallback, useContext, useMemo } from 'react';
import { type AppData, makeCtx } from './data';
import type { LiveData } from './live';

export interface SettingsApi {
  settings: Settings;
  schedule: Schedule;
  /** Saves one group. Throws a plain sentence when it can't be used yet. */
  save<G extends GroupId>(group: G, value: Settings[G]): void;
  reset(group: GroupId): void;
}

import { DEFAULT_SETTINGS } from '@fieldbook/core/settings';
const NONE: SettingsApi = {
  settings: DEFAULT_SETTINGS,
  schedule: scheduleFor(DEFAULT_SETTINGS),
  save: () => {},
  reset: () => {},
};
const Ctx = createContext<SettingsApi>(NONE);

/** What every screen below reads. `live.update` writes the one row the way other synced rows are written. */
export function SettingsProvider({ data, live, now, children }: { data: AppData; live: LiveData; now: Date; children: ReactNode }) {
  const settings = settingsOf(data.settings);
  const save = useCallback(
    <G extends GroupId>(group: G, value: Settings[G]) => {
      // Works out the new rows from the newest ones, then writes them: a plain sentence is thrown before anything is written.
      let problem: Error | null = null;
      live.update((d) => {
        try {
          return { ...d, settings: saveGroup(d.settings, group, value, makeCtx(d, live.now())).rows };
        } catch (e) {
          problem = e as Error;
          return d;
        }
      });
      if (problem) throw problem;
    },
    [live],
  );
  const reset = useCallback(
    (group: GroupId) => live.update((d) => ({ ...d, settings: resetGroup(d.settings, group, makeCtx(d, live.now())).rows })),
    [live],
  );
  const api = useMemo<SettingsApi>(() => ({ settings, schedule: scheduleFor(settings), save, reset }), [settings, save, reset]);
  void now;
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);
export const useSchedule = () => useContext(Ctx).schedule;
