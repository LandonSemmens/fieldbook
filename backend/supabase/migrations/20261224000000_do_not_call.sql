-- "DNC" on his day sheet means do not call. He can still visit them, which is
-- what sets it apart from do_not_contact.
alter table public.leads add column do_not_call integer not null default 0 check (do_not_call in (0, 1));
