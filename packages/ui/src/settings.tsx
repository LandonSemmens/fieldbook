/**
 * His settings for the screens. The rows are the synced `settings` table (one
 * row); core/settings.ts reads and writes them. Every screen that depends on a
 * setting reads it here, so one change reaches the whole app.
 */
import {
  DEFAULT_SETTINGS,
  type GroupId,
  groupProblem,
  resetGroup,
  saveGroup,
  scheduleFor,
  type Settings,
  settingsOf,
} from '@fieldbook/core/settings';
import type { Schedule } from '@fieldbook/core/slots';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo } from 'react';
import { applySchedule } from './calls/hours';
import { type AppData, makeCtx, myName } from './data';
import type { LiveData } from './live';
import { setStyle } from './theme';

export interface SettingsApi {
  settings: Settings;
  schedule: Schedule;
  /** The agent's own name, for {me} in scripts and the printed sheet. */
  me: string;
  /** Saves one group. Throws a plain sentence, and saves nothing, when it can't be used yet. */
  save<G extends GroupId>(group: G, value: Settings[G]): void;
  reset(group: GroupId): void;
}

const NONE: SettingsApi = {
  settings: DEFAULT_SETTINGS,
  schedule: scheduleFor(DEFAULT_SETTINGS),
  me: '',
  save: () => {},
  reset: () => {},
};
const Ctx = createContext<SettingsApi>(NONE);

/** What every screen below reads. `live.update` writes the one row the way other synced rows are written. */
export function SettingsProvider({ data, live, children }: { data: AppData; live: Pick<LiveData, 'update' | 'now'>; children: ReactNode }) {
  const settings = settingsOf(data.settings);
  const me = myName(data);
  const { update, now } = live;
  const save = useCallback(
    <G extends GroupId>(group: G, value: Settings[G]) => {
      // Checked here, before anything is written, so the sentence reaches him at once.
      const problem = groupProblem(group, value);
      if (problem) throw new Error(problem);
      // New hours: the people ahead go in the slot that now holds their time.
      if (group === 'schedule') return update((d) => applySchedule(d, value as Settings['schedule'], now()).data);
      update((d) => ({ ...d, settings: saveGroup(d.settings, group, value, makeCtx(d, now())).rows }));
    },
    [update, now],
  );
  const reset = useCallback((group: GroupId) => update((d) => group === 'schedule' ? applySchedule(d, DEFAULT_SETTINGS.schedule, now()).data : ({ ...d, settings: resetGroup(d.settings, group, makeCtx(d, now())).rows })), [update, now]);
  const api = useMemo<SettingsApi>(() => ({ settings, schedule: scheduleFor(settings), me, save, reset }), [settings, me, save, reset]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);
export const useSchedule = () => useContext(Ctx).schedule;

/**
 * Puts his Look on the page: text size, color and how tight the lists are. They are
 * attributes on <html> that fieldbook.css reads, so no component has to know.
 * Usual values leave no attribute, so the page is exactly as before.
 */
export function LookEffects() {
  const { look } = useSettings().settings;
  useEffect(() => {
    const root = document.documentElement;
    const put = (name: string, value: string, usual: string) => (value === usual ? root.removeAttribute(name) : root.setAttribute(name, value));
    put('data-text', look.textSize, DEFAULT_SETTINGS.look.textSize);
    put('data-accent', look.accent, DEFAULT_SETTINGS.look.accent);
    put('data-density', look.density, DEFAULT_SETTINGS.look.density);
    setStyle(look.style);
  }, [look]);
  return null;
}
