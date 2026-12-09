-- 2 of 5 · Widget dashboard (/admin/today): saved layouts, one row per user per screen size.
-- breakpoint is 'desktop', 'tablet' or 'phone' (a grid layout), or 'settings'
-- (theme and quick links). Only the server reads or writes it, with the
-- service role key: RLS is on and there are no policies, so the browser
-- cannot touch it. Additive only: safe to run more than once.

create table if not exists public.admin_dashboard_layouts (
  user_id    uuid        not null,
  breakpoint text        not null check (breakpoint in ('desktop', 'tablet', 'phone', 'settings')),
  layout     jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, breakpoint)
);

alter table public.admin_dashboard_layouts enable row level security;
