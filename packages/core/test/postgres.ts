/**
 * A real Postgres (PGlite, inside the test) with every migration applied in
 * order, and just enough of Supabase around it: auth.users, auth.uid(),
 * auth.jwt(), the storage tables and the two roles.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const migrations = join(dirname(fileURLToPath(import.meta.url)), '../../../backend/supabase/migrations');

const SUPABASE = `
create role anon; create role authenticated;
create schema auth; create schema storage;
grant usage on schema auth, storage, public to anon, authenticated;
create table auth.users (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant select, insert, update, delete on storage.objects to authenticated;
`;

export const ME = '00000000-0000-4000-8000-0000000000aa';
export const SOMEBODY = '00000000-0000-4000-8000-0000000000bb';
export const CLAUDE = 'client-claude';

export interface Session {
  sub: string;
  /** Set for an AI app's token. */
  client_id?: string;
}

export async function database() {
  const pg = await PGlite.create({ extensions: { pgcrypto } });
  await pg.exec(SUPABASE);
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await pg.exec(readFileSync(join(migrations, f), 'utf8'));
  await pg.query('insert into auth.users values ($1), ($2)', [ME, SOMEBODY]);

  /** Runs as a signed-in user, the way the API does: one transaction, the row rules on. */
  const as = <T extends object = Record<string, unknown>>(session: Session | null, sql: string, params: unknown[] = []) =>
    pg.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(session ? { ...session, role: 'authenticated' } : {})]);
      await tx.exec(`set local role ${session ? 'authenticated' : 'anon'}`);
      return (await tx.query<T>(sql, params)).rows;
    });
  return { pg, as };
}
export type Database = Awaited<ReturnType<typeof database>>;
