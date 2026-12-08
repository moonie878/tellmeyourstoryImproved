-- Custom questions per story (CUSTOM-QUESTIONS.md).
--
-- Run once in the Supabase SQL editor, BEFORE deploying the code that uses it.
-- Safe to run twice. Nothing here changes existing rows: a story with no rows
-- in these tables behaves exactly as before.
--
--   project_custom_questions    the owner's own questions, for one story
--   project_question_overrides  per-story changes to a standard question:
--                               hidden, reworded, or moved
--   story_projects.next_question_id
--                               "send this one next": the question the
--                               storyteller gets next, until it's answered
--
-- Answers to custom questions go in story_answers as now, with section_id =
-- the custom question's id (as text) and the question_text snapshot set.
--
-- RLS: only the story's owner can read or write these rows from the browser.
-- The server (storyteller page, weekly email, share, listen, crons) reads them
-- with the service role, as it already does for answers.

-- ── 0. Look first (optional) ────────────────────────────────────────────────
-- Both should say uuid. If either doesn't, stop and tell Claude.
-- select table_name, column_name, data_type from information_schema.columns
--  where table_schema = 'public'
--    and ((table_name = 'story_projects' and column_name = 'id')
--      or (table_name = 'story_sections' and column_name = 'id'));

-- ── 1. Custom questions ─────────────────────────────────────────────────────
create table if not exists public.project_custom_questions (
  id          uuid primary key default gen_random_uuid(),  -- uuid, so voice_recordings.section_id works unchanged
  project_id  uuid not null references public.story_projects(id) on delete cascade,
  chapter     text not null check (char_length(btrim(chapter)) between 1 and 120),
  question    text not null check (char_length(btrim(question)) between 1 and 300),
  sort_key    double precision not null,                   -- position among the story's questions (see below)
  hidden      boolean not null default false,              -- deleted after it was answered: answer kept, out of the book
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists project_custom_questions_project_idx
  on public.project_custom_questions (project_id);

-- At most 50 custom questions per story (hidden ones count, so hide-and-add
-- can't get round it).
create or replace function public.limit_custom_questions()
returns trigger language plpgsql as $$
begin
  if (select count(*) from public.project_custom_questions where project_id = new.project_id) >= 50 then
    raise exception 'A story can have at most 50 of its own questions';
  end if;
  return new;
end $$;

drop trigger if exists limit_custom_questions on public.project_custom_questions;
create trigger limit_custom_questions
  before insert on public.project_custom_questions
  for each row execute function public.limit_custom_questions();

-- ── 2. Changes to standard questions, per story ─────────────────────────────
create table if not exists public.project_question_overrides (
  project_id   uuid not null references public.story_projects(id) on delete cascade,
  section_id   uuid not null references public.story_sections(id) on delete cascade,
  hidden       boolean not null default false,
  custom_text  text check (custom_text is null or char_length(btrim(custom_text)) between 1 and 300),
  sort_key     double precision,                           -- null = its usual place (order_index)
  updated_at   timestamptz not null default now(),
  primary key (project_id, section_id)
);

-- ── 3. "Send this one next" ─────────────────────────────────────────────────
-- Text, like story_answers.section_id, because it can hold either kind of id.
-- Ignored once that question is answered or hidden, so it never needs clearing.
alter table public.story_projects add column if not exists next_question_id text;

-- ── 4. RLS: owner only ──────────────────────────────────────────────────────
alter table public.project_custom_questions   enable row level security;
alter table public.project_question_overrides enable row level security;

drop policy if exists "Owner manages custom questions" on public.project_custom_questions;
create policy "Owner manages custom questions" on public.project_custom_questions
  for all to authenticated
  using      (exists (select 1 from public.story_projects p where p.id = project_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.story_projects p where p.id = project_id and p.user_id = auth.uid()));

drop policy if exists "Owner manages question overrides" on public.project_question_overrides;
create policy "Owner manages question overrides" on public.project_question_overrides
  for all to authenticated
  using      (exists (select 1 from public.story_projects p where p.id = project_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.story_projects p where p.id = project_id and p.user_id = auth.uid()));

-- ── Check ───────────────────────────────────────────────────────────────────
-- select tablename, policyname, roles, cmd from pg_policies
--  where tablename in ('project_custom_questions', 'project_question_overrides');
