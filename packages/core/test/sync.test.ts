import { ColumnType } from '@powersync/common';
import { describe, expect, it } from 'vitest';
import { patientFetch, readPublicConfig } from '../src/sync/auth';
import { AppSchema } from '../src/sync/powersync-schema';
import { syncedTables } from '../src/schema';
import { sortFault } from '../src/sync/connector';
import { diffRows, fullRow, isEmpty, PARENTS_FIRST, selfFirst } from '../src/sync/rows';
import { readRow } from '../src/sync/store';

describe('PowerSync client schema', () => {
  const tables = new Map(AppSchema.tables.map((t) => [t.name, t]));

  it('has every synced table', () => {
    // sync_notes is this device's own, and never leaves it.
    expect([...tables.keys()].sort()).toEqual([...Object.keys(syncedTables), 'sync_notes'].sort());
    expect(AppSchema.tables.filter((t) => t.localOnly).map((t) => t.name)).toEqual(['sync_notes']);
  });

  it('maps column types without the id column (PowerSync adds it)', () => {
    const leads = tables.get('leads')!;
    const type = (name: string) => leads.columns.find((c) => c.name === name)?.type;
    expect(type('id')).toBeUndefined();
    expect(type('owner_id')).toBe(ColumnType.TEXT);
    expect(type('possible')).toBe(ColumnType.INTEGER);
    expect(type('lat')).toBe(ColumnType.REAL);
  });
});

describe('public app config', () => {
  it('is empty until the backend exists', () => {
    expect(readPublicConfig({})).toBeNull();
  });
  it('accepts a publishable key', () => {
    expect(
      readPublicConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc', VITE_POWERSYNC_URL: 'https://x.powersync.journeyapps.com' }),
    ).toMatchObject({ supabaseUrl: 'https://x.supabase.co' });
  });
  it('refuses a secret key', () => {
    expect(() =>
      readPublicConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc' }),
    ).toThrow('secret');
  });
  it('refuses an older secret key too, which says what it is inside', () => {
    const key = (role: string) => `x.${btoa(JSON.stringify({ role }))}.x`;
    const env = (role: string) => ({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: key(role), VITE_POWERSYNC_URL: 'https://y' });
    expect(() => readPublicConfig(env('service_role'))).toThrow('secret');
    expect(readPublicConfig(env('anon'))).not.toBeNull();
  });
  it('stays on made-up people until all three values are there', () => {
    expect(readPublicConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc' })).toBeNull();
  });
});

describe('what screens change, as rows', () => {
  const row = (id: string, more: object = {}) => ({ ...fullRow('leads', { id, owner_id: 'me', created_at: 'a', updated_at: 'a', name: id }), ...more });
  it('finds only what is different', () => {
    const [a, b] = [row('a'), row('b')];
    const was = { leads: [a, b] };
    expect(isEmpty(diffRows(was, { leads: was.leads }))).toBe(true);
    // The same values in a new object is not a change, and neither is only the time.
    expect(isEmpty(diffRows(was, { leads: [{ ...a, updated_at: 'z' }, b] }))).toBe(true);
    const c = row('c');
    expect(diffRows(was, { leads: [{ ...a, notes: 'x', updated_at: 'z' }, c] })).toEqual({ insert: { leads: [c] }, update: { leads: [{ id: 'a', patch: { notes: 'x', updated_at: 'z' } }] }, remove: { leads: ['b'] } });
  });
  it('writes people before their visits, and whoever sent someone before them', () => {
    const at = (t: string) => PARENTS_FIRST.indexOf(t as (typeof PARENTS_FIRST)[number]);
    for (const [first, then] of [['leads', 'appointments'], ['appointments', 'visits'], ['visits', 'sales'], ['places', 'doors'], ['scripts', 'script_steps'], ['route_days', 'route_stops'], ['source_docs', 'appointments']]) expect(at(first!)).toBeLessThan(at(then!));
    expect(PARENTS_FIRST).toHaveLength(Object.keys(syncedTables).length);
    expect(selfFirst('leads', [row('kid', { sponsor_lead_id: 'dad' }), row('dad', { sponsor_lead_id: 'kid' }), row('x')]).map((r) => r.id)).toEqual(['dad', 'kid', 'x']);
  });
});

it('puts the server’s times the way the app writes them', () => {
  const at = (v: string) => readRow({ id: 'x', created_at: v }).created_at;
  for (const v of ['2026-12-24 17:05:09.123456Z', '2026-12-24T17:05:09.123456+00:00', '2026-12-24 17:05:09.123+00', '2026-12-24 12:05:09.123-05']) expect(at(v)).toBe('2026-12-24T17:05:09.123Z');
  expect(at('2026-12-24 17:05:09Z')).toBe('2026-12-24T17:05:09.000Z');
  expect(readRow({ id: 'x', name: '2026-12-24 17:05:09Z', day: '2026-12-24' })).toMatchObject({ name: '2026-12-24 17:05:09Z', day: '2026-12-24' });
});

it('sorts what went wrong: wait, or turned down', () => {
  const say = (code: string, status = 400, message = '') => sortFault({ code, message }, status);
  expect([say('', 0, 'TypeError: Failed to fetch'), say('', 540), say('PT401', 401), say('PGRST301', 401), say('PT426', 426), say('PGRST202', 404), say('XX000', 500), say('57014', 500)]).toEqual(['offline', 'paused', 'signin', 'signin', 'setup', 'setup', 'server', 'server']);
  for (const code of ['23503', '23514', '22P02', '42501', 'PT409']) expect(say(code)).toBe('refused');
});

it('a paused or busy account never ends a sign-in', async () => {
  const was = globalThis.fetch;
  const answer = (status: number) => (globalThis.fetch = (async () => new Response(null, { status })) as typeof fetch);
  try {
    for (const status of [540, 429]) {
      answer(status);
      await expect(patientFetch('https://x.supabase.co/auth/v1/token?grant_type=refresh_token')).rejects.toThrow(TypeError);
      expect((await patientFetch('https://x.supabase.co/rest/v1/rpc/apply_upload')).status).toBe(status);
    }
    answer(400);
    expect((await patientFetch('https://x.supabase.co/auth/v1/token')).status).toBe(400);
  } finally {
    globalThis.fetch = was;
  }
});
