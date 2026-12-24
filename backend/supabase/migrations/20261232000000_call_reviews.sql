-- Calls Call Review recorded on the PC: the details and the words, never the audio (Phase 7).
-- The PC writes these rows and every device reads them. The audio file stays on the PC and is not in this table.
-- An AI app can read them (so it can find "good to know" in a call) but cannot write them: limit_ai_apps below.

create table public.call_reviews (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  callreview_call_id text not null,
  lead_id uuid references public.leads (id) on delete set null,
  lead_name text,
  started_at text not null,
  seconds integer not null default 0,
  status text not null default 'ready' check (status in ('recording', 'transcribing', 'ready', 'needs_transcript')),
  outcome text,
  script_name text,
  talk_share integer,
  numbers text,
  summary text,
  transcript text,
  edited integer not null default 0
);

-- One row per recorded call per person: the PC upserts by this key.
create unique index call_reviews_call_idx on public.call_reviews (owner_id, callreview_call_id);
create index call_reviews_lead_idx on public.call_reviews (owner_id, lead_id);

do $$
declare
  t text;
begin
  foreach t in array array['call_reviews'] loop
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

alter publication powersync add table public.call_reviews;

select public.limit_ai_apps('call_reviews');

-- What sync needs on any table made since (20261228000000_sync.sql).
select private.sync_ready();
