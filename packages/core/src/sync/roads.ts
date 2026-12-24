/**
 * Asks the team's own route service for real driving times (the "route"
 * function in backend/supabase/functions). Needs the sign-in the apps already
 * have; without it, or without a signal, the rough plan stays.
 */
import { readPublicConfig } from './auth';
import type { RoadsAsk } from '../roads';

/** Why there are no real times. The screens turn these into words. */
export type NoRoads = 'signed-out' | 'not-set-up' | 'too-many' | 'offline';
export class RoadsError extends Error {
  readonly why: NoRoads;
  constructor(why: NoRoads) {
    super(why);
    this.why = why;
  }
}
export type AskRoads = (ask: RoadsAsk) => Promise<unknown>;

const WHY: Record<number, NoRoads> = { 401: 'signed-out', 403: 'signed-out', 404: 'not-set-up', 429: 'too-many', 503: 'not-set-up' };

export async function postRoads(url: string, ask: RoadsAsk, headers: Record<string, string>): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(ask), signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new RoadsError('offline');
  }
  if (!res.ok) throw new RoadsError(WHY[res.status] ?? 'offline');
  return res.json();
}

/** Null when the backend isn't set up in this build. supabase-js is only loaded the first time a route is asked for. */
export function roadsService(env: Record<string, string | undefined>): AskRoads | null {
  const cfg = readPublicConfig(env);
  if (!cfg) return null;
  let token: Promise<() => Promise<string | null>> | null = null;
  return async (ask) => {
    token ??= import('@supabase/supabase-js').then(({ createClient }) => {
      // Reads the sign-in the app keeps on this device; it never signs anyone in or out.
      const client = createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } });
      return async () => (await client.auth.getSession()).data.session?.access_token ?? null;
    });
    const bearer = await (await token)();
    if (!bearer) throw new RoadsError('signed-out');
    return postRoads(`${cfg.supabaseUrl}/functions/v1/route`, ask, { apikey: cfg.supabaseKey, authorization: `Bearer ${bearer}` });
  };
}
