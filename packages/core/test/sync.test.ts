import { ColumnType } from '@powersync/common';
import { describe, expect, it } from 'vitest';
import { readPublicConfig } from '../src/sync/auth';
import { AppSchema } from '../src/sync/powersync-schema';
import { syncedTables } from '../src/schema';

describe('PowerSync client schema', () => {
  const tables = new Map(AppSchema.tables.map((t) => [t.name, t]));

  it('has every synced table', () => {
    expect([...tables.keys()].sort()).toEqual(Object.keys(syncedTables).sort());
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
      readPublicConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc' }),
    ).toMatchObject({ supabaseUrl: 'https://x.supabase.co' });
  });
  it('refuses a secret key', () => {
    expect(() =>
      readPublicConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc' }),
    ).toThrow('secret');
  });
});
