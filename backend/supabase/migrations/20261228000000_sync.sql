-- Fieldbook Phase 5d: uploads from the apps.
--
-- A device keeps its own copy and works offline for days. What it changed goes up through one
-- function, apply_upload(), one change set per call:
--   * All of it or none of it. A booking never arrives without its callback closed.
--   * Sending the same one again (the answer got lost on the way) changes nothing and gives the same answer.
--   * It runs as the signed-in agent, so every row rule still decides what they may touch.
--   * Two devices changed the same person: fields only one of them changed are both kept. On the same
--     field the later EDIT wins, whichever device got a signal first.
--   * Two people ended up in one seat: the one arriving second stays on the day, at the same time,
--     without a seat, and the answer says so, so the agent is told.
--
-- Every new table with an owner_id needs one more line after it is made:
--   select private.sync_ready();
-- packages/core/test/sync-database.test.ts fails until it is there.

-- ---------------------------------------------------------------- when each field was last changed

create table private.edit_times (
  tbl text not null,
  row_id uuid not null,
  times jsonb not null default '{}'::jsonb,
  primary key (tbl, row_id)
);

-- Written on every change, whoever makes it: a device, an AI app, a hand-off.
create function private.keep_edit_times() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  at timestamptz := coalesce(nullif(current_setting('fieldbook.edited_at', true), '')::timestamptz, now());
  changed jsonb;
begin
  if tg_op = 'DELETE' then
    delete from private.edit_times where tbl = tg_table_name and row_id = old.id;
    return null;
  end if;
  select jsonb_object_agg(n.key, at) into changed
    from jsonb_each(to_jsonb(new)) n
    where n.key not in ('id', 'owner_id', 'created_at', 'updated_at') and n.value is distinct from to_jsonb(old) -> n.key;
  if changed is not null then
    insert into private.edit_times (tbl, row_id, times) values (tg_table_name, new.id, changed)
      on conflict (tbl, row_id) do update set times = edit_times.times || excluded.times;
  end if;
  return null;
end $$;

-- Gives every table with an owner the trigger above, and lets one change set write rows in any order
-- (a referral before the person who sent them). Safe to run again: it only does what is missing.
create function private.sync_ready() returns void
language plpgsql set search_path = '' as $$
declare
  r record;
begin
  for r in
    select c.table_name as t from information_schema.columns c join pg_catalog.pg_tables p on p.schemaname = 'public' and p.tablename = c.table_name
    where c.table_schema = 'public' and c.column_name = 'owner_id'
      and not exists (select 1 from pg_catalog.pg_trigger g where g.tgrelid = format('public.%I', c.table_name)::regclass and g.tgname = c.table_name || '_edit_times')
  loop
    execute format('create trigger %I after update or delete on public.%I for each row execute function private.keep_edit_times()', r.t || '_edit_times', r.t);
  end loop;
  for r in
    select k.conname, k.conrelid::regclass::text as t from pg_catalog.pg_constraint k
    where k.contype = 'f' and not k.condeferrable
      and k.connamespace = 'public'::regnamespace
      and exists (select 1 from pg_catalog.pg_class c where c.oid = k.confrelid and c.relnamespace = 'public'::regnamespace)
  loop
    execute format('alter table %s alter constraint %I deferrable initially immediate', case when r.t like '%.%' then r.t else 'public.' || r.t end, r.conname);
  end loop;
end $$;
select private.sync_ready();

-- ---------------------------------------------------------------- uploads already done

create table private.uploads (
  owner_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  at timestamptz not null default now(),
  answer jsonb not null,
  primary key (owner_id, key)
);

