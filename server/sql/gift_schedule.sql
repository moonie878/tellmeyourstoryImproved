-- Scheduled gift delivery (GIFT-SCHEDULE.md).
--
-- Run once in the Supabase SQL editor, BEFORE deploying the server that uses
-- it. Safe to run twice: every step checks before it changes anything.
--
-- What it does:
--   1. Adds the delivery columns to gift_purchases.
--   2. Makes stripe_session_id unique, so a repeated Stripe webhook can't
--      create a second gift (and send the recipient a second email). If any
--      duplicates already exist it stops and lists them, and nothing changes.
--   3. Turns RLS on and removes every policy on the table. Only the server
--      (service role, which bypasses RLS) reads gift rows; the site never
--      queries this table directly, so the browser should see none of them.

-- ── 0. Look first (optional): current policies on the table ─────────────────
-- select policyname, roles, cmd, qual from pg_policies
--  where schemaname = 'public' and tablename = 'gift_purchases';

-- ── 1. Columns ────────────────────────────────────────────────────────────────
-- recipient_email already exists (the webhook has always written it, empty).
alter table public.gift_purchases
  add column if not exists recipient_email      text,
  add column if not exists buyer_display_name   text,          -- "From: …" on the gift email
  add column if not exists deliver_at           timestamptz,   -- null = link goes to the buyer, as before
  add column if not exists delivered_at         timestamptz,   -- set once the recipient email is accepted
  add column if not exists delivery_claimed_at  timestamptz,   -- a cron run is sending it right now
  add column if not exists delivery_attempts    integer not null default 0,
  add column if not exists last_delivery_error  text,
  add column if not exists created_at           timestamptz;

-- Older rows keep created_at null rather than all pretending to be "today".
alter table public.gift_purchases alter column created_at set default now();

-- What the delivery cron looks for every 10 minutes.
create index if not exists gift_purchases_due_idx
  on public.gift_purchases (deliver_at)
  where delivered_at is null and deliver_at is not null;

-- ── 2. One gift per Stripe checkout ───────────────────────────────────────────
do $$
declare dupes text;
begin
  select string_agg(stripe_session_id || ' (' || n || ' rows)', ', ')
    into dupes
    from (select stripe_session_id, count(*) n
            from public.gift_purchases
           where stripe_session_id is not null
           group by stripe_session_id
          having count(*) > 1) d;

  if dupes is not null then
    raise exception 'Duplicate gifts for these Stripe sessions, fix them first (nothing has been changed): %', dupes;
  end if;
end $$;

create unique index if not exists gift_purchases_stripe_session_key
  on public.gift_purchases (stripe_session_id);

-- ── 3. Browser can't read gift rows ───────────────────────────────────────────
alter table public.gift_purchases enable row level security;

do $$
declare p record;
begin
  for p in select policyname from pg_policies
            where schemaname = 'public' and tablename = 'gift_purchases'
  loop
    execute format('drop policy %I on public.gift_purchases', p.policyname);
    raise notice 'Dropped policy %', p.policyname;
  end loop;
end $$;
-- Deliberately no policies. Service role only.

-- ── Check ─────────────────────────────────────────────────────────────────────
-- Should list the new columns, and no policies:
-- select column_name, data_type from information_schema.columns
--  where table_schema = 'public' and table_name = 'gift_purchases' order by ordinal_position;
-- select * from pg_policies where tablename = 'gift_purchases';
