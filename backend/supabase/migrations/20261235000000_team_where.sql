-- The admin's team switches and the starter pack. Supabase refuses an update that doesn't say which rows, even in a
-- table that only ever has one, so both say it now.

create or replace function public.set_team_switch(p_name text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(true);
  if p_on is null or p_name is null or p_name not in ('shared_dnc', 'double_knock', 'scoreboard') then
    raise exception 'No such switch.' using errcode = 'PT400';
  end if;
  execute format('update private.team set %I = $1 where true', p_name) using p_on;
  perform private.note(case p_name when 'shared_dnc' then 'Shared do-not-call list' when 'double_knock' then 'Double-knock warning' else 'Scoreboard' end || case when p_on then ' on' else ' off' end);
end $$;

create or replace function public.save_starter(p_body jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.need(true);
  if p_body is null or jsonb_typeof(p_body) <> 'object' or length(p_body::text) > 200000 then
    raise exception 'That starter pack can''t be saved.' using errcode = 'PT400';
  end if;
  update private.team set starter = p_body, starter_at = now() where true;
  perform private.note('Changed the starter pack');
end $$;

select private.sync_ready();
