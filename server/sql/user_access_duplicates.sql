-- Remove true duplicate user_access rows (Batch 5b, Dec 2026).
--
-- The unique rule on (user_id, access_type, story_type, variant) treats NULLs
-- as different, so a repeated grant with an empty story_type or variant could
-- add a second identical row. The webhook now adds only missing rows.
--
-- "True duplicate" here means an identical row made within 10 minutes of an
-- older twin (a double grant from one checkout), not a later, separate grant.
-- Access rows are yes/no flags: the app only asks whether a matching row
-- exists, and books are counted in print_orders / print_credits, never here.
--
-- Today this matches exactly one row:
--   7bd066b7-3329-45f8-b4d9-d0c98b177cef  export · with_images
--   (user cdd581e1…, 7 Apr 2026 10:43:17; twin edeaba1a made 10:40:56)
--
-- Deliberately NOT included (months apart, separate grants; identical flags,
-- so harmless, and left as a record of where access came from):
--   c3742111…  print · premium   24 Oct (the £79 test order) vs 10 May
--   61932e3e…  print · standard  11 Dec (a gift redemption)  vs 23 Oct

-- 1. Preview: identical rows made within 10 minutes of an older twin.
select a.id, a.user_id, a.access_type, a.story_type, a.variant, a.created_at,
       b.id as kept_id, b.created_at as kept_created_at
from public.user_access a
join public.user_access b
  on  b.user_id = a.user_id
  and b.access_type = a.access_type
  and b.story_type is not distinct from a.story_type
  and b.variant is not distinct from a.variant
  and (b.created_at, b.id) < (a.created_at, a.id)
  and a.created_at - b.created_at <= interval '10 minutes'
order by a.created_at;

-- 2. Delete that one row, and only while its near-simultaneous twin exists.
delete from public.user_access a
where a.id = '7bd066b7-3329-45f8-b4d9-d0c98b177cef'
and exists (
  select 1 from public.user_access b
  where b.user_id = a.user_id
    and b.access_type = a.access_type
    and b.story_type is not distinct from a.story_type
    and b.variant is not distinct from a.variant
    and (b.created_at, b.id) < (a.created_at, a.id)
    and a.created_at - b.created_at <= interval '10 minutes'
);
-- Expect: DELETE 1
