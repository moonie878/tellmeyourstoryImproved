-- Cover styles (batch 2, December 2026).
--
-- Run this in the Supabase SQL editor BEFORE the batch 2 code is deployed.
-- It only adds two nullable columns and a check; no existing row changes.
--
--   story_projects.cover_design  the story's chosen cover: style, colour,
--                                text colour, subtitle, spine text, name and
--                                years (Modern), photo path + position, etc.
--                                NULL = never chosen: the book prints the
--                                Original style, exactly as before.
--   print_orders.cover_design    a copy of the design the cover was made
--                                from, written when the book is sent to Lulu,
--                                so a reprint matches what was printed.
--                                Existing orders keep NULL.
--
-- The shape is defined and checked in src/lib/coverDesign.ts
-- (normaliseDesign); the database only makes sure it is a small JSON object.
-- Customers save their own design through the existing story_projects
-- row-level security (they can already update their own rows); nothing new
-- is exposed. print_orders is written by the server only.

alter table public.story_projects
  add column if not exists cover_design jsonb;

alter table public.print_orders
  add column if not exists cover_design jsonb;

-- A design is a few hundred bytes; 16KB leaves plenty of room and stops
-- anything silly being stored.
alter table public.story_projects
  drop constraint if exists story_projects_cover_design_check;
alter table public.story_projects
  add constraint story_projects_cover_design_check
  check (
    cover_design is null
    or (jsonb_typeof(cover_design) = 'object' and pg_column_size(cover_design) < 16384)
  );

-- Check: both columns should be listed.
select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and column_name = 'cover_design'
  and table_name in ('story_projects', 'print_orders');

-- Check: the update policy customers use on story_projects (should be their
-- own rows only, with no column list, so cover_design is covered).
select policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'story_projects';
