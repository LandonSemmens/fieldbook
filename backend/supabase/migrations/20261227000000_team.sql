-- Fieldbook Phase 5c: a team of 1 to 20 agents.
--
-- Who sees what
--   * Every client row still belongs to one agent, and only that agent reads it. The admin's
--     account has no extra reach: no policy, function or tool here shows another agent's clients.
--   * What the admin can do (invite, remove, switches, starter pack, hand-off) goes through
--     functions that check the caller is the admin, here, on every call. They give back agents'
--     names and counts, never a client.
--   * No app or function uses Supabase's all-powerful secret key. An invite is a row in a list;
--     signing up with an email that is not on the list is refused by this database.
--   * Whoever owns the Supabase project can still open the database in its dashboard.
--     backend/SETUP.md says so.
--
-- `private` is not reachable from any app: the data API only serves `public`.

create schema private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------- profiles

-- One row per agent, made when they first sign in. They can change their name, whether they share
-- their numbers, and whether the walkthrough is done. Role and status only change through the functions below.
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  name text not null check (length(name) <= 60),
  role text not null default 'agent' check (role in ('admin', 'agent')),
  status text not null default 'active' check (status in ('active', 'removed')),
  share_numbers integer not null default 0 check (share_numbers in (0, 1)),
  welcome_done_at timestamptz,
  removed_at timestamptz
);
create unique index profiles_one_admin on public.profiles (role) where role = 'admin';

alter table public.profiles enable row level security;
create policy profiles_select_own on public.profiles for select to authenticated using (owner_id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (name, share_numbers, welcome_done_at, updated_at) on public.profiles to authenticated;

alter publication powersync add table public.profiles;

-- ---------------------------------------------------------------- server-only tables

create table private.invites (
  email text primary key check (email = lower(email)),
  name text not null,
  role text not null default 'agent' check (role in ('admin', 'agent')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_at timestamptz
);

create table private.team (
  only_one boolean primary key default true check (only_one),
  shared_dnc boolean not null default true,
  double_knock boolean not null default true,
  scoreboard boolean not null default false,
  starter jsonb,
  starter_at timestamptz,
  zone text not null default 'America/Chicago',
  -- Mixed into every mark below. Made here, on this server, and never sent anywhere.
  secret text not null default gen_random_uuid()::text || gen_random_uuid()::text
);
insert into private.team default values;

-- What the double-knock and do-not-call warnings look at instead of anybody's clients: a scrambled phone
-- number or address, whose it is, and a day. One row per person, door or visit it came from.
create table private.marks (
  source_id uuid not null,
  kind text not null check (kind in ('dnc', 'door')),
  mark text not null,
  owner_id uuid not null references auth.users (id) on delete cascade,
  on_day date not null,
  lat double precision,
  lng double precision,
  primary key (source_id, kind)
);
create index marks_mark_idx on private.marks (kind, mark);

-- Every question asked of the marks, so nobody can work through a phone book.
create table private.lookups (
  owner_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now()
);
create index lookups_owner_idx on private.lookups (owner_id, at);

create table private.handoffs (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  from_id uuid not null references auth.users (id) on delete cascade,
  to_id uuid not null references auth.users (id) on delete cascade,
  people integer not null default 0,
  rows_moved integer not null default 0,
  undone_at timestamptz
);
create table private.handoff_rows (
  handoff_id uuid not null references private.handoffs (id) on delete cascade,
  tbl text not null,
  row_id uuid not null,
  -- The seat an upcoming visit had, when the new agent already had someone in it.
  was jsonb,
  primary key (handoff_id, tbl, row_id)
);

create table private.admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  by_id uuid,
  what text not null
);

-- ---------------------------------------------------------------- who may use Fieldbook at all

-- Checked by every table on every read and write, so removing an agent or signing out a lost phone
-- works at once instead of when its sign-in runs out (up to an hour).
--   * They are on the team and not removed.
--   * This sign-in has not been signed out.
--   * They signed in with an emailed code. Passwords are never used, so one set by a stranger opens nothing.
create function public.may_use() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.owner_id = auth.uid() and p.status = 'active')
    and not coalesce(auth.jwt() -> 'amr' @> '[{"method": "password"}]'::jsonb or auth.jwt() -> 'amr' @> '["password"]'::jsonb, false)
    and (
      auth.jwt() ->> 'session_id' is null
      or exists (select 1 from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid())
    )
