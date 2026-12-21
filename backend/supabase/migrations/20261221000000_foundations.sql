-- Fieldbook foundations (Phase 2).
-- Mirrors packages/core/src/schema.ts; packages/core/test/schema-parity.test.ts
-- fails if a table or column is in one and not the other.
--
-- Conventions
--   * Every row has owner_id = the Supabase user. Row-level security lets a
--     signed-in user see and change only their own rows. A team can join
--     later without reshaping the data.
--   * Types are chosen so PowerSync's local SQLite copy needs no conversion:
--     flags are integer 0/1, dates are `date` ('YYYY-MM-DD'), clock times are
--     text 'HH:MM'.
--   * The connector never deletes for real: leads are archived (archived_at).

create extension if not exists pgcrypto;

-- updated_at is kept honest on the server too.
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- tables

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  phone text,
  address text,
  lat double precision,
  lng double precision,
  geo_source text check (geo_source in ('census', 'ors', 'pin')),
  possible integer not null default 0 check (possible in (0, 1)),
  sponsor_lead_id uuid references public.leads (id) on delete set null,
  sponsor_text text,
  spot_it text,
  notes text,
  lead_type text not null default 'referral' check (lead_type in ('referral', 'pos', 'callback', 'reschedule', 'door')),
  source text not null default 'call' check (source in ('call', 'sheet', 'door', 'assistant')),
  do_not_contact integer not null default 0 check (do_not_contact in (0, 1)),
  archived_at timestamptz
);

create table public.call_attempts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  at timestamptz not null,
  outcome text not null check (outcome in ('booked', 'callback', 'no_answer', 'voicemail', 'not_interested', 'wrong_number')),
  notes text,
  script_id uuid,
  callreview_call_id text,
  duration_s integer
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  day date not null,
  slot text not null check (slot ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  seat integer not null check (seat between 1 and 3),
  exact_time text check (exact_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  length_min integer not null default 45 check (length_min between 5 and 240),
  address text,
  status text not null default 'booked' check (status in ('booked', 'done', 'no_show', 'rescheduled', 'cancelled')),
  rescheduled_from uuid references public.appointments (id) on delete set null,
  source_doc_id uuid,
  notes text
);

create table public.callbacks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  due_date date not null,
  due_time text check (due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  status text not null default 'open' check (status in ('open', 'booked', 'done', 'missed', 'cancelled')),
  note text,
  closed_at timestamptz,
  appointment_id uuid references public.appointments (id) on delete set null
);

create table public.visits (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  appointment_id uuid references public.appointments (id) on delete set null,
  at timestamptz not null,
  outcome text not null check (outcome in ('sold', 'seen_thinking', 'not_home', 'reschedule')),
  notes text,
  next_step text
);

create table public.source_docs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sheet_date date,
  storage_path text,
  status text not null default 'to_read' check (status in ('to_read', 'read', 'confirmed')),
  reader text check (reader in ('vision', 'ollama', 'gemini', 'assistant', 'manual')),
  confirmed_at timestamptz,
  delete_after date
);

alter table public.appointments
  add constraint appointments_source_doc_fk foreign key (source_doc_id) references public.source_docs (id) on delete set null;

create table public.route_days (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  day date not null,
  start_address text,
  start_lat double precision,
  start_lng double precision,
  planner text not null default 'rough' check (planner in ('rough', 'ors')),
  planned_at timestamptz
);

create table public.route_stops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  route_day_id uuid not null references public.route_days (id) on delete cascade,
  ord integer not null,
  arrival text check (arrival ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  window_start text check (window_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  window_end text check (window_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  locked integer not null default 0 check (locked in (0, 1)),
  appointment_id uuid references public.appointments (id) on delete cascade,
  lead_id uuid references public.leads (id) on delete cascade,
  status text not null default 'planned' check (status in ('planned', 'done', 'skipped')),
  check (appointment_id is not null or lead_id is not null)
);

create table public.scripts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null,
  lead_types text not null default '',
  sort integer not null default 0
);

alter table public.call_attempts
  add constraint call_attempts_script_fk foreign key (script_id) references public.scripts (id) on delete set null;

create table public.script_steps (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  script_id uuid not null references public.scripts (id) on delete cascade,
  ord integer not null,
  title text not null,
  line text not null
);

create table public.day_sheets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  day date not null,
  why_line text,
  printed_at timestamptz
);

-- ---------------------------------------------------------------- indexes

create index leads_owner_idx on public.leads (owner_id);
create index leads_phone_idx on public.leads (owner_id, phone);
create index call_attempts_lead_idx on public.call_attempts (lead_id, at);
create index call_attempts_owner_idx on public.call_attempts (owner_id, at);
create index callbacks_due_idx on public.callbacks (owner_id, status, due_date);
create index callbacks_lead_idx on public.callbacks (lead_id);
create index appointments_day_idx on public.appointments (owner_id, day, slot);
create index appointments_lead_idx on public.appointments (lead_id);
create index visits_lead_idx on public.visits (lead_id, at);
create index source_docs_owner_idx on public.source_docs (owner_id, status);
create index route_days_day_idx on public.route_days (owner_id, day);
create index route_stops_day_idx on public.route_stops (route_day_id, ord);
create index scripts_owner_idx on public.scripts (owner_id);
create index script_steps_script_idx on public.script_steps (script_id, ord);
create index day_sheets_day_idx on public.day_sheets (owner_id, day);

-- ---------------------------------------------------------------- owner rules

-- One loop so every table gets the same four policies and the updated_at trigger.
do $$
declare
  t text;
begin
  foreach t in array array[
    'leads', 'call_attempts', 'callbacks', 'appointments', 'visits', 'source_docs',
    'route_days', 'route_stops', 'scripts', 'script_steps', 'day_sheets'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (owner_id = (select auth.uid()))',
      t || '_select_own', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (owner_id = (select auth.uid()))',
      t || '_insert_own', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))',
      t || '_update_own', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (owner_id = (select auth.uid()))',
      t || '_delete_own', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.touch_updated_at()',
      t || '_touch', t);
    -- Nobody signed out gets anything.
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- PowerSync

-- PowerSync reads changes from this publication (logical replication).
-- The replication role and its password are made by hand, once, with
-- backend/setup/powersync_role.sql; no password lives in this repo.
create publication powersync for table
  public.leads, public.call_attempts, public.callbacks, public.appointments, public.visits,
  public.source_docs, public.route_days, public.route_stops, public.scripts,
  public.script_steps, public.day_sheets;

-- ---------------------------------------------------------------- sheet photos

-- Private bucket for day-sheet photos (about 300 KB each after shrinking).
-- Each user's photos live under a folder named after their user id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sheet-photos', 'sheet-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "sheet photos: read own" on storage.objects for select to authenticated
  using (bucket_id = 'sheet-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "sheet photos: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'sheet-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "sheet photos: change own" on storage.objects for update to authenticated
  using (bucket_id = 'sheet-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "sheet photos: remove own" on storage.objects for delete to authenticated
  using (bucket_id = 'sheet-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
