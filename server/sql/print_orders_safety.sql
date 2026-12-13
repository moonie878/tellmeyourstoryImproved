-- Paid print orders that can't be lost (December 2026).
--
-- Run this in the Supabase SQL editor BEFORE the server change is deployed.
-- It only adds columns and relaxes NOT NULL; no existing row is changed.
--
-- Until now a print_orders row was written by the browser only after Lulu
-- accepted the job, so the address and Lulu job id were always present.
-- Now the server writes the row the moment the order is paid for (the Stripe
-- webhook, or the Keepsake's included book), before there is an address or a
-- Lulu job, and moves it through:
--   AWAITING_ADDRESS -> SENDING -> CREATED (Lulu accepted) or FAILED

alter table public.print_orders
  alter column lulu_print_job_id drop not null,
  alter column shipping_name     drop not null,
  alter column shipping_street1  drop not null,
  alter column shipping_city     drop not null,
  alter column shipping_postcode drop not null;

alter table public.print_orders
  -- Stripe checkout session id, or credit_<uuid> for the Keepsake's book.
  add column if not exists payment_ref              text,
  add column if not exists story_title              text,
  add column if not exists pod_id                   text,
  add column if not exists binding                  text,
  add column if not exists page_count               integer,
  add column if not exists paid_at                  timestamptz,
  add column if not exists credit_id                uuid,
  add column if not exists contact_email            text,
  add column if not exists lulu_error               text,
  add column if not exists address_reminder_sent_at timestamptz,
  add column if not exists confirmation_sent_at     timestamptz,
  -- Written on every status change; the "stuck while sending" retry uses it.
  add column if not exists updated_at               timestamptz not null default now();

-- One row per payment: webhook retries and double clicks update, not duplicate.
-- Old rows have no payment_ref; NULLs don't clash in a unique index.
create unique index if not exists print_orders_payment_ref_key
  on public.print_orders (payment_ref);

-- The reminder cron's lookup.
create index if not exists print_orders_awaiting_idx
  on public.print_orders (status, created_at)
  where address_reminder_sent_at is null;

-- Check: should list the new columns.
select column_name, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'print_orders'
order by ordinal_position;
