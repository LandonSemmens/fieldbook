-- Texts he sends his people (packages/core/src/texts.ts): the first draft date on a sale, what he did with each text,
-- and the private link a Shortcut on his own iPhone uses to send the ones he approved from his own number.
-- Nothing here sends anything. The Shortcut asks (texts_take), his phone sends, and it says so (texts_sent).

alter table public.sales add column draft_on date;

create table public.texts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  kind text not null check (kind in ('day_before', 'day_of', 'thanks', 'draft_soon', 'draft_day')),
  lead_id uuid not null references public.leads (id) on delete cascade,
  about_id uuid not null,
  stamp text not null,
  style text check (style in ('reschedule', 'confirm', 'remind')),
  phone text,
  body text,
  expires_at timestamptz,
  approved_at timestamptz,
  handed_at timestamptz,
  sent_at timestamptz,
  opened_at timestamptz,
  off_at timestamptz
);
create index texts_waiting_idx on public.texts (owner_id, approved_at) where handed_at is null;
create index texts_lead_idx on public.texts (lead_id);

do $$
declare
  t text;
begin
  foreach t in array array['texts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (owner_id = (select auth.uid()))', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (owner_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (owner_id = (select auth.uid()))', t || '_delete_own', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

alter publication powersync add table public.texts;
-- An AI app can never approve a text: it has no tool for this table, and this turns away everything else.
select public.limit_ai_apps('texts');

select private.sync_ready();

-- ---------------------------------------------------------------- the private link

-- Only a fingerprint of the link is kept, so nobody reading the database could use it. A new one replaces the old one.
create table private.text_links (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  token_hash bytea not null unique,
  made_at timestamptz not null default now(),
  used_at timestamptz
);

-- The app asks this first. While it isn't there, the app knows the online part isn't updated yet.
create function public.texts_link() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.need(false);
  return coalesce(
    (select jsonb_build_object('made', l.made_at, 'used', l.used_at) from private.text_links l where l.owner_id = auth.uid()),
    '{"made": null, "used": null}'::jsonb);
end $$;

create function public.texts_link_new() returns text
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.need(false);
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into private.text_links (owner_id, token_hash) values (auth.uid(), sha256(convert_to(token, 'UTF8')))
  on conflict (owner_id) do update set token_hash = excluded.token_hash, made_at = now(), used_at = null;
  return token;
end $$;

create function public.texts_link_off() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(false);
  delete from private.text_links where owner_id = auth.uid();
end $$;

-- Whose link it is, while they are on the team.
create function private.text_owner(p_token text) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.owner_id from private.text_links l join public.profiles p on p.owner_id = l.owner_id
  where l.token_hash = sha256(convert_to(coalesce(p_token, ''), 'UTF8')) and p.status = 'active'
$$;

-- The approved texts, each handed out once and never again. One is left out when it is out of date, the visit moved or
-- is off, the first draft date changed, the number changed, or they asked not to be called or contacted.
create function public.texts_take(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.text_owner(p_token);
  answer jsonb := '[]'::jsonb;
  x record;
begin
  if me is null then
    raise exception 'This link doesn''t work any more. Make a new one in Fieldbook.' using errcode = 'PT401';
  end if;
  update private.text_links set used_at = now() where owner_id = me;
  for x in
    select t.id, t.phone, t.body from public.texts t join public.leads l on l.id = t.lead_id and l.owner_id = me
    where t.owner_id = me and t.approved_at is not null and t.handed_at is null and t.sent_at is null and t.off_at is null
      and t.body is not null and t.phone is not null and t.expires_at > now()
      and l.archived_at is null and coalesce(l.do_not_call, 0) = 0 and coalesce(l.do_not_contact, 0) = 0 and l.phone = t.phone
      and case
        when t.kind in ('day_before', 'day_of') then exists (
          select 1 from public.appointments a where a.id = t.about_id and a.owner_id = me and a.lead_id = t.lead_id and a.status = 'booked'
            and to_char(a.day, 'YYYY-MM-DD') || '|' || coalesce(a.slot, '') || '|' || coalesce(a.exact_time, '') = t.stamp)
        when t.kind in ('draft_soon', 'draft_day') then exists (
          select 1 from public.sales s where s.id = t.about_id and s.owner_id = me and s.hidden_at is null and to_char(s.draft_on, 'YYYY-MM-DD') = t.stamp)
        else exists (select 1 from public.sales s where s.id = t.about_id and s.owner_id = me and s.hidden_at is null)
      end
    order by t.approved_at, t.id limit 60
    for update of t skip locked
  loop
    update public.texts set handed_at = now() where id = x.id;
    answer := answer || jsonb_build_object('id', x.id, 'to', x.phone, 'words', x.body);
  end loop;
  return answer;
end $$;

create function public.texts_sent(p_token text, p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.text_owner(p_token);
begin
  if me is null then
    raise exception 'This link doesn''t work any more. Make a new one in Fieldbook.' using errcode = 'PT401';
  end if;
  update public.texts set sent_at = coalesce(sent_at, now()) where id = p_id and owner_id = me and handed_at is not null;
  return found;
end $$;

revoke all on function private.text_owner(text) from public;
revoke all on function public.texts_link(), public.texts_link_new(), public.texts_link_off(), public.texts_take(text), public.texts_sent(text, uuid) from public, anon, authenticated;
grant execute on function public.texts_link(), public.texts_link_new(), public.texts_link_off() to authenticated;
-- Whoever holds the link, and nobody else: the link is the key. The texts function asks with the public key.
grant execute on function public.texts_take(text), public.texts_sent(text, uuid) to anon;
