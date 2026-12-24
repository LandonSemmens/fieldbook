/**
 * Real driving times for the Field section. A Supabase Edge Function named
 * "route", in one file so it can be pasted into the dashboard. It stands
 * between the apps and openrouteservice, so the free key stays in Supabase's
 * secrets (ORS_KEY) and is never in an app or in the code.
 *
 *  - Only a signed-in agent on the team can use it. An AI app can't.
 *  - Only points on the map go out: no name, phone, address, note or agent.
 *  - Nothing is stored or logged.
 *
 * openrouteservice, free plan (account.heigit.org/info/plans, 2026-12-24):
 * 500 time tables a day and 40 a minute, 2,000 drawn routes a day and 40 a
 * minute, for the whole team together. "Verify JWT" is off, because this
 * checks the sign-in itself, with the team's own rule (may_use).
 */
type Point = [lat: number, lng: number];

export interface RouteEnv {
  /** ORS_KEY. Empty until somebody sets it: the apps then keep their rough plan. */
  key: string | undefined;
  supabaseUrl: string;
  supabaseKey: string;
  fetch: typeof fetch;
  now: () => number;
}

const ORS = 'https://api.heigit.org/openrouteservice/v2';
const MOST_POINTS = 40;
/** One agent can't use up the whole team's day. Counted while the function stays awake, which is enough for a slip. */
const MOST_PER_HOUR = 40;
const uses = new Map<string, number[]>();

const HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
  'content-type': 'application/json',
};
const say = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: HEADERS });

function claimsOf(token: string): { sub?: unknown; client_id?: unknown } {
  try {
    const part = token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '='))) as { sub?: unknown; client_id?: unknown };
  } catch {
    return {};
  }
}

/** The database checks the sign-in (its signature, that it isn't signed out) and that they are still on the team. */
async function onTheTeam(token: string, apikey: string, env: RouteEnv): Promise<boolean> {
  const res = await env.fetch(`${env.supabaseUrl}/rest/v1/rpc/may_use`, {
    method: 'POST',
    headers: { apikey, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: '{}',
  });
  return res.ok && (await res.json()) === true;
}

function pointsIn(body: unknown): { kind: 'times' | 'line'; points: Point[] } | null {
  const { kind, points } = (body ?? {}) as { kind?: unknown; points?: unknown };
  if (kind !== 'times' && kind !== 'line') return null;
  if (!Array.isArray(points) || points.length < 2 || points.length > MOST_POINTS) return null;
  const ok = points.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number' && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
  // Rebuilt from the numbers, so nothing else that was in the question can go along.
  return ok ? { kind, points: (points as Point[]).map(([lat, lng]) => [lat, lng]) } : null;
}

const grid = (rows: unknown, n: number, each: (v: number) => number): (number | null)[][] | null =>
  Array.isArray(rows) && rows.length === n && rows.every((r) => Array.isArray(r) && r.length === n) ? (rows as unknown[][]).map((r) => r.map((v) => (typeof v === 'number' ? each(v) : null))) : null;

export async function answer(req: Request, env: RouteEnv): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (req.method !== 'POST') return say(405, { error: 'post-only' });
  const token = /^Bearer (\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token) return say(401, { error: 'signed-out' });

  const body = pointsIn(await req.json().catch(() => null));
  if (!body) return say(400, { error: 'bad-points' });
  if (!(await onTheTeam(token, req.headers.get('apikey') ?? env.supabaseKey, env))) return say(401, { error: 'signed-out' });
  const claims = claimsOf(token);
  if (claims.client_id) return say(403, { error: 'not-for-ai' });
  if (!env.key) return say(503, { error: 'not-set-up' });

  const who = String(claims.sub);
  const recent = (uses.get(who) ?? []).filter((t) => env.now() - t < 3_600_000);
  if (recent.length >= MOST_PER_HOUR) return say(429, { error: 'too-many' });
  uses.set(who, [...recent, env.now()]);

  // openrouteservice writes longitude first.
  const at = body.points.map(([lat, lng]) => [lng, lat]);
  const [path, ask] = body.kind === 'times'
    ? ['/matrix/driving-car', { locations: at, metrics: ['duration', 'distance'], units: 'km' }]
    : ['/directions/driving-car', { coordinates: at, instructions: false, units: 'km', radiuses: at.map(() => -1) }];
  let res: Response;
  try {
    res = await env.fetch(ORS + path, { method: 'POST', headers: { authorization: env.key, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(ask), signal: AbortSignal.timeout(15_000) });
  } catch {
    return say(502, { error: 'no-answer' });
  }
  if (res.status === 401 || res.status === 403) return say(503, { error: 'bad-key' });
  if (res.status === 429) return say(429, { error: 'too-many' });
  if (!res.ok) return say(502, { error: 'no-answer' });
  const out = (await res.json().catch(() => null)) as { durations?: unknown; distances?: unknown; routes?: { geometry?: unknown }[] } | null;
  if (body.kind === 'line') {
    const line = out?.routes?.[0]?.geometry;
    return typeof line === 'string' && line ? say(200, { line }) : say(502, { error: 'no-answer' });
  }
  const n = body.points.length;
  const min = grid(out?.durations, n, (s) => Math.round(s / 6) / 10);
  const km = grid(out?.distances, n, (d) => Math.round(d * 10) / 10);
  return min && km ? say(200, { min, km }) : say(502, { error: 'no-answer' });
}

declare const Deno: { env: { get(name: string): string | undefined } };

export default {
  fetch: (req: Request) =>
    answer(req, {
      key: Deno.env.get('ORS_KEY'),
      supabaseUrl: Deno.env.get('SUPABASE_URL') ?? '',
      // The app sends the project's public key along. The caller's own token decides everything.
      supabaseKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      fetch,
      now: Date.now,
    }),
};
