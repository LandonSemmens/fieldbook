/** The online driving-time service, against a stand-in for openrouteservice. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { answer, type RouteEnv } from '../../../backend/supabase/functions/route/index';
import { askLine, askTimes, decodeLine, legsFrom, readLine, readTimes, uniquePoints } from '../src/roads';
import { orsStandIn, STAND_IN_KEY } from './ors-stand-in';

const token = (claims: object) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`;
const POINTS = [{ lat: 30.7, lng: -88.05 }, { lat: 30.75, lng: -88.1 }, { lat: 30.6, lng: -88.2 }];
let agent = 0;
const ask = (body: unknown, env: Partial<RouteEnv> = {}, auth: string | null = token({ sub: `agent-${++agent}` })) =>
  answer(new Request('https://x.test/route', { method: 'POST', headers: auth ? { authorization: `Bearer ${auth}` } : {}, body: JSON.stringify(body) }), {
    key: STAND_IN_KEY, supabaseUrl: 'https://p.test', supabaseKey: 'public', fetch: orsStandIn(), now: () => 0, ...env,
  });
const code = async (r: Promise<Response>) => { const x = await r; return [x.status, ((await x.json()) as { error?: string }).error]; };

describe('the route service', () => {
  it('gives driving times the planner can use, and a road to draw', async () => {
    const times = await ask(askTimes(POINTS));
    const roads = readTimes(uniquePoints(POINTS), await times.json());
    const leg = legsFrom(roads)!(POINTS[0]!, POINTS[1]!);
    expect(leg.rough).toBe(false);
    expect(leg.min).toBeGreaterThan(5);
    expect(decodeLine(readLine(await (await ask(askLine(POINTS))).json())).at(-1)).toEqual(POINTS[2]);
  });

  it('sends out points and nothing else, longitude first', async () => {
    const asked: { url: string; body: unknown }[] = [];
    await ask({ ...askTimes(POINTS), name: 'Dana Test', phone: '251-555-0110' }, { fetch: orsStandIn({ asked }) });
    const out = asked.find((a) => a.url.includes('/matrix/'))!;
    expect(out.url).toBe('https://api.heigit.org/openrouteservice/v2/matrix/driving-car');
    expect(out.body).toEqual({ locations: [[-88.05, 30.7], [-88.1, 30.75], [-88.2, 30.6]], metrics: ['duration', 'distance'], units: 'km' });
  });

  it('is only for a signed-in agent on the team, never an AI app', async () => {
    const good = askTimes(POINTS);
    expect(await code(ask(good, {}, null))).toEqual([401, 'signed-out']);
    expect(await code(ask(good, { fetch: orsStandIn({ team: false }) }))).toEqual([401, 'signed-out']);
    const asked: { url: string; body: unknown }[] = [];
    expect(await code(ask(good, { fetch: orsStandIn({ asked }) }, token({ sub: 'a', client_id: 'claude' })))).toEqual([403, 'not-for-ai']);
    expect(asked.some((a) => a.url.includes('heigit'))).toBe(false);
  });

  it('turns down anything that isn’t a list of 2 to 40 points', async () => {
    for (const body of [null, {}, { kind: 'times', points: [[30, -88]] }, { kind: 'times', points: Array(41).fill([30, -88]) }, { kind: 'times', points: [[30, -88], ['a', 1]] }, { kind: 'times', points: [[30, -88], [300, 1]] }, { kind: 'other', points: [[30, -88], [31, -88]] }])
      expect(await code(ask(body))).toEqual([400, 'bad-points']);
  });

  it('says why when there is no key, a wrong key, or no answer, without passing on what came back', async () => {
    const good = askTimes(POINTS);
    expect(await code(ask(good, { key: undefined }))).toEqual([503, 'not-set-up']);
    expect(await code(ask(good, { key: 'wrong' }))).toEqual([503, 'bad-key']);
    expect(await code(ask(good, { fetch: orsStandIn({ status: 429 }) }))).toEqual([429, 'too-many']);
    expect(await code(ask(good, { fetch: orsStandIn({ status: 500 }) }))).toEqual([502, 'no-answer']);
  });

  it('one agent can’t use up the team’s day', async () => {
    const auth = token({ sub: 'busy' });
    for (let i = 0; i < 40; i++) expect((await ask(askTimes(POINTS), {}, auth)).status).toBe(200);
    expect(await code(ask(askTimes(POINTS), {}, auth))).toEqual([429, 'too-many']);
    expect((await ask(askTimes(POINTS), { now: () => 3_700_000 }, auth)).status).toBe(200);
  });

  it('has no key in the file', () => {
    const file = readFileSync(new URL('../../../backend/supabase/functions/route/index.ts', import.meta.url), 'utf8');
    expect(file).not.toMatch(/service_role|SERVICE_ROLE|sb_secret_\w|eyJ[\w-]{10}|[0-9a-f]{40}/);
  });
});
