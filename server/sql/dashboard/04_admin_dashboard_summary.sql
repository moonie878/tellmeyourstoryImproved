-- 4 of 5 · admin_dashboard_summary: every dashboard number in one call, as
-- counts and sums. Run after 01–03. Safe to run again (create or replace).
--
-- Called only by the server (server/dashboard.js) with the service role:
--   select public.admin_dashboard_summary('fast', <test emails>, <max attempts>)
--   'fast' (every 2 min): today's money, sign-ups, stories, gifts, cron.
--   'slow' (every 15 min): 30-day and 12-month revenue, product mix,
--          discounts, funnel, story health, lifetime conversion.
--
-- Privacy: it returns counts, amounts, times, product names and keys only.
-- Emails are read inside the function to leave test accounts out and to match
-- buyers to accounts; no email, name or answer text ever leaves it.
--
-- Load: answers are tested with octet_length(answer) > 0, which reads the
-- stored length without loading the text. (An answer of only spaces counts.)
-- Joins compare columns directly so the indexes in 05 are used. The one cast
-- is voice_recordings.section_id (uuid) to text, to match story_answers.section_id
-- (text); the (project_id, section_id) index is still used for project_id. If
-- a column type differs from what this expects, creating the function fails
-- with an error instead of running slowly.
-- statement_timeout below is applied by PostgREST to each call (PostgREST 12+,
-- as on Supabase); the server also gives up on its side after 8 seconds.
--
-- UK time throughout (Europe/London); weeks start on Monday.

