-- 3 of 5 · Heartbeats for the dashboard's cron health widget.
-- /cron/gift-deliveries and /cron/storyteller-prompts write one row each when
-- they finish (practice runs with dry=1 are not recorded). A failed write is
-- only logged, so it can never stop gifts or prompts going out.
-- RLS on, no policies: server only. Additive only: safe to run more than once.

create table if not exists public.admin_cron_runs (
  job         text primary key,
  last_ok_at  timestamptz,
  last_run_at timestamptz,
  last_error  text
);

alter table public.admin_cron_runs enable row level security;
