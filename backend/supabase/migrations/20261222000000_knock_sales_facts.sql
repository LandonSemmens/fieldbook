-- Fieldbook Phase 2b: knocking, sales, good-to-know facts, message wording,
-- virtual calls and the 1-year check-in.
-- Run after 20261221000000_foundations.sql. Same conventions as that file.
-- Column changes are one per statement so schema-parity.test.ts can read them.

-- ---------------------------------------------------------------- changed tables

-- 1-year check-in: the date is always worked out from last_met_at, never typed.
alter table public.leads add column last_met_at timestamptz;
alter table public.leads add column checkin_later_until date;

-- Visit, virtual, a COD form to sign, or OPAI.
alter table public.appointments add column kind text not null default 'visit' check (kind in ('visit', 'virtual', 'cod', 'opai'));
-- Sitting down on the spot, "Start one now" and forms to sign are on the day without a seat.
alter table public.appointments alter column slot drop not null;
alter table public.appointments alter column seat drop not null;
alter table public.appointments add constraint appointments_slot_and_seat check ((slot is null) = (seat is null));

-- The six outcomes replace the first four.
alter table public.visits add column met integer not null default 0 check (met in (0, 1));
alter table public.visits drop constraint visits_outcome_check;
update public.visits set
  met = case when outcome in ('sold', 'seen_thinking') then 1 else 0 end,
  outcome = case outcome when 'sold' then 'closed' when 'seen_thinking' then 'thinking' when 'not_home' then 'no_show' else outcome end;
alter table public.visits add constraint visits_outcome_check
  check (outcome in ('closed', 'no_show', 'thinking', 'reschedule', 'cod_signed', 'opai_signed'));

-- ---------------------------------------------------------------- new tables

create table public.places (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  kind text not null check (kind in ('complex', 'street')),
  name text not null,
  address text,
  lat double precision,
  lng double precision,
  buildings text,
  archived_at timestamptz
);

create table public.doors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  place_id uuid not null references public.places (id) on delete cascade,
  building text,
  unit text not null,
  address text not null,
  lat double precision,
  lng double precision,
  name text,
  phone text,
  status text not null default 'open' check (status in ('open', 'not_home', 'come_back', 'not_interested', 'dont_knock', 'booked', 'closed')),
  try_again integer not null default 0 check (try_again in (0, 1)),
  come_back_date date,
  last_knock_at timestamptz,
  notes text,
  lead_id uuid references public.leads (id) on delete set null
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  visit_id uuid references public.visits (id) on delete set null,
  at timestamptz not null,
  kind text not null default 'new' check (kind in ('new', 'cod', 'opai')),
  adp integer not null default 0 check (adp >= 0),
  dc integer not null default 0 check (dc >= 0),
  wk integer not null default 0 check (wk >= 0),
  refs integer not null default 0 check (refs >= 0),
  bb double precision check (bb >= 0),
  virtual integer not null default 0 check (virtual in (0, 1))
);

create table public.facts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  kind text not null check (kind in ('family', 'pet', 'work', 'hobby', 'date', 'other')),
  text text not null,
  source text not null default 'typed' check (source in ('call', 'typed', 'assistant')),
  callreview_call_id text,
  call_at_s integer check (call_at_s >= 0),
  undone_at timestamptz
);

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  outcome text not null check (outcome in ('closed', 'no_show', 'thinking', 'reschedule', 'cod_signed', 'opai_signed')),
  body text not null
);

-- ---------------------------------------------------------------- indexes

create index leads_last_met_idx on public.leads (owner_id, last_met_at);
create index appointments_kind_idx on public.appointments (owner_id, kind, status, day);
create index places_owner_idx on public.places (owner_id);
create index doors_place_idx on public.doors (place_id, building, unit);
create index doors_owner_idx on public.doors (owner_id, status);
create index doors_lead_idx on public.doors (lead_id);
create index sales_owner_idx on public.sales (owner_id, at);
create index sales_lead_idx on public.sales (lead_id);
create index facts_lead_idx on public.facts (lead_id);
create index message_templates_owner_idx on public.message_templates (owner_id, outcome);

-- ---------------------------------------------------------------- owner rules

-- The same four policies, updated_at trigger and grants as every other table.
do $$
declare
  t text;
begin
  foreach t in array array['places', 'doors', 'sales', 'facts', 'message_templates'] loop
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
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- PowerSync

alter publication powersync add table
  public.places, public.doors, public.sales, public.facts, public.message_templates;