create or replace function public.admin_dashboard_summary(
  p_part         text,
  p_test_emails  text[] default '{}',
  p_max_attempts int    default 5
)
returns jsonb
language sql
stable
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
with
k as (
  select
    d                                                                   as today_d,
    (d::timestamp at time zone 'Europe/London')                         as today0,
    (date_trunc('week', d)::date::timestamp at time zone 'Europe/London')  as week0,
    (date_trunc('month', d)::date::timestamp at time zone 'Europe/London') as month0,
    ((date_trunc('month', d) - interval '1 month')::date::timestamp at time zone 'Europe/London') as lastmonth0,
    least(
      (((date_trunc('month', d) - interval '1 month')::date + (d - date_trunc('month', d)::date) + 1)::timestamp at time zone 'Europe/London'),
      (date_trunc('month', d)::date::timestamp at time zone 'Europe/London')
    )                                                                   as lmtd_end
  from (select (now() at time zone 'Europe/London')::date as d) x
),
tests as (
  select lower(btrim(e)) as email from unnest(coalesce(p_test_emails, '{}')) e
),
all_users as (
  select u.id as id, lower(u.email) as email, u.created_at
  from auth.users u
),
real_users as (
  select * from all_users a
  where a.email is null or a.email not in (select t.email from tests t)
),
test_ids as (
  select a.id from all_users a where a.email in (select t.email from tests t)
),
paid as (
  select p.paid_at, p.product, p.product_key, p.amount_minor,
         coalesce(p.discount_minor, 0) as discount_minor,
         p.user_id, lower(p.email) as email, p.stripe_session_id,
         p.raw ->> 'discountPercent' as discount_pct
  from public.purchases p
  where p.status = 'paid' and p.is_test = false
),
-- Every identity that ties an order to a person: account id, checkout email,
-- and for a gift the buyer email on the gift (test gifts have no paid row).
orders as (
  select pd.*, g.buyer as gift_buyer,
         array_remove(array[nullif(pd.email, ''), nullif(g.buyer, '')], null) as emails
  from paid pd
  left join (
    select gp.stripe_session_id, lower(gp.buyer_email) as buyer
    from public.gift_purchases gp
  ) g on g.stripe_session_id = pd.stripe_session_id
),
payer_ids    as (select distinct o.user_id as id from orders o where o.user_id is not null),
payer_emails as (select distinct e as email from orders o, unnest(o.emails) e),
real_payers as (
  select r.* from real_users r
  where r.id in (select id from payer_ids) or r.email in (select email from payer_emails)
),
fast as (
  select jsonb_build_object(
    'today', (select today_d from k),
    'revenue', (
      select jsonb_build_object(
        'today',     jsonb_build_object('gross_minor', coalesce(sum(o.amount_minor) filter (where o.paid_at >= k.today0), 0),     'orders', count(*) filter (where o.paid_at >= k.today0)),
        'week',      jsonb_build_object('gross_minor', coalesce(sum(o.amount_minor) filter (where o.paid_at >= k.week0), 0),      'orders', count(*) filter (where o.paid_at >= k.week0)),
        'month',     jsonb_build_object('gross_minor', coalesce(sum(o.amount_minor) filter (where o.paid_at >= k.month0), 0),     'orders', count(*) filter (where o.paid_at >= k.month0)),
        'lastMonth', jsonb_build_object('gross_minor', coalesce(sum(o.amount_minor) filter (where o.paid_at >= k.lastmonth0 and o.paid_at < k.month0), 0), 'orders', count(*) filter (where o.paid_at >= k.lastmonth0 and o.paid_at < k.month0)),
        'lastMonthToDate', jsonb_build_object('gross_minor', coalesce(sum(o.amount_minor) filter (where o.paid_at >= k.lastmonth0 and o.paid_at < k.lmtd_end), 0), 'orders', count(*) filter (where o.paid_at >= k.lastmonth0 and o.paid_at < k.lmtd_end))
      )
      from paid o, k where o.paid_at >= k.lastmonth0
    ),
    'signups', (
      select jsonb_build_object(
        'today', count(*) filter (where r.created_at >= k.today0),
        'last7', count(*) filter (where r.created_at >= now() - interval '7 days'),
        'month', count(*) filter (where r.created_at >= k.month0)
      ) from real_users r, k
    ),
    'conversion', (
      select jsonb_build_object(
        'days', 30,
        'signups', count(*),
        'paid', count(*) filter (where r.id in (select id from payer_ids) or r.email in (select email from payer_emails))
      ) from real_users r where r.created_at >= now() - interval '30 days'
    ),
    'stories', (
      select jsonb_build_object(
        'today', count(*) filter (where a.updated_at >= k.today0),
        'week', count(*),
        'voice', count(*) filter (where exists (
          select 1 from public.voice_recordings v
          where v.project_id = a.project_id and v.section_id::text = a.section_id))
      )
      from public.story_answers a
      join public.story_projects sp on sp.id = a.project_id
      cross join k
      where a.updated_at >= k.week0
        and octet_length(a.answer) > 0
        and sp.user_id not in (select id from test_ids)
    ),
    -- Gifts: test gifts kept in, as a stuck gift needs action whoever bought it.
    'gifts', (
      select jsonb_build_object(
        'waiting',     count(*) filter (where g.deliver_at is not null and g.delivered_at is null and coalesce(g.delivery_attempts, 0) = 0),
        'retrying',    count(*) filter (where g.deliver_at is not null and g.delivered_at is null and coalesce(g.delivery_attempts, 0) between 1 and p_max_attempts - 1),
        'needsAction', count(*) filter (where g.deliver_at is not null and g.delivered_at is null and coalesce(g.delivery_attempts, 0) >= p_max_attempts),
        'delivered7',  count(*) filter (where g.delivered_at >= now() - interval '7 days'),
        'upcoming',    count(*) filter (where g.deliver_at > now() and g.delivered_at is null and coalesce(g.delivery_attempts, 0) < p_max_attempts),
        'due24h',      count(*) filter (where g.deliver_at > now() and g.deliver_at <= now() + interval '24 hours' and g.delivered_at is null and coalesce(g.delivery_attempts, 0) < p_max_attempts)
      ) from public.gift_purchases g
    ),
    'nextGifts', (
      select coalesce(jsonb_agg(jsonb_build_object('when', x.deliver_at, 'product_key', x.product_key) order by x.deliver_at), '[]'::jsonb)
      from (
        select g.deliver_at, g.product_key from public.gift_purchases g
        where g.deliver_at > now() and g.delivered_at is null and coalesce(g.delivery_attempts, 0) < p_max_attempts
        order by g.deliver_at limit 5
      ) x
    ),
    'recent', (
      select coalesce(jsonb_agg(jsonb_build_object('when', x.paid_at, 'product', x.product, 'amount_minor', x.amount_minor) order by x.paid_at desc), '[]'::jsonb)
      from (select o.paid_at, o.product, o.amount_minor from paid o order by o.paid_at desc limit 5) x
    ),
    'cron', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'job', c.job, 'last_ok_at', c.last_ok_at, 'last_run_at', c.last_run_at,
        'last_run_failed', c.last_error is not null and c.last_run_at is not null and (c.last_ok_at is null or c.last_run_at > c.last_ok_at)
      )), '[]'::jsonb)
      from public.admin_cron_runs c
    )
  ) as j
),
slow as (
  select jsonb_build_object(
    'daily', (
      select jsonb_agg(jsonb_build_object('day', dd.day, 'gross_minor', coalesce(s.gross, 0), 'orders', coalesce(s.n, 0)) order by dd.day)
      from (select (k.today_d - i) as day from k, generate_series(0, 29) i) dd
      left join (
        select (o.paid_at at time zone 'Europe/London')::date as day, sum(o.amount_minor) as gross, count(*) as n
        from paid o, k where o.paid_at >= ((k.today_d - 29)::timestamp at time zone 'Europe/London')
        group by 1
      ) s on s.day = dd.day
    ),
    'monthly', (
      select jsonb_agg(jsonb_build_object('month', to_char(mm.m, 'YYYY-MM'), 'gross_minor', coalesce(s.gross, 0), 'orders', coalesce(s.n, 0)) order by mm.m)
      from (select (date_trunc('month', k.today_d) - make_interval(months => i))::date as m from k, generate_series(0, 11) i) mm
      left join (
        select date_trunc('month', (o.paid_at at time zone 'Europe/London'))::date as m, sum(o.amount_minor) as gross, count(*) as n
        from paid o group by 1
      ) s on s.m = mm.m
    ),
    'productMix', (
      select coalesce(jsonb_agg(jsonb_build_object('product', x.product, 'gross_minor', x.gross, 'orders', x.n)), '[]'::jsonb)
      from (select o.product, sum(o.amount_minor) as gross, count(*) as n from paid o, k where o.paid_at >= k.month0 group by o.product) x
    ),
    -- Gift discounts come off the price before checkout (Stripe records £0), so
    -- the server works them out from list price × orders − amount paid.
    'discountGroups', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'product', x.product, 'product_key', x.product_key, 'gift_discounted', x.gift_discounted,
        'orders', x.n, 'amount_minor', x.amount, 'discount_minor', x.disc, 'with_stripe_discount', x.with_disc)), '[]'::jsonb)
      from (
        select o.product, o.product_key,
               (o.product = 'gift' and coalesce(nullif(o.discount_pct, '')::numeric, 0) > 0) as gift_discounted,
               count(*) as n, sum(o.amount_minor) as amount, sum(o.discount_minor) as disc,
               count(*) filter (where o.discount_minor > 0) as with_disc
        from paid o, k where o.paid_at >= k.month0
        group by 1, 2, 3
      ) x
    ),
    'funnel', (
      select jsonb_build_object(
        'days', 30,
        'signups', count(*),
        'firstAnswer', count(*) filter (where c.answers >= 1),
        'fivePlus', count(*) filter (where c.answers >= 5),
        'paid', count(*) filter (where c.paid)
      )
      from (
        select r.id,
               (r.id in (select id from payer_ids) or r.email in (select email from payer_emails)) as paid,
               (select count(*) from public.story_projects sp
                  join public.story_answers a on a.project_id = sp.id
                 where sp.user_id = r.id and octet_length(a.answer) > 0) as answers
        from real_users r where r.created_at >= now() - interval '30 days'
      ) c
    ),
    'storyHealth', (
      select jsonb_build_object(
        'active', count(*) filter (where l.latest >= now() - interval '14 days'),
        'quiet',  count(*) filter (where l.latest <  now() - interval '14 days'),
        'total',  (select count(*) from public.story_projects sp where sp.user_id in (select id from real_users))
      )
      from (
        select a.project_id, max(a.updated_at) as latest
        from public.story_answers a
        join public.story_projects sp on sp.id = a.project_id
        where a.updated_at >= now() - interval '60 days'
          and octet_length(a.answer) > 0
          and sp.user_id in (select id from real_users)
        group by a.project_id
      ) l
    ),
    'lifetime', (
      select jsonb_build_object(
        'signups', (select count(*) from real_users),
        'paying', (select count(*) from real_payers),
        'orders', (select count(*) from orders),
        'revenue_minor', (select coalesce(sum(o.amount_minor), 0) from orders o),
        'ordersByPaying', (
          select count(*) from orders o
          where o.user_id in (select id from real_payers)
             or exists (select 1 from unnest(o.emails) e where e in (select email from real_payers where email is not null))
        ),
        -- Orders tied to more than one paying account (signed in as one, paid
        -- with another account's email): they make "orders per customer" dip.
        'sharedOrders', (
          select count(*) from orders o
          where (
            select count(distinct rp.id) from real_payers rp
            where rp.id = o.user_id or rp.email = any(o.emails)
          ) > 1
        ),
        -- People who paid with no account at all, once each by email (the gift
        -- buyer's if there is one). Test accounts count as accounts here.
        'noAccountBuyers', (select count(distinct n.email) from (
          select coalesce(nullif(o.gift_buyer, ''), o.email) as email, o.product from orders o
          where cardinality(o.emails) > 0
            and (o.user_id is null or o.user_id not in (select id from all_users))
            and not exists (select 1 from unnest(o.emails) e where e in (select email from all_users where email is not null))
        ) n),
        'noAccountGiftBuyers', (select count(distinct n.email) from (
          select coalesce(nullif(o.gift_buyer, ''), o.email) as email from orders o
          where o.product = 'gift' and cardinality(o.emails) > 0
            and (o.user_id is null or o.user_id not in (select id from all_users))
            and not exists (select 1 from unnest(o.emails) e where e in (select email from all_users where email is not null))
        ) n)
      )
    )
  ) as j
)
select case
  when p_part = 'fast' then (select j from fast)
  when p_part = 'slow' then (select j from slow)
end
$$;

-- Server only: nobody signed in (or not) can call it through the API.
revoke execute on function public.admin_dashboard_summary(text, text[], int) from public, anon, authenticated;
grant  execute on function public.admin_dashboard_summary(text, text[], int) to service_role;
