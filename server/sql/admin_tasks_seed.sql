-- Starting tasks for the phone dashboard. Run once, after admin_tasks.sql.
-- Running it twice would add them twice.

insert into public.admin_tasks (title, due) values
  ('Merge launch branch + deploy Render then Vercel', '2026-12-09'),
  ('Send xmas_scheduled_gift email, post video 1, send partner notes', '2026-12-10'),
  ('Live £3.99 scheduled test gift, then refund', '2026-12-10'),
  ('Rotate leaked keys (Stripe secret, webhook secret, Supabase service role)', '2026-12-11'),
  ('Send Evalynn the St John''s flyer PDF', '2026-12-11'),
  ('Film book + QR clips for video 3', '2026-12-12'),
  ('Send xmas_last_chance email', '2026-12-22'),
  ('Check scheduled gifts delivered (7:30am)', '2026-12-25');
