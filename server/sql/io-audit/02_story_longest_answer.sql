-- IO audit 2 of 3 · story_longest_answer: the one answer an email quotes.
-- FOR REVIEW: nothing in the app calls it yet.
--
-- /cron/nurture-gate-email and /cron/gift-progress read EVERY answer's text
-- for a user's projects only to pick the longest one for an excerpt. This
-- returns just that one row per project (its text included, as the email
-- needs it), so the rest of the text never leaves the database.

create or replace function public.story_longest_answer(p_project_ids uuid[])
returns table (project_id uuid, section_id text, question_text text, answer text)
language sql
stable
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
  select distinct on (a.project_id) a.project_id, a.section_id::text, a.question_text, a.answer
  from public.story_answers a
  where a.project_id = any(p_project_ids) and octet_length(a.answer) > 0
  order by a.project_id, octet_length(a.answer) desc
$$;

revoke execute on function public.story_longest_answer(uuid[]) from public, anon, authenticated;
grant  execute on function public.story_longest_answer(uuid[]) to service_role;