$$;
revoke all on function public.may_use() from public, anon;
grant execute on function public.may_use() to authenticated;

-- The same one line per new table as before, now with this check in it too.
create or replace function public.limit_ai_apps(t text) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('create policy %I on public.%I as restrictive for insert to authenticated with check ((select public.may_write()))', t || '_ai_insert', t);
  execute format('create policy %I on public.%I as restrictive for update to authenticated using ((select public.may_write())) with check ((select public.may_write()))', t || '_ai_update', t);
  execute format('create policy %I on public.%I as restrictive for delete to authenticated using (not (select public.is_ai_app()))', t || '_ai_delete', t);
  execute format('create policy %I on public.%I as restrictive for all to authenticated using ((select public.may_use())) with check ((select public.may_use()))', t || '_active', t);
end $$;
revoke all on function public.limit_ai_apps(text) from public, anon, authenticated;

-- Tables that had their limits before this file.
do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> 'profiles' loop
    execute format('create policy %I on public.%I as restrictive for all to authenticated using ((select public.may_use())) with check ((select public.may_use()))', t || '_active', t);
  end loop;
end $$;
select public.limit_ai_apps('profiles');

create policy "sheet photos: only while on the team" on storage.objects as restrictive for all to authenticated
  using ((select public.may_use())) with check ((select public.may_use()));

-- Every function an app calls starts here. An AI app is always turned away.
create function private.need(p_admin boolean) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_ai_app() then
    raise exception 'An AI app can''t do that.' using errcode = 'PT403';
  end if;
  if not public.may_use() then
    raise exception 'Sign in again.' using errcode = 'PT403';
  end if;
  if p_admin and not exists (select 1 from public.profiles p where p.owner_id = auth.uid() and p.role = 'admin') then
    raise exception 'Only the admin can do that.' using errcode = 'PT403';
  end if;
  return auth.uid();
end $$;

-- ---------------------------------------------------------------- signing up

-- The lock: no account is ever made for an email that was not invited, however someone tries.
create function private.only_invited() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.invites i where i.email = lower(new.email) and i.used_at is null and i.expires_at > now()) then
    raise exception 'This email has not been invited.';
  end if;
  return new;
end $$;
create trigger fieldbook_only_invited before insert on auth.users for each row execute function private.only_invited();

create function private.joined() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (owner_id, name, role)
    select new.id, i.name, i.role from private.invites i where i.email = lower(new.email);
  update private.invites set used_at = now() where email = lower(new.email);
  return new;
end $$;
create trigger fieldbook_joined after insert on auth.users for each row execute function private.joined();

-- Deleting an account in the dashboard would delete that agent's clients with it.
create function private.keep_clients() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.leads l where l.owner_id = old.id) then
    raise exception 'This agent still has clients. Remove them on the Admin page instead, and hand the clients off.';
  end if;
  return old;
end $$;
create trigger fieldbook_keep_clients before delete on auth.users for each row execute function private.keep_clients();

-- The friendly version of the same lock: Supabase asks this first, so the person reads a plain sentence.
-- Turned on by hand in the dashboard (Authentication > Auth Hooks > Before User Created).
create function public.hook_only_invited(event jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from private.invites i where i.email = lower(event -> 'user' ->> 'email') and i.used_at is null and i.expires_at > now()) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'This email has not been invited. Ask your admin for an invite.'));
end $$;
revoke all on function public.hook_only_invited(jsonb) from public, anon, authenticated;
grant execute on function public.hook_only_invited(jsonb) to supabase_auth_admin;

