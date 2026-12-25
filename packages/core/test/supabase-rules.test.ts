import { expect, it } from 'vitest';
import { database } from './postgres';

// Supabase loads "safeupdate" for everyone who comes in through the app: an update or delete that doesn't say which rows is refused.
it('no function changes a whole table without saying so', async () => {
  const db = await database();
  const { rows } = await db.pg.query<{ name: string; body: string }>("select n.nspname || '.' || p.proname as name, p.prosrc as body from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private')");
  const bad = rows.flatMap(({ name, body }) =>
    [...body.replace(/--[^\n]*/g, '').matchAll(/(?:^|[;\s'(])((?:update\s+[\w.%]+\s+(?:\w+\s+)?set|delete\s+from)\s[^;]*)/gi)].filter((m) => !/\bwhere\b/i.test(m[1]!) && !/do\s+update\s+set/i.test(m[0])).map((m) => `${name}: ${m[1]!.slice(0, 80)}`),
  );
  expect(rows.length).toBeGreaterThan(20);
  expect(bad).toEqual([]);
}, 60_000);
