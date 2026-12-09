-- 1 of 5 · Dashboard tasks (/admin/today).
--
-- Run in the Supabase SQL editor. Additive and safe to run more than once.
--
-- RLS is on with NO policies: the browser (anon key) can't read or write this
-- table at all. Only the server, using the service role and gated on
-- ADMIN_USER_IDS or DASHBOARD_USER_IDS, touches it (server/today.js).

create table if not exists public.admin_tasks (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 200),
  due         date,
  done_at     timestamptz,
  created_at  timestamptz not null default now()
);

alter table public.admin_tasks enable row level security;

-- The dashboard lists open tasks on every refresh.
create index if not exists admin_tasks_open_idx on public.admin_tasks (due) where done_at is null;
