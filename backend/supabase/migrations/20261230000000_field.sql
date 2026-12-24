-- Phase 6, the Field section. Only adds columns, so older apps keep working.
-- No new tables: the row rules, the limits on AI apps and syncing already cover these.

-- The referrals were written on paper, and the group message as it was when saved.
alter table public.sales add column paper integer not null default 0 check (paper in (0, 1));
alter table public.sales add column message text;

-- The name of a button the agent added in Settings. Empty for the six built-in outcomes.
alter table public.visits add column label text;

-- Where a visit is when it isn't at the person's own address (a diner, a relative's house).
alter table public.appointments add column lat double precision;
alter table public.appointments add column lng double precision;

-- The real driving times between that day's stops (packages/core/src/roads.ts, as JSON), so the
-- order can be worked out again with no signal. When Start route was tapped, and where they are headed.
alter table public.route_days add column plan text;
alter table public.route_days add column started_at timestamptz;
alter table public.route_days add column heading_id uuid references public.appointments (id) on delete set null;

-- What sync needs on any table made since (20261228000000_sync.sql).
select private.sync_ready();