-- Run once, by hand, before anyone signs in (backend/setup/first_admin.sql).
create function private.first_admin(p_email text, p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  who uuid;
begin
  if exists (select 1 from public.profiles where role = 'admin') then
    raise exception 'There is an admin already.';
  end if;
  select u.id into who from auth.users u where lower(u.email) = lower(trim(p_email));
  if who is not null then
    insert into public.profiles (owner_id, name, role) values (who, trim(p_name), 'admin')
      on conflict (owner_id) do update set role = 'admin', name = excluded.name;
    return 'Done. That account is the admin.';
  end if;
  insert into private.invites (email, name, role) values (lower(trim(p_email)), trim(p_name), 'admin')
    on conflict (email) do update set role = 'admin', name = excluded.name, used_at = null, expires_at = now() + interval '14 days';
  return 'Done. Sign in to Fieldbook with that email and you are the admin.';
end $$;

-- ---------------------------------------------------------------- what every agent can ask

-- Works for someone who was removed too, so the app can say so and clear itself.
create function public.my_team() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles;
  t private.team;
begin
  if auth.uid() is null or public.is_ai_app() then
    raise exception 'An AI app can''t do that.' using errcode = 'PT403';
  end if;
  select * into p from public.profiles where owner_id = auth.uid();
  if p.id is null or not public.may_use() then
    return jsonb_build_object('status', case when p.status = 'removed' then 'removed' else 'signed_out' end);
  end if;
  select * into t from private.team;
  return jsonb_build_object(
    'status', 'active', 'role', p.role, 'name', p.name, 'share_numbers', p.share_numbers = 1, 'welcome_done', p.welcome_done_at is not null,
    'shared_dnc', t.shared_dnc, 'double_knock', t.double_knock, 'scoreboard', t.scoreboard,
    'agents', (select count(*) from public.profiles where status = 'active'), 'starter_at', t.starter_at);
end $$;

create function public.get_starter() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need(false);
  return (select starter from private.team);
end $$;

-- A phone or PC they are signed in on. No address or place, only what kind of device it said it was.
create function public.my_devices() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.need(false);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'since', s.created_at, 'seen', coalesce(s.updated_at, s.created_at), 'agent', left(coalesce(s.user_agent, ''), 300),
      'this_one', coalesce(s.id::text = auth.jwt() ->> 'session_id', false)) order by coalesce(s.updated_at, s.created_at) desc)
    from auth.sessions s where s.user_id = me), '[]'::jsonb);
end $$;

