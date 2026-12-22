/** Who this agent is on the team, for every screen, and the two warnings that come from teammates. */
import type { Profile } from '@fieldbook/core/schema';
import type { MyTeam, TeamApi, Warning } from '@fieldbook/core/team';
import { formatDay } from '@fieldbook/core/dates';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AppData } from '../data';

interface Team {
  /** Null in a build with no team: the team screens stay out of the menus. */
  api: TeamApi | null;
  /** Null until the server answers, or while there is no signal. */
  me: MyTeam | null;
  refresh(): void;
}
const Ctx = createContext<Team>({ api: null, me: null, refresh: () => {} });
export const useTeam = () => useContext(Ctx);

export function TeamProvider({ api, children }: { api: TeamApi | null; children: ReactNode }) {
  const [me, setMe] = useState<MyTeam | null>(null);
  const refresh = useCallback(() => {
    // No signal: what he knew before stays.
    api?.me().then(setMe, () => {});
  }, [api]);
  useEffect(() => {
    refresh();
    const seen = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [refresh]);
  const value = useMemo(() => ({ api, me, refresh }), [api, me, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** This agent's own profile row, changed. It syncs like any other row. */
export function withProfile<T extends Pick<AppData, 'profiles'>>(d: T, patch: Partial<Pick<Profile, 'name' | 'share_numbers' | 'welcome_done_at'>>, now: Date): T {
  return { ...d, profiles: d.profiles.map((p, i) => (i === 0 ? { ...p, ...patch, updated_at: now.toISOString() } : p)) };
}

/** Runs one thing at a time and keeps the sentence when it fails. */
export function useRun() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'That didn’t work. Try again.');
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, problem, run };
}

// ---------------------------------------------------------------- what teammates' lists say

const answers = new WeakMap<TeamApi, Map<string, Promise<Warning>>>();
function askOnce(api: TeamApi, key: string, ask: () => Promise<Warning>): Promise<Warning> {
  let mine = answers.get(api);
  if (!mine) answers.set(api, (mine = new Map()));
  let a = mine.get(key);
  if (!a) {
    a = ask().then((w) => {
      if (w.state === 'limited') mine.delete(key);
      return w;
    });
    // No signal: ask again next time. The screen says nothing, because it knows nothing.
    a.catch(() => mine.delete(key));
    mine.set(key, a);
  }
  return a;
}

/** Waits until he stops changing the number, so flicking past ten houses asks once. */
function useWarning(key: string | null, ask: (api: TeamApi) => Promise<Warning>): Warning | null {
  const { api } = useTeam();
  const [got, setGot] = useState<{ key: string; w: Warning } | null>(null);
  useEffect(() => {
    if (!api || !key) return;
    let live = true;
    const t = setTimeout(() => {
      askOnce(api, key, () => ask(api)).then(
        (w) => live && setGot({ key, w }),
        () => {},
      );
    }, 500);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // `ask` only depends on what is in the key.
  }, [api, key]);
  return got && got.key === key ? got.w : null;
}

/** "A teammate worked this door on Dec 3." Never who, and never what happened. */
export function TeamDoorNote({ address, lat, lng }: { address: string | null; lat?: number | null; lng?: number | null }) {
  const w = useWarning(address ? `door:${address}` : null, (api) => api.door(address!, lat != null && lng != null ? { lat, lng } : null));
  return (
    <div role="status">
      {w?.state === 'yes' ? <p className="fb-teamnote">A teammate worked this door{w.on ? ` on ${formatDay(w.on)}` : ''}.</p> : null}
      {w?.state === 'limited' ? <p className="fb-muted fb-small">Too many doors checked for now, so teammates’ knocks aren’t showing. It comes back in a few minutes.</p> : null}
    </div>
  );
}

/** A number on a teammate's do-not-call list. */
export function TeamDncNote({ phone }: { phone: string | null }) {
  const w = useWarning(phone && phone.replace(/\D/g, '').length >= 7 ? `dnc:${phone.replace(/\D/g, '')}` : null, (api) => api.doNotCall(phone!));
  return <div role="alert">{w?.state === 'yes' ? <p className="fb-teamnote fb-teamnote--stop">Do not call. This number is on the team’s do-not-call list.</p> : null}</div>;
}
