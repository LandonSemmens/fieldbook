/**
 * The Drizzle schema (the device's local copy) and the Postgres migration (the
 * server) must describe the same tables and columns, or sync breaks quietly.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTableConfig } from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from 'vitest';
import { syncedTables } from '../src/schema';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '../../../backend/supabase/migrations');
const sql = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(join(migrationsDir, f), 'utf8'))
  .join('\n');
const syncRules = readFileSync(join(here, '../../../backend/powersync/sync-rules.yaml'), 'utf8');

interface SqlColumn {
  name: string;
  notNull: boolean;
}

function sqlTables(): Map<string, SqlColumn[]> {
  const out = new Map<string, SqlColumn[]>();
  for (const m of sql.matchAll(/create table public\.(\w+) \(\n([\s\S]*?)\n\);/g)) {
    const cols = m[2]!
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^[a-z_]+ /.test(l) && !l.startsWith('check '))
      .map((l) => ({ name: l.split(' ')[0]!, notNull: /not null|primary key/.test(l) }));
    out.set(m[1]!, cols);
  }
  // Later migrations change earlier tables. Column changes are written one per statement.
  for (const m of sql.matchAll(/^alter table public\.(\w+) add column (\w+) ([^;]+);/gm))
    out.get(m[1]!)!.push({ name: m[2]!, notNull: /not null/.test(m[3]!) });
  for (const m of sql.matchAll(/^alter table public\.(\w+) alter column (\w+) drop not null;/gm))
    out.get(m[1]!)!.find((c) => c.name === m[2])!.notNull = false;
  return out;
}

describe('schema parity', () => {
  const server = sqlTables();
  const local = Object.values(syncedTables).map((t) => getTableConfig(t));

  it('has the same tables on both sides', () => {
    expect([...server.keys()].sort()).toEqual(local.map((t) => t.name).sort());
  });

  for (const table of local) {
    it(`${table.name}: same columns and required-ness`, () => {
      const serverCols = server.get(table.name)!;
      expect(serverCols.map((c) => c.name).sort()).toEqual(table.columns.map((c) => c.name).sort());
      for (const col of table.columns) {
        const s = serverCols.find((c) => c.name === col.name)!;
        expect({ column: col.name, notNull: s.notNull }).toEqual({ column: col.name, notNull: col.notNull });
      }
    });

    it(`${table.name}: has an owner, row rules and is synced`, () => {
      expect(table.columns.map((c) => c.name)).toContain('owner_id');
      expect(sql).toContain(`'${table.name}'`); // in the row-level security loop
      expect(sql).toMatch(new RegExp(`public\\.${table.name}[,;]`)); // in the publication
      expect(syncRules).toContain(`SELECT * FROM ${table.name} WHERE owner_id = bucket.owner_id`);
    });
  }

  it('server checks allow exactly the values the app uses', () => {
    // The last check written for a column wins (a later migration may replace it).
    const allowed = (column: string, table: string) => {
      const scope = sql.split(/(?=^(?:create|alter) table )/m).filter((s) => s.startsWith(`create table public.${table} `) || s.startsWith(`alter table public.${table} `));
      const found = scope.flatMap((s) => [...s.matchAll(new RegExp(`\\b${column} in \\(([^)]*)\\)`, 'g'))].map((m) => m[1]!));
      return found.at(-1)?.split(',').map((v) => v.trim().replace(/'/g, ''));
    };
    let checked = 0;
    for (const table of local)
      for (const col of table.columns) {
        if (!col.enumValues?.length) continue;
        checked++;
        expect({ col: `${table.name}.${col.name}`, values: allowed(col.name, table.name) }).toEqual({
          col: `${table.name}.${col.name}`,
          values: col.enumValues,
        });
      }
    expect(checked).toBeGreaterThan(15);
  });

  it('never stores a password or key in the migrations', () => {
    expect(sql).not.toMatch(/password\s+'/i);
    expect(sql).not.toMatch(/service_role|sb_secret_/i);
  });
});
