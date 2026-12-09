-- IO audit 1 of 3 · story_answer_stats: answer counts per project, without
-- sending any answer text. FOR REVIEW: nothing in the app calls it yet.
--
-- Would replace the whole-table story_answers reads that fetch `answer` only
-- to test whether it is empty:
--   /admin/crm (crmBoard, every CRM load), /cron/dormant-stories,
--   /cron/milestone-emails, /cron/trustpilot-ask (daily, whole table each),
--   /cron/activation-email, crmUserContext (CRM preview and bulk send).
--
-- p_project_ids null = every project (the crons and the CRM board); a list =
-- just those projects (per-user checks). octet_length(answer) reads the stored
-- length without loading the text; an answer of only spaces counts as answered.
-- Joins compare columns directly, so creating it fails if a type differs.

create or replace function public.story_answer_stats(p_project_ids uuid[] default null)
returns table (project_id uuid, answered bigint, voiced bigint, last_answer_at timestamptz)
language sql
stable
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
  select a.project_id,
         count(*) filter (where octet_length(a.answer) > 0) as answered,
         count(*) filter (where octet_length(a.answer) > 0 and exists (
           select 1 from public.voice_recordings v
           where v.project_id = a.project_id and v.section_id::text = a.section_id)) as voiced,
         max(a.updated_at) filter (where octet_length(a.answer) > 0) as last_answer_at
  from public.story_answers a
  where p_project_ids is null or a.project_id = any(p_project_ids)
  group by a.project_id
$$;

revoke execute on function public.story_answer_stats(uuid[]) from public, anon, authenticated;
grant  execute on function public.story_answer_stats(uuid[]) to service_role;
