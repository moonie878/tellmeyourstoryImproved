-- 5 of 5 · Indexes for the dashboard summary (and the app's own reads).
--
-- Run when Supabase is healthy, ONE STATEMENT AT A TIME: select a single
-- statement in the SQL editor and run it. "concurrently" builds the index
-- without locking the table, but it cannot run inside a transaction, which is
-- what the editor uses when several statements run together.
-- "if not exists" makes each one safe to run again.
--
-- First, see what is already there (skip any index that already covers the
-- same column first, e.g. a unique (project_id, section_id) on story_answers):
--
--   select tablename, indexname, indexdef from pg_indexes
--   where schemaname = 'public'
--     and tablename in ('story_answers', 'story_projects', 'voice_recordings', 'purchases', 'gift_purchases')
--   order by tablename, indexname;

-- "Answers this week" and "active in the last 60 days" filter on updated_at.
create index concurrently if not exists story_answers_updated_at_idx
  on public.story_answers (updated_at);

-- Answers per project (funnel, story health).
create index concurrently if not exists story_answers_project_id_idx
  on public.story_answers (project_id);

-- Projects per account (funnel cohort, test accounts left out).
create index concurrently if not exists story_projects_user_id_idx
  on public.story_projects (user_id);

-- "Has a voice recording" per answer.
create index concurrently if not exists voice_recordings_project_section_idx
  on public.voice_recordings (project_id, section_id);

-- Paid, real orders by date (every revenue figure).
create index concurrently if not exists purchases_paid_real_idx
  on public.purchases (paid_at desc) where status = 'paid' and is_test = false;

-- gift_purchases already has gift_purchases_due_idx and the unique
-- stripe_session_id index (server/sql/gift_schedule.sql): nothing to add.
