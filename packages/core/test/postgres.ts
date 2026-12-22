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
create role anon; create role authenticated; create role supabase_auth_admin;
create schema auth; create schema storage;
grant usage on schema auth, storage, public to anon, authenticated;
create table auth.users (id uuid primary key, email text unique);
create table auth.sessions (id uuid primary key, user_id uuid not null references auth.users (id) on delete cascade, created_at timestamptz default now(), updated_at timestamptz, user_agent text);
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
  /** Which sign-in this is, for tests that sign one out. */
  session_id?: string;
  /** How they signed in. */
  amr?: unknown;
}

export async function database() {
  const pg = await PGlite.create({ extensions: { pgcrypto } });
  await pg.exec(SUPABASE);
  for (const f of readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) await pg.exec(readFileSync(join(migrations, f), 'utf8'));
  /** The way someone really joins: invited, then an account made by the sign-in service. */
  const invite = async (id: string, email: string, name: string, role: 'admin' | 'agent' = 'agent') => {
    await pg.query('insert into private.invites (email, name, role) values ($1, $2, $3)', [email, name, role]);
    await pg.query('insert into auth.users (id, email) values ($1, $2)', [id, email]);
  };
  await invite(ME, 'me@example.com', 'Riley Hart');
  await invite(SOMEBODY, 'somebody@example.com', 'Sam Okafor');

  /** Runs as a signed-in user, the way the API does: one transaction, the row rules on. */
  const as = <T extends object = Record<string, unknown>>(session: Session | null, sql: string, params: unknown[] = []) =>
    pg.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(session ? { ...session, role: 'authenticated' } : {})]);
      await tx.exec(`set local role ${session ? 'authenticated' : 'anon'}`);
      return (await tx.query<T>(sql, params)).rows;
    });
  return { pg, as, invite };
}
export type Database = Awaited<ReturnType<typeof database>>;
