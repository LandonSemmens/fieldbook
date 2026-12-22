-- Fieldbook Phase 4: the connector for his own Claude and Gemini apps, and "AI changes".
--
-- An AI app signs in as him (Supabase's OAuth server), so the row rules already
-- keep it to his rows. This file adds what row rules alone don't give:
--   * an AI app can't delete anything, in any table or in the photo bucket;
--   * an AI app can write only through connector_apply(), which does the write
--     and its "AI changes" entry in one transaction, or neither;
--   * the before and after values in that entry are read from the real rows
--     here, not taken from the caller.
-- An AI app's token carries a client_id. The Fieldbook apps' own sign-in doesn't.

-- ---------------------------------------------------------------- reversible hide

-- Undoing something an AI app added hides it. Bookings, callbacks, people and
-- facts already have a way to be taken off without being deleted.
alter table public.call_attempts add column hidden_at timestamptz;
alter table public.visits add column hidden_at timestamptz;
alter table public.source_docs add column hidden_at timestamptz;
alter table public.doors add column hidden_at timestamptz;
alter table public.sales add column hidden_at timestamptz;

-- ---------------------------------------------------------------- new tables

create table public.ai_changes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  assistant text not null check (assistant in ('claude', 'gemini', 'claude_code', 'other')),
  tool text not null,
  kind text not null default 'change' check (kind in ('change', 'nothing')),
  summary text not null,
  before_text text,
  after_text text,
  touched text not null,
  undone_at timestamptz,
  undo text
);

create table public.ai_apps (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  client_id text not null,
  name text not null,
  assistant text not null check (assistant in ('claude', 'gemini', 'claude_code', 'other'))
);

create index ai_changes_owner_idx on public.ai_changes (owner_id, created_at);
create index ai_apps_client_idx on public.ai_apps (owner_id, client_id);

-- The same four policies, updated_at trigger and grants as every other table.
do $$
declare
  t text;
begin
  foreach t in array array['ai_changes', 'ai_apps'] loop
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

alter publication powersync add table public.ai_changes, public.ai_apps;

-- ---------------------------------------------------------------- limits on AI apps

create function public.is_ai_app() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'client_id', '') <> ''
$$;

-- True for him, and for an AI app only while connector_apply() is running.
create function public.may_write() returns boolean
language sql stable set search_path = '' as $$
  select not public.is_ai_app() or coalesce(current_setting('fieldbook.connector_write', true), '') = 'on'
$$;

-- Adds the limits to a table. Every new table needs one line: select public.limit_ai_apps('the_table');
create function public.limit_ai_apps(t text) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('create policy %I on public.%I as restrictive for insert to authenticated with check ((select public.may_write()))', t || '_ai_insert', t);
  execute format('create policy %I on public.%I as restrictive for update to authenticated using ((select public.may_write())) with check ((select public.may_write()))', t || '_ai_update', t);
  execute format('create policy %I on public.%I as restrictive for delete to authenticated using (not (select public.is_ai_app()))', t || '_ai_delete', t);
end $$;
revoke all on function public.limit_ai_apps(text) from public, anon, authenticated;

select public.limit_ai_apps(t) from unnest(array[
  'leads', 'call_attempts', 'callbacks', 'appointments', 'visits', 'source_docs', 'route_days', 'route_stops',
  'scripts', 'script_steps', 'day_sheets', 'places', 'doors', 'sales', 'facts', 'message_templates', 'ai_changes'
]) as t;

-- Which app is which is his to say, on the approval page. Never an AI app's.
create policy ai_apps_ai_insert on public.ai_apps as restrictive for insert to authenticated with check (not (select public.is_ai_app()));
create policy ai_apps_ai_update on public.ai_apps as restrictive for update to authenticated using (not (select public.is_ai_app()));
create policy ai_apps_ai_delete on public.ai_apps as restrictive for delete to authenticated using (not (select public.is_ai_app()));

-- AI apps may look at a sheet photo, and that is all.
create policy "sheet photos: ai apps add nothing" on storage.objects as restrictive for insert to authenticated
  with check (not (select public.is_ai_app()));
create policy "sheet photos: ai apps change nothing" on storage.objects as restrictive for update to authenticated
  using (not (select public.is_ai_app()));
create policy "sheet photos: ai apps remove nothing" on storage.objects as restrictive for delete to authenticated
  using (not (select public.is_ai_app()));

-- ---------------------------------------------------------------- the one way in

-- p_ops: [{"table", "op": "insert"|"update", "id", "values": {...}, "expect": {...}}], from packages/core/src/ai-changes.ts toOps().
-- "expect" is what the tool saw when it decided. If a row has changed since, nothing is written and the tool looks again.
-- Runs as the signed-in user, so every row rule still applies.
create function public.connector_apply(p_id uuid, p_tool text, p_summary text, p_before text, p_after text, p_ops jsonb)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  who text;
  step jsonb;
  tbl text;
  what text;
  row_id uuid;
  vals jsonb;
  want jsonb;
  old_row jsonb;
  new_row jsonb;
  cols text;
  keys text[];
  touched jsonb := '[]'::jsonb;
