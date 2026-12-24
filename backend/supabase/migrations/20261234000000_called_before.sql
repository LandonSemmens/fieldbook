-- Called before (Phase 6d): every number he calls through Fieldbook is remembered, also when the person never booked.
-- Those calls live in call_attempts with no lead, so Dials, the week, the team's numbers and Best times count each one once.
-- They never become leads and never show in Leads. They belong to the agent alone: an AI app cannot write them (below),
-- and a hand-off never moves them (the last function in this file).

alter table public.call_attempts alter column lead_id drop not null;
alter table public.call_attempts add column phone text;
alter table public.call_attempts add column name text;
alter table public.call_attempts add column door_id uuid references public.doors (id) on delete set null;

-- Calls he already made to a saved person get that person's number, written the way the app writes it (last 10 digits).
update public.call_attempts c
set phone = case
    when length(d.digits) = 11 and d.digits like '1%' then substr(d.digits, 2)
    when length(d.digits) = 10 then d.digits
    when length(d.digits) = 7 then '251' || d.digits
  end
from (select l.id, regexp_replace(coalesce(l.phone, ''), '\D', '', 'g') as digits from public.leads l) d
where d.id = c.lead_id and c.phone is null;

create index call_attempts_phone_idx on public.call_attempts (owner_id, phone) where phone is not null;
create index call_attempts_door_idx on public.call_attempts (door_id) where door_id is not null;

-- limit_ai_apps already covers this table. A call with no lead is never an AI app's to write.
create policy call_attempts_lead_only_insert on public.call_attempts as restrictive for insert to authenticated
  with check (lead_id is not null or not (select public.is_ai_app()));
create policy call_attempts_lead_only_update on public.call_attempts as restrictive for update to authenticated
  using (lead_id is not null or not (select public.is_ai_app())) with check (lead_id is not null or not (select public.is_ai_app()));

-- Hand-off: a removed agent's clients go to the next agent with their calls. Calls to people who never booked stay with
-- the agent who made them (they were never a client, and the call history is private).
create or replace function public.hand_off(p_from uuid, p_to uuid) returns jsonb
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
      execute format('insert into private.handoff_rows (handoff_id, tbl, row_id) select $1, %L, id from public.%I where owner_id = $2%s', t, t, case when t = 'call_attempts' then ' and lead_id is not null' else '' end) using hand, p_from;
    end if;
    execute format('update public.%I set owner_id = $1 where owner_id = $2%s', t, case when t = 'call_attempts' then ' and lead_id is not null' else '' end) using p_to, p_from;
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

select private.sync_ready();