create function public.sign_out_device(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.need(false);
begin
  delete from auth.sessions s where s.id = p_id and s.user_id = me and s.id::text is distinct from auth.jwt() ->> 'session_id';
  return found;
end $$;

-- ---------------------------------------------------------------- warnings between agents

create function private.phone_key(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when length(d) = 10 then d
    when length(d) = 11 and left(d, 1) = '1' then right(d, 10)
    when length(d) = 7 then '251' || d
  end from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x
$$;

-- "418 Larkspur Lane, Apt B-2" and "418 larkspur ln b2" are the same door.
create function private.door_key(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  s text := ' ' || lower(coalesce(p, '')) || ' ';
  pair text[];
begin
  s := regexp_replace(s, '[.,#/-]', ' ', 'g');
  s := regexp_replace(s, '\m(apartment|apt|unit|bldg|building|ste|suite)\M', ' ', 'g');
  foreach pair slice 1 in array array[
    ['street', 'st'], ['road', 'rd'], ['drive', 'dr'], ['lane', 'ln'], ['avenue', 'ave'], ['court', 'ct'], ['circle', 'cir'],
    ['boulevard', 'blvd'], ['place', 'pl'], ['highway', 'hwy'], ['parkway', 'pkwy'], ['trail', 'trl'], ['terrace', 'ter'],
    ['north', 'n'], ['south', 's'], ['east', 'e'], ['west', 'w']
  ] loop
    s := regexp_replace(s, '\m' || pair[1] || '\M', pair[2], 'g');
  end loop;
  s := regexp_replace(s, '\s+', '', 'g');
  -- A place with no house number ("Eastside Diner", "Virtual") is not a door.
  return case when s ~ '^\d+[a-z]' then s end;
end $$;

create function private.scramble(p_kind text, p_key text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(sha256(convert_to(t.secret || encode(sha256(convert_to(t.secret || p_kind || ':' || p_key, 'UTF8')), 'hex'), 'UTF8')), 'hex') from private.team t
$$;

create function private.keep_mark() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  what text := case tg_table_name when 'leads' then 'dnc' else 'door' end;
  r jsonb;
  key text;
  day date;
  lat double precision;
  lng double precision;
begin
  if tg_op <> 'INSERT' then
    delete from private.marks m where m.source_id = old.id and m.kind = what;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  r := to_jsonb(new);
  if tg_table_name = 'leads' then
    if (r ->> 'do_not_call')::int = 1 or (r ->> 'do_not_contact')::int = 1 then
      key := private.phone_key(r ->> 'phone');
      day := current_date;
    end if;
  elsif r ->> 'hidden_at' is null then
    if tg_table_name = 'doors' then
      day := ((r ->> 'last_knock_at')::timestamptz at time zone (select zone from private.team))::date;
      key := private.door_key(r ->> 'address');
      lat := (r ->> 'lat')::double precision;
      lng := (r ->> 'lng')::double precision;
    else
      day := ((r ->> 'at')::timestamptz at time zone (select zone from private.team))::date;
      select private.door_key(l.address), l.lat, l.lng into key, lat, lng from public.leads l where l.id = (r ->> 'lead_id')::uuid;
    end if;
  end if;
  if key is not null and day is not null then
    insert into private.marks (source_id, kind, mark, owner_id, on_day, lat, lng)
      values (new.id, what, private.scramble(what, key), new.owner_id, day, lat, lng)
      on conflict (source_id, kind) do update set mark = excluded.mark, owner_id = excluded.owner_id, on_day = excluded.on_day, lat = excluded.lat, lng = excluded.lng;
  end if;
  return new;
end $$;
create trigger leads_mark after insert or update or delete on public.leads for each row execute function private.keep_mark();
create trigger doors_mark after insert or update or delete on public.doors for each row execute function private.keep_mark();
create trigger visits_mark after insert or update or delete on public.visits for each row execute function private.keep_mark();

-- Counts the question before answering it. 60 in ten minutes and 400 in a day is more than anyone needs at a door
-- or on a call, and far too few to go through an area's phone numbers.
create function private.may_ask(p_me uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  lately int;
  today int;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_me::text, 5));
  delete from private.lookups l where l.at < now() - interval '1 day';
  select count(*) filter (where l.at > now() - interval '10 minutes'), count(*) into lately, today from private.lookups l where l.owner_id = p_me;
  if lately >= 60 or today >= 400 then
    return false;
  end if;
  insert into private.lookups (owner_id) values (p_me);
  return true;
end $$;

-- "A teammate worked this door on Dec 3." Yes or no and a day. Never who, whose client, or what happened.
create function public.team_door(p_address text, p_lat double precision default null, p_lng double precision default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.need(false);
  key text := private.door_key(p_address);
  day date;
begin
  if key is null or not (select double_knock from private.team) then
    return '{"state": "off"}'::jsonb;
  end if;
  if not private.may_ask(me) then
    return '{"state": "limited"}'::jsonb;
  end if;
  select max(m.on_day) into day from private.marks m
    where m.kind = 'door' and m.mark = private.scramble('door', key) and m.owner_id <> me and m.on_day > current_date - 365
      -- The same street name in another town: when both places are known and far apart, it is a different door.
      and (m.lat is null or m.lng is null or p_lat is null or p_lng is null or (abs(m.lat - p_lat) < 0.05 and abs(m.lng - p_lng) < 0.05));
  return case when day is null then '{"state": "no"}'::jsonb else jsonb_build_object('state', 'yes', 'on', day) end;
end $$;

-- "This number is on the team's do-not-call list." Yes or no.
create function public.team_dnc(p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.need(false);
  key text := private.phone_key(p_phone);
begin
  if key is null or not (select shared_dnc from private.team) then
    return '{"state": "off"}'::jsonb;
  end if;
  if not private.may_ask(me) then
    return '{"state": "limited"}'::jsonb;
  end if;
  return jsonb_build_object('state', case when exists (
    select 1 from private.marks m where m.kind = 'dnc' and m.mark = private.scramble('dnc', key) and m.owner_id <> me
  ) then 'yes' else 'no' end);
end $$;

-- ---------------------------------------------------------------- team numbers

-- One week, whole weeks only, and only agents who said yes. Counts, never who was called.
create function public.team_numbers(p_week date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.need(false);
  boss boolean;
  t private.team;
  monday date := date_trunc('week', p_week)::date;
  a timestamptz;
  b timestamptz;
begin
  select * into t from private.team;
  select p.role = 'admin' into boss from public.profiles p where p.owner_id = me;
  if not t.scoreboard and not boss then
    return '{"on": false, "rows": []}'::jsonb;
  end if;
  a := monday::timestamp at time zone t.zone;
  b := (monday + 7)::timestamp at time zone t.zone;
  return jsonb_build_object('on', t.scoreboard, 'week', monday, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object(
      'name', p.name, 'me', p.owner_id = me,
      'dials', (select count(*) from public.call_attempts c where c.owner_id = p.owner_id and c.hidden_at is null and c.at >= a and c.at < b),
      'booked', (select count(*) from public.call_attempts c where c.owner_id = p.owner_id and c.hidden_at is null and c.outcome = 'booked' and c.at >= a and c.at < b),
      'signed', (select count(*) from public.sales s where s.owner_id = p.owner_id and s.hidden_at is null and s.kind = 'new' and s.at >= a and s.at < b)
    ) order by p.name)
    from public.profiles p where p.status = 'active' and p.share_numbers = 1), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- the Admin page

create function private.note(p_what text) returns void
language sql security definer set search_path = '' as $$
  insert into private.admin_log (by_id, what) values (auth.uid(), p_what)
$$;

create function public.admin_team() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need(true);
  return jsonb_build_object(
    'agents', (select jsonb_agg(jsonb_build_object(
        'id', p.owner_id, 'name', p.name, 'email', u.email, 'role', p.role, 'status', p.status, 'joined', p.created_at, 'removed_at', p.removed_at,
        -- How many people wait to be handed off. Not counted for anyone still working.
        'people', case when p.status = 'removed' then (select count(*) from public.leads l where l.owner_id = p.owner_id) end
      ) order by p.role, p.status, p.name) from public.profiles p join auth.users u on u.id = p.owner_id),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('email', i.email, 'name', i.name, 'sent', i.created_at, 'until', i.expires_at) order by i.created_at)
      from private.invites i where i.used_at is null), '[]'::jsonb),
    'handoffs', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'at', h.at, 'from', f.name, 'to', t.name, 'people', h.people, 'undone_at', h.undone_at, 'undo_until', h.at + interval '30 days') order by h.at desc)
      from private.handoffs h join public.profiles f on f.owner_id = h.from_id join public.profiles t on t.owner_id = h.to_id), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', l.at, 'what', l.what) order by l.id desc)
      from (select * from private.admin_log order by id desc limit 50) l), '[]'::jsonb));
