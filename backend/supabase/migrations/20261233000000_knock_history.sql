-- Phase 6b, Knock. Only adds columns, so older apps keep working.
-- No new tables: the row rules, the limits on AI apps and syncing already cover these.

-- Every knock at this door, in order, as text: [["2027-01-14T21:00:00.000Z","not_home"], ...].
-- Today's and this week's totals count these, so a second knock on another day
-- doesn't move the first one. (packages/core/src/knock.ts)
alter table public.doors add column knocks text;

-- He took this house or apartment off the list. The row stays: "Don't knock" follows
-- the address, and Undo or "Bring back" clears this again. Nothing is deleted.
alter table public.doors add column removed_at timestamptz;

-- People he said are not this person (comma-separated ids), so a possible duplicate is only offered once.
alter table public.leads add column not_same_as text;

-- What sync needs on any table made since (20261228000000_sync.sql).
select private.sync_ready();
