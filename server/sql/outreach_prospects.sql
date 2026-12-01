-- Outreach prospects for the admin CRM (/admin/outreach).
--
-- Run once in the Supabase SQL editor.
--
-- Organisations, writers and journalists you might email about the site.
-- Every row comes from a research batch you import yourself, and nothing is
-- sent until you approve it and press Send in the app.
--
-- RLS is on with NO policies: the browser (anon key) can't read or write this
-- table at all. Only the server, using the service role and gated on
-- ADMIN_USER_IDS, touches it — the same model as the people CRM.

create table if not exists public.outreach_prospects (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- Who
  org_name        text not null,
  category        text not null check (category in ('dementia_care', 'bereavement', 'gift_guides', 'local_press', 'other')),
  contact_name    text,
  email           text not null,
  website         text,
  source_url      text not null,          -- the page where they publish this address
  email_verified  boolean not null default false,

  -- Why
  why_fit         text,
  pitch_page      text,
  offer           text,

  -- The email (editable in the app)
  subject         text not null,
  body            text not null,

  -- Where it's at
  status          text not null default 'draft'
                  check (status in ('draft', 'approved', 'sent', 'replied', 'declined', 'do_not_contact')),
  notes           text,
  batch           text,
  sent_at         timestamptz,
  resend_id       text
);

-- One row per address: importing the same batch twice can't double-email anyone.
create unique index if not exists outreach_prospects_email_key
  on public.outreach_prospects (lower(email));

create index if not exists outreach_prospects_status_idx
  on public.outreach_prospects (status);

alter table public.outreach_prospects enable row level security;
-- Deliberately no policies. Service role only.