end $$;

create function public.invite_agent(p_email text, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  mail text := lower(trim(p_email));
begin
  perform private.need(true);
  if mail is null or mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(mail) > 200 then
    raise exception 'That doesn''t look like an email address.' using errcode = 'PT400';
  end if;
  if coalesce(trim(p_name), '') = '' or length(trim(p_name)) > 60 then
    raise exception 'Add their name, up to 60 letters.' using errcode = 'PT400';
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = mail) then
    raise exception 'That email already has an account. If they were removed, let them back in from the list.' using errcode = 'PT400';
  end if;
  if (select count(*) from public.profiles where status = 'active') + (select count(*) from private.invites where used_at is null and expires_at > now() and email <> mail) >= 20 then
    raise exception 'That would be more than 20 agents.' using errcode = 'PT400';
  end if;
  insert into private.invites (email, name) values (mail, trim(p_name))
    on conflict (email) do update set name = excluded.name, role = 'agent', created_at = now(), expires_at = now() + interval '14 days', used_at = null;
  perform private.note('Invited ' || trim(p_name));
end $$;

create function public.cancel_invite(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  perform private.need(true);
  delete from private.invites where email = lower(trim(p_email)) and used_at is null returning name into who;
  if who is not null then
    perform private.note('Cancelled the invite for ' || who);
  end if;
end $$;

create function public.remove_agent(p_agent uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.need(true);
  who text;
begin
  if p_agent = me then
    raise exception 'You can''t remove yourself.' using errcode = 'PT400';
  end if;
  update public.profiles set status = 'removed', removed_at = now() where owner_id = p_agent and status = 'active' returning name into who;
  if who is null then
    raise exception 'They are not on the team.' using errcode = 'PT400';
  end if;
  -- may_use() has already shut them out. This also ends every sign-in they have.
  delete from auth.sessions s where s.user_id = p_agent;
  perform private.note('Removed ' || who);
end $$;

create function public.restore_agent(p_agent uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  perform private.need(true);
  if (select count(*) from public.profiles where status = 'active') >= 20 then
    raise exception 'That would be more than 20 agents.' using errcode = 'PT400';
  end if;
  update public.profiles set status = 'active', removed_at = null where owner_id = p_agent and status = 'removed' returning name into who;
  if who is not null then
    perform private.note('Let ' || who || ' back in');
  end if;
end $$;

create function public.set_team_switch(p_name text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(true);
  if p_on is null or p_name is null or p_name not in ('shared_dnc', 'double_knock', 'scoreboard') then
    raise exception 'No such switch.' using errcode = 'PT400';
  end if;
  execute format('update private.team set %I = $1', p_name) using p_on;
  perform private.note(case p_name when 'shared_dnc' then 'Shared do-not-call list' when 'double_knock' then 'Double-knock warning' else 'Scoreboard' end || case when p_on then ' on' else ' off' end);
end $$;

create function public.save_starter(p_body jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(true);
  if p_body is null or jsonb_typeof(p_body) <> 'object' or length(p_body::text) > 200000 then
    raise exception 'That starter pack can''t be saved.' using errcode = 'PT400';
  end if;
  update private.team set starter = p_body, starter_at = now();
  perform private.note('Changed the starter pack');
end $$;

-- ---------------------------------------------------------------- hand-off

create function private.people(n int) returns text
language sql immutable set search_path = '' as $$ select n || case when n = 1 then ' person' else ' people' end $$;

-- Moves everything a removed agent had on their clients, to another agent or to the admin (the owner's call,
-- 2026-12-24). Going to an agent, the admin gets a count back and nothing else. Taking them over is the one way the
-- admin comes to see them, only once the agent is removed, and it is written in the history.
create function public.hand_off(p_from uuid, p_to uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  hand uuid;
  t text;
  n int;
  moved int := 0;
  total int := 0;
  a text;
  b text;
begin
  perform private.need(true);
  perform pg_catalog.pg_advisory_xact_lock(6);
  select name into a from public.profiles where owner_id = p_from and status = 'removed';
  if a is null then
    raise exception 'Remove them from the team first.' using errcode = 'PT400';
  end if;
  select name into b from public.profiles where owner_id = p_to and status = 'active';
  if b is null then
    raise exception 'Pick an agent who is on the team.' using errcode = 'PT400';
  end if;
  insert into private.handoffs (from_id, to_id) values (p_from, p_to) returning id into hand;

  foreach t in array array['leads', 'call_attempts', 'callbacks', 'appointments', 'visits', 'sales', 'facts', 'places', 'doors'] loop
    if t = 'appointments' then
      -- Two people can't sit in one seat. The visit stays on the day, at its time, without a seat.
      insert into private.handoff_rows (handoff_id, tbl, row_id, was)
        select hand, t, x.id, case when x.status not in ('cancelled', 'rescheduled') and exists (
          select 1 from public.appointments y where y.owner_id = p_to and y.day = x.day and y.slot = x.slot and y.seat = x.seat and y.status not in ('cancelled', 'rescheduled')
        ) then jsonb_build_object('slot', x.slot, 'seat', x.seat, 'exact_time', x.exact_time) end
        from public.appointments x where x.owner_id = p_from;
      update public.appointments x set slot = null, seat = null, exact_time = coalesce(x.exact_time, x.slot)
        from private.handoff_rows h where h.handoff_id = hand and h.tbl = t and h.row_id = x.id and h.was is not null;
    else
      execute format('insert into private.handoff_rows (handoff_id, tbl, row_id) select $1, %L, id from public.%I where owner_id = $2', t, t) using hand, p_from;
    end if;
    execute format('update public.%I set owner_id = $1 where owner_id = $2', t) using p_to, p_from;
    get diagnostics n = row_count;
    total := total + n;
    if t = 'leads' then
      moved := n;
    end if;
  end loop;
  if total = 0 then
    raise exception '% has no clients to hand off.', a using errcode = 'PT400';
  end if;
  update private.handoffs set people = moved, rows_moved = total where id = hand;
  perform private.note(format('Handed %s from %s to %s', private.people(moved), a, b));
  return jsonb_build_object('id', hand, 'people', moved);
end $$;

-- Takes a hand-off back, with whatever the new agent added to those people since. For 30 days.
create function public.undo_hand_off(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  h private.handoffs;
  t text;
  n int;
  moved int := 0;
  a text;
begin
  perform private.need(true);
  perform pg_catalog.pg_advisory_xact_lock(6);
  select * into h from private.handoffs where id = p_id for update;
  if h.id is null or h.undone_at is not null then
    raise exception 'That hand-off was already taken back.' using errcode = 'PT400';
  end if;
  if h.at < now() - interval '30 days' then
    raise exception 'It is more than 30 days old, so it can''t be taken back.' using errcode = 'PT400';
  end if;
  foreach t in array array['call_attempts', 'callbacks', 'appointments', 'visits', 'sales', 'facts', 'doors', 'places', 'leads'] loop
    if t = 'appointments' then
      update public.appointments x set slot = r.was ->> 'slot', seat = (r.was ->> 'seat')::int, exact_time = r.was ->> 'exact_time'
        from private.handoff_rows r where r.handoff_id = p_id and r.tbl = t and r.row_id = x.id and r.was is not null
          and x.owner_id = h.to_id and x.slot is null and x.exact_time is not distinct from coalesce(r.was ->> 'exact_time', r.was ->> 'slot');
    end if;
    execute format(
      'update public.%1$I x set owner_id = $1 where x.owner_id = $2 and (exists (select 1 from private.handoff_rows r where r.handoff_id = $3 and r.tbl = %1$L and r.row_id = x.id)%2$s)', t,
      case
        when t in ('leads', 'places') then ''
        else format(' or x.%I in (select r.row_id from private.handoff_rows r where r.handoff_id = $3 and r.tbl = %L)', case t when 'doors' then 'place_id' else 'lead_id' end, case t when 'doors' then 'places' else 'leads' end)
      end) using h.from_id, h.to_id, p_id;
    get diagnostics n = row_count;
    if t = 'leads' then
      moved := n;
    end if;
  end loop;
  update private.handoffs set undone_at = now() where id = p_id;
  select name into a from public.profiles where owner_id = h.from_id;
  perform private.note(format('Took back a hand-off: %s went back to %s', private.people(moved), a));
  return jsonb_build_object('people', moved);
end $$;

-- ---------------------------------------------------------------- who may call what

do $$
declare
  f text;
begin
  foreach f in array array[
    'my_team()', 'get_starter()', 'my_devices()', 'sign_out_device(uuid)', 'team_door(text, double precision, double precision)', 'team_dnc(text)', 'team_numbers(date)',
    'admin_team()', 'invite_agent(text, text)', 'cancel_invite(text)', 'remove_agent(uuid)', 'restore_agent(uuid)', 'set_team_switch(text, boolean)', 'save_starter(jsonb)',
    'hand_off(uuid, uuid)', 'undo_hand_off(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on all functions in schema private from public, anon, authenticated;
