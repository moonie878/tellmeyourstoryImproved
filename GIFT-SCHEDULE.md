# Scheduled gift delivery

## Why
Gift buyers want the gift to arrive on the day: Christmas morning, a birthday,
Mother's Day. Today a gift purchase emails the link to the BUYER straight away
and they have to forward it themselves. YourStory, our main UK competitor, lets
the buyer choose when the gift email goes out. We want the same, done simply.

## What the buyer sees (GiftView.vue, the "Send your gift" modal)
Add a choice under the existing fields:

- **Send the gift link to me** (default, exactly as today)
- **Email it to them on a date I choose**
  - Their email address (required for this option)
  - Date (date picker, today or later, up to 12 months ahead)
  - Time: a simple select, default 7:00am, UK time (Europe/London)
  - Your name, as they'll see it ("From: …"), required for this option

Show a one-line summary before payment, e.g. "We'll email Mum at
mum@example.com at 7:00am on Friday 25 December." Validate the email and that
the date/time is in the future (in UK time). Keep the modal usable on a phone
(inputs at least 16px so iOS doesn't zoom).

## What happens after payment
- The buyer ALWAYS gets their confirmation email straight away, with the gift
  link as a backup, plus, if scheduled: who it will go to and when, and that
  they can reply to this email to change it.
- If scheduled, the recipient gets a gift email at the chosen time:
  - Subject like "A gift from {buyer name}: tell your story"
  - The buyer's personal message, what Tell Me Your Story is in two lines,
    and the button to open their gift (the existing redeem link)
  - It is a transactional email sent on the buyer's behalf: no marketing
    content, no newsletter sign-up.
- If the chosen time has already passed by the time payment completes, send
  it immediately.
- Each gift is sent once. If the send fails, retry on the next run and log it;
  never send twice.

## How (read the code first, then propose before building)
1. Read, in full: the gift checkout route (`/create-gift-checkout`), the Stripe
   webhook branch that creates `gift_purchases` and sends the gift email,
   `GIFT_PRODUCTS`, GiftView.vue, the gift redeem flow, and how the existing
   scheduled emails (nurture-gate, gift-progress) are triggered on Render.
2. Data: add to `gift_purchases` something like `recipient_email`,
   `buyer_display_name`, `deliver_at` (timestamptz, null = send to buyer now),
   `delivered_at`, `delivery_attempts`, `last_delivery_error`. Give me the SQL
   migration as a file for me to run in Supabase; don't run it yourself.
   Check RLS so the browser can't read other people's gift rows.
3. Carry the new fields through checkout safely (Stripe metadata has size
   limits; the personal message may already be stored another way, so follow
   what the code does now).
4. Sending: reuse whatever already runs the scheduled emails. Every 5–15 minutes,
   find gifts with `deliver_at <= now()` and `delivered_at is null`, send, then
   set `delivered_at`. Make the query safe if two runs overlap.
5. Use the existing Resend setup and email styling. Check Resend's
   `{ error }` result, as the CRM does now; don't mark a failed email as sent.
6. Admin: show the delivery status (scheduled for / sent at / failed) somewhere
   I can see it. The admin purchases page or CRM is fine, whichever is simplest.
7. Privacy: add one plain sentence to the privacy policy saying we store the
   recipient's email only to deliver the gift on the chosen date.

## Done when
- Buying a gift with "send to me" works exactly as before.
- A scheduled gift a few minutes ahead arrives at the right time, once, with
  the right message and a working redeem link, and the buyer got their
  confirmation straight away.
- A date in the past sends immediately.
- A failed send is retried and visible in admin.
- `npm run build` and `npm run test:cover` pass.
- Use Stripe TEST mode for checkout testing; don't create live payments.
- Show me the diff, the SQL file and the test results. Don't commit, push or
  deploy until I say so. Server and site changes will both need deploying, so
  tell me the order.
