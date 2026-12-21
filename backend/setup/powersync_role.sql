-- Run ONCE in the Supabase SQL Editor, after the foundations migration.
-- It makes the read-only replication login PowerSync uses to follow changes.
--
-- 1. Replace CHANGE_ME below with a long random password (a password manager
--    can make one). Do not save the edited file; this repo is public.
-- 2. Run it.
-- 3. Give PowerSync the same password when it asks for the database connection.

create role powersync_role with replication bypassrls login password 'CHANGE_ME';
grant usage on schema public to powersync_role;
grant select on all tables in schema public to powersync_role;
alter default privileges in schema public grant select on tables to powersync_role;
