-- IO audit 3 of 3 · indexes for the app's other frequent reads. FOR REVIEW.
-- Run after server/sql/dashboard/05_indexes.sql (which adds the story_answers,
-- story_projects, voice_recordings and purchases indexes these reads also use).
--
-- ONE STATEMENT AT A TIME in the SQL editor ("concurrently" can't run inside a
-- transaction). Check what exists first:
--   select tablename, indexname, indexdef from pg_indexes where schemaname = 'public'
--     and tablename in ('storyteller_links', 'nurture_emails', 'gift_purchases', 'purchases', 'user_access')
--   order by tablename, indexname;

-- /cron/storyteller-prompts (daily) filters links by prompt day; today it scans them all.
create index concurrently if not exists storyteller_links_prompt_day_idx
  on public.storyteller_links (prompt_day) where paused = false and storyteller_email is not null;

-- Every nurture cron checks "has this user had this email?".
create index concurrently if not exists nurture_emails_user_type_idx
  on public.nurture_emails (user_id, email_type);

-- /cron/gift-progress (daily) reads redeemed gifts only.
create index concurrently if not exists gift_purchases_redeemed_idx
  on public.gift_purchases (redeemed_at) where redeemed_at is not null;

-- ownerHasPaidAccess, the CRM and every paywall check read access by user.
create index concurrently if not exists user_access_user_id_idx
  on public.user_access (user_id);