-- The three functions below only ever see the caller's own uploads and rows. apply_upload() runs as the agent,
-- who can't reach `private`, so these reach it for them. Like every such function, they turn AI apps away.
create function public.upload_answer(p_key text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need(false);
  return (select u.answer from private.uploads u where u.owner_id = auth.uid() and u.key = p_key);
end $$;

create function public.upload_done(p_key text, p_answer jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(false);
  if length(p_key) > 200 or pg_catalog.pg_column_size(p_answer) > 100000 then
    raise exception 'That change is too big to send.' using errcode = 'PT409';
  end if;
  insert into private.uploads (owner_id, key, answer) values (auth.uid(), p_key, p_answer) on conflict do nothing;
  -- A device retries within seconds or days, not months.
  delete from private.uploads where owner_id = auth.uid() and at < now() - interval '120 days';
end $$;

-- What is left of a change after taking out the fields that somebody edited later than it. The rest are marked as
-- edited then, even one that ends up the same: "Wednesday, still Wednesday" also beats an older "Thursday".
create function public.claim_fields(p_table text, p_id uuid, p_data jsonb, p_at timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t jsonb;
  mine boolean;
  kept jsonb;
  at timestamptz := least(p_at, now());
begin
  perform private.need(false);
  execute format('select exists (select 1 from public.%I where id = $1 and owner_id = $2)', p_table) into mine using p_id, auth.uid();
  if not mine then
    raise exception 'It was handed to someone else.' using errcode = 'PT409';
  end if;
  select e.times into t from private.edit_times e where e.tbl = p_table and e.row_id = p_id;
  select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb), jsonb_object_agg(d.key, at) into kept, t
    from jsonb_each(p_data) d where coalesce((t ->> d.key)::timestamptz, '-infinity') <= at;
  if t is not null then
    insert into private.edit_times (tbl, row_id, times) values (p_table, p_id, t) on conflict (tbl, row_id) do update set times = edit_times.times || excluded.times;
  end if;
  return kept;
end $$;

-- ---------------------------------------------------------------- the one way up

-- p_ops: [{"op": "PUT"|"PATCH"|"DELETE", "table", "id", "data": {...}}] in the order they were made. data.updated_at is when.
-- p_sent: the device's clock as it sends this, so a phone that runs ten minutes slow is still compared fairly.
-- Codes the app acts on: PT401 sign in again. PT409 this change can't go in any more. PT426 this database is
-- missing its latest setup file; the change waits.
create function public.apply_upload(p_key text, p_ops jsonb, p_sent timestamptz default now()) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  answer jsonb;
  notes jsonb := '[]'::jsonb;
  slow interval := now() - p_sent;
  step jsonb;
  tbl text;
  row_id uuid;
  vals jsonb;
  cols text;
  edited timestamptz;
  n int;
  seated uuid[] := '{}';
  x record;
begin
  if me is null or public.is_ai_app() or not public.may_use() then
    raise exception 'Sign in again.' using errcode = 'PT401';
  end if;
  if jsonb_typeof(p_ops) <> 'array' or jsonb_array_length(p_ops) > 5000 then
    raise exception 'That change is too big to send.' using errcode = 'PT409';
  end if;
  -- One change set at a time for each agent, the same lock their AI apps take.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text, 4));
  answer := public.upload_answer(p_key);
  if answer is not null then
    return answer;
  end if;
  set constraints all deferred;

  for step in select value from jsonb_array_elements(p_ops) loop
    tbl := step ->> 'table';
    row_id := (step ->> 'id')::uuid;
    if not exists (
      select 1 from pg_catalog.pg_publication_tables p
      join information_schema.columns c on c.table_schema = 'public' and c.table_name = p.tablename and c.column_name = 'owner_id'
      where p.pubname = 'powersync' and p.schemaname = 'public' and p.tablename = tbl
    ) then
      raise exception 'The database is missing % yet.', coalesce(tbl, 'a table') using errcode = 'PT426';
    end if;

    if step ->> 'op' = 'DELETE' then
      execute format('delete from public.%I where id = $1', tbl) using row_id;
      continue;
    end if;

    vals := coalesce(step -> 'data', '{}'::jsonb) - array['id', 'owner_id'];
    if exists (
      select 1 from jsonb_object_keys(vals) as k
      where not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = tbl and c.column_name = k)
    ) then
      raise exception 'The database is missing part of % yet.', tbl using errcode = 'PT426';
    end if;
    edited := least(coalesce((vals ->> 'updated_at')::timestamptz + slow, now()), now());

    execute format('select count(*) from public.%I where id = $1', tbl) into n using row_id;
    if n = 0 and step ->> 'op' = 'PUT' then
      select string_agg(format('%I', k), ', ') into cols from jsonb_object_keys(vals) as k;
      execute format('insert into public.%1$I (id, owner_id, %2$s) select $1, $2, %2$s from jsonb_populate_record(null::public.%1$I, $3)', tbl, cols) using row_id, me, vals;
    elsif n = 0 then
      raise exception 'It was taken out on another device, or handed to someone else.' using errcode = 'PT409';
    else
      vals := public.claim_fields(tbl, row_id, vals - array['created_at', 'updated_at'], edited);
      select string_agg(format('%I', k), ', ') into cols from jsonb_object_keys(vals) as k;
      if cols is not null then
        perform pg_catalog.set_config('fieldbook.edited_at', edited::text, true);
        execute format('update public.%1$I set (%2$s) = row(%3$s) from jsonb_populate_record(null::public.%1$I, $1) r where %1$I.id = $2', tbl, cols,
          (select string_agg(format('r.%I', k), ', ') from jsonb_object_keys(vals) as k)) using vals, row_id;
        perform pg_catalog.set_config('fieldbook.edited_at', '', true);
      end if;
    end if;
    if tbl = 'appointments' and vals ?| array['day', 'slot', 'seat', 'status'] then
      seated := seated || row_id;
    end if;
  end loop;

  -- One seat, two people. The one that just came in gives it up, and keeps its day and time.
  for x in
    select a.id, a.lead_id, a.day, a.slot, a.seat, coalesce(a.exact_time, a.slot) as at_time
    from public.appointments a where a.id = any (seated) and a.slot is not null and a.status not in ('cancelled', 'rescheduled')
    order by pg_catalog.array_position(seated, a.id) desc
  loop
    if exists (select 1 from public.appointments b where b.owner_id = me and b.id <> x.id and b.day = x.day and b.slot = x.slot and b.seat = x.seat and b.status not in ('cancelled', 'rescheduled')) then
      notes := notes || jsonb_build_object(
        'kind', 'seat', 'id', x.id, 'lead_id', x.lead_id, 'day', x.day, 'time', x.at_time,
        'other_lead_id', (select b.lead_id from public.appointments b where b.owner_id = me and b.id <> x.id and b.day = x.day and b.slot = x.slot and b.seat = x.seat and b.status not in ('cancelled', 'rescheduled') limit 1)
      );
      update public.appointments a set slot = null, seat = null, exact_time = x.at_time where a.id = x.id;
    end if;
  end loop;

  set constraints all immediate;
  answer := jsonb_build_object('ok', true, 'notes', notes);
  perform public.upload_done(p_key, answer);
  return answer;
end $$;

do $$
declare
  f text;
begin
  foreach f in array array['upload_answer(text)', 'upload_done(text, jsonb)', 'claim_fields(text, uuid, jsonb, timestamptz)', 'apply_upload(text, jsonb, timestamptz)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