begin
  if me is null or not public.is_ai_app() then
    raise exception 'Only a connected AI app uses this.' using errcode = 'PT403';
  end if;
  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) > 200 then
    raise exception 'Too much at once.' using errcode = 'PT400';
  end if;
  -- One change at a time, so two apps can't both take the last seat.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text, 4));
  perform pg_catalog.set_config('fieldbook.connector_write', 'on', true);

  for step in select value from jsonb_array_elements(p_ops) loop
    tbl := step ->> 'table';
    what := step ->> 'op';
    row_id := (step ->> 'id')::uuid;
    vals := step -> 'values';

    -- What an AI app can do to each table. There is no delete, and a saved fact can't be brought back or reworded.
    if not (
      (what = 'insert' and tbl in ('leads', 'call_attempts', 'callbacks', 'appointments', 'visits', 'sales', 'facts', 'doors', 'source_docs', 'route_days', 'route_stops'))
      or (what = 'update' and tbl in ('leads', 'callbacks', 'appointments', 'doors', 'source_docs', 'route_stops'))
    ) then
      raise exception 'An AI app can''t do that.' using errcode = 'PT403';
    end if;

    select array_agg(k), string_agg(format('%I', k), ', ') into keys, cols from jsonb_object_keys(vals) as k;
    if keys is null or keys && array['id', 'owner_id', 'created_at', 'updated_at', 'hidden_at', 'undone_at'] or exists (
      select 1 from unnest(keys) as k
      where not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = tbl and c.column_name = k)
    ) then
      raise exception 'An AI app can''t set that.' using errcode = 'PT403';
    end if;
    -- A sheet is only ever put on the board by him, on the check screen.
    if tbl = 'source_docs' and (vals ->> 'status' = 'confirmed' or vals ->> 'confirmed_at' is not null or vals ->> 'storage_path' is not null) then
      raise exception 'Only he can confirm a sheet.' using errcode = 'PT403';
    end if;

    if what = 'insert' then
      execute format('insert into public.%1$I (id, owner_id, %2$s) select $1, $2, %2$s from jsonb_populate_record(null::public.%1$I, $3)', tbl, cols)
        using row_id, me, vals;
      old_row := null;
    else
      execute format('select to_jsonb(t) from public.%I t where t.id = $1 for update', tbl) into old_row using row_id;
      want := coalesce(step -> 'expect', '{}'::jsonb);
      execute format('select to_jsonb(r) from jsonb_populate_record(null::public.%I, $1) r', tbl) into new_row using want;
      if old_row is null or exists (select 1 from jsonb_object_keys(want) as k where old_row -> k is distinct from new_row -> k) then
        raise exception 'stale' using errcode = 'PT409';
      end if;
      if tbl = 'source_docs' and old_row ->> 'status' = 'confirmed' then
        raise exception 'That sheet is already confirmed.' using errcode = 'PT403';
      end if;
      -- An AI app can put these on. Only he takes them off.
      if (tbl = 'leads' and ((old_row ->> 'do_not_call' = '1' and vals ->> 'do_not_call' = '0') or (old_row ->> 'do_not_contact' = '1' and vals ->> 'do_not_contact' = '0')))
        or (tbl = 'doors' and old_row ->> 'status' = 'dont_knock' and coalesce(vals ->> 'status', 'dont_knock') <> 'dont_knock') then
        raise exception 'Only you can take that mark off, in the app.' using errcode = 'PT403';
      end if;
      execute format('update public.%1$I set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1)) where id = $2', tbl, cols)
        using vals, row_id;
      select array_agg(distinct k) into keys from (select unnest(keys) as k union select jsonb_object_keys(want)) u;
    end if;

    execute format('select to_jsonb(t) from public.%I t where t.id = $1', tbl) into new_row using row_id;
    if new_row is null then
      raise exception 'stale' using errcode = 'PT409';
    end if;
    touched := touched || jsonb_build_array(jsonb_build_object(
      'table', tbl, 'op', what, 'id', row_id,
      'before', case when old_row is null then null else (select jsonb_object_agg(k, old_row -> k) from unnest(keys) as k) end,
      'after', (select jsonb_object_agg(k, new_row -> k) from unnest(keys) as k)
    ));

    -- The app's rules already refuse these. This is the second lock on the same door.
    if what = 'insert' and tbl in ('callbacks', 'appointments') and exists (
      select 1 from public.leads l
      where l.id = (new_row ->> 'lead_id')::uuid
        and (l.do_not_contact = 1 or (l.do_not_call = 1 and (tbl = 'callbacks' or new_row ->> 'kind' = 'virtual')))
    ) then
      raise exception 'They are marked Do not call or Do not contact.' using errcode = 'PT403';
    end if;
    -- A row can only point at his own people.
    if new_row ->> 'lead_id' is not null and not exists (select 1 from public.leads l where l.id = (new_row ->> 'lead_id')::uuid) then
      raise exception 'stale' using errcode = 'PT409';
    end if;
  end loop;

  if exists (
    select 1
    from jsonb_array_elements(touched) as x
    join public.appointments a on x ->> 'table' = 'appointments' and a.id = (x ->> 'id')::uuid
    join public.appointments b on b.day = a.day and b.slot = a.slot and b.seat = a.seat and b.id <> a.id
    where a.status not in ('cancelled', 'rescheduled') and b.status not in ('cancelled', 'rescheduled')
  ) then
    raise exception 'That seat is already booked.' using errcode = 'PT409';
  end if;

  select a.assistant into who from public.ai_apps a where a.client_id = auth.jwt() ->> 'client_id' order by a.created_at desc limit 1;
  insert into public.ai_changes (id, owner_id, assistant, tool, kind, summary, before_text, after_text, touched)
  values (p_id, me, coalesce(who, 'other'), p_tool, case when jsonb_array_length(touched) = 0 then 'nothing' else 'change' end, p_summary, p_before, p_after, touched::text);

  perform pg_catalog.set_config('fieldbook.connector_write', '', true);
end $$;

revoke all on function public.connector_apply(uuid, text, text, text, text, jsonb) from public, anon;
grant execute on function public.connector_apply(uuid, text, text, text, text, jsonb) to authenticated;
