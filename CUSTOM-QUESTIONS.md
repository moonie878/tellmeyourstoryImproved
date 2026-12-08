# Custom questions per story

## Why
Two customers asked for this in the last fortnight: one wanted to skip some
questions and add her own; another wanted to "change some of the questions
before they are sent" to his dad. YourStory, our main UK competitor, lets
people write their own questions and edit upcoming ones. Today our questions
come from `story_sections`, shared by every story of the same `story_type`,
so a customer can only skip.

## What the story owner can do (StoryEditorView and/or the dashboard)
For ONE story only (never changing anyone else's):
1. **Add their own question**: pick the chapter, type the question (max 300
   characters), choose where it goes (e.g. "send it next" or after a chosen
   question). Max 50 custom questions per story.
2. **Reword a question** that hasn't been answered yet. Answered questions
   keep the wording they were answered with (the `question_text` snapshot on
   `story_answers` already does this: keep using it).
3. **Hide a question** they don't want asked. They can unhide it later.
4. **Choose what's sent next** to the storyteller: at minimum "send this one
   next" on any unanswered question. Full drag-and-drop reordering is optional.

Keep it simple on a phone: a "Customise questions" view listing the questions
by chapter, each with Edit / Hide / Send next, and an "Add your own question"
button per chapter.

The storyteller (the weekly-email person) can still skip, as now. Letting
the storyteller add their own questions is NOT in this release.

## Where it must work: every place that reads questions
Before proposing anything, search the whole repo (front end and server) for
every read of `story_sections` or of a question's text, and list them for me.
Expect at least:
- StoryEditorView (loadAnswers, performSave and the `question_text` snapshot)
- DashboardView (`mergeSectionWithAnswer`, `prepareInteriorForPricing`,
  `openPrintModal`: page counts and print pricing)
- Storyonboarding.vue
- the storyteller routes and `storytellerContext` in server.js, and the weekly
  question email
- the cron emails (nurture-gate, gift-progress) that quote a question
- `/share/:token`, `/listen/:id` (and ListenView's question line)
- useTrueBookExport.ts and useStoryExport.ts (PDF and print)
- the CRM's answer counts
Every one of these must use ONE shared definition of "this story's question
list": the standard questions for its story type, minus the hidden ones, with
reworded text applied, plus its custom questions, in the chosen order. Put
that logic in one place on the server and one on the client (or one shared
module), not copied into each file.

## Data (propose, then give me SQL to run; don't run it yourself)
A sensible shape, adjust if the code suggests better:
- `project_custom_questions`: `id uuid` (so `voice_recordings.section_id`,
  which is uuid, works unchanged), `project_id`, `chapter`, `question`,
  `sort_key`, `created_at`.
- `project_question_overrides`: `project_id`, `section_id`, `hidden bool`,
  `custom_text`, `sort_key`, unique on (`project_id`, `section_id`).
- Answers to custom questions go in `story_answers` with `section_id` = the
  custom question's id (as text, as now), with the `question_text` snapshot set.
- RLS: only the story's owner can read and write these rows from the browser;
  the storyteller routes read them through the server as they do now.
- Deleting a custom question that already has an answer: don't delete the
  answer. Either block the delete or hide the question and keep the answer
  out of the book; tell me which you chose.

## Rules to keep
- Existing stories with no customisations must behave exactly as today.
- The free 5-question limit and paid unlocks apply the same way to custom
  questions.
- Voice recordings and QR codes work on custom questions (listen page shows
  the right question).
- The printed book and PDF use the effective list and the snapshot wording.
- Mobile inputs at least 16px; real buttons and labels.

## How to work
- Build this AFTER the scheduled-gift change (GIFT-SCHEDULE.md), in its own
  commits, so either can be reverted alone.
- Add tests for the shared "question list" function: no customisations; one
  hidden; one reworded; a custom question sent next; an answered question
  reworded later keeps its answered wording.
- `npm run build` and `npm run test:cover` must pass.
- Show me the list of places you found, your plan and the SQL before building.
  Show me the diff and test results after. Don't commit, push or deploy until
  I say so, and tell me the deploy order for both features together.
