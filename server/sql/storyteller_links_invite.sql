-- Storyteller invite, step 1 (branch storyteller-invite). Run once in the
-- Supabase SQL editor BEFORE the server and site are deployed. Safe to run
-- twice. The site and server keep working if this hasn't been run yet; the new
-- screen just stays off (the gift check below answers "unsure").

-- 1. New columns on storyteller_links ------------------------------------------
--   shared_via / shared_at   which share button the family tapped, and when
--                            (whatsapp | sms | email | copy). A tap, not proof
--                            it was sent.
--   first_answered_at        when the storyteller first answered (set by the
--                            server). Step 2's reminders read it.
--   emails_stopped_at        set when the STORYTELLER taps "Stop these emails".
--                            Unlike `paused`, the family can't undo it.
alter table public.storyteller_links
  add column if not exists shared_via        text,
  add column if not exists shared_at         timestamptz,
  add column if not exists first_answered_at timestamptz,
  add column if not exists emails_stopped_at timestamptz;

-- Earlier links: the first "X just answered" email to the family is stamped in
-- last_owner_notified_at, which is the closest record of a first answer.
-- (Earlier stops by the storyteller can't be told apart from the family pausing,
-- so emails_stopped_at stays empty for those.)
update public.storyteller_links
   set first_answered_at = last_owner_notified_at
 where first_answered_at is null
   and last_owner_notified_at is not null;

-- 2. The family can't undo the storyteller's "stop", or fake an answer ---------
-- The site updates storyteller_links as the signed-in family member (pausing,
-- recording which button was tapped). Row security lets them edit their own
-- link, but not these two columns: only the server (service role) sets them.
-- And once the storyteller has stopped the emails, the link stays paused.
create or replace function public.storyteller_links_protect()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.emails_stopped_at := old.emails_stopped_at;
    new.first_answered_at := old.first_answered_at;
    if old.emails_stopped_at is not null then
      new.paused := true;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists storyteller_links_protect on public.storyteller_links;
create trigger storyteller_links_protect
  before update on public.storyteller_links
  for each row execute function public.storyteller_links_protect();

-- 3. "Has this account redeemed a gift?" --------------------------------------
-- A gift recipient tells their own story, so the site must never show them
-- "Send Mum her first question". Returns only true/false for the signed-in
-- account; nothing about the gift itself is exposed.
create or replace function public.is_gift_recipient()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.gift_purchases
     where redeemed_by::text = auth.uid()::text
  );
$$;

revoke all on function public.is_gift_recipient() from public, anon;
grant execute on function public.is_gift_recipient() to authenticated;

-- Check: should list the four new columns.
-- select column_name from information_schema.columns
--  where table_name = 'storyteller_links'
--    and column_name in ('shared_via','shared_at','first_answered_at','emails_stopped_at');
