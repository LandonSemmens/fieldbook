-- His settings: one row per person (packages/core/src/settings.ts). Only he writes it.
-- The groups are JSON in `body`: schedule, GroupMe messages, reminders, look, menus,
-- lists, outcomes, driving and the printed sheet. Only the groups he changed are stored,
-- so a default the app improves later reaches everyone who never changed it.

create table public.settings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  body text not null
);

-- One row each. A second device that starts before the first one has synced would add another; the app reads the newest.
create index settings_owner_idx on public.settings (owner_id, updated_at);

-- The same four policies, updated_at trigger and grants as every other table.
do $$
declare
  t text;
begin
  foreach t in array array['settings'] loop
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

alter publication powersync add table public.settings;

-- No connector tool reads or writes this table, and the database turns an AI app's write away.
select public.limit_ai_apps('settings');
