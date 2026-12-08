# Two CRM emails (text as it will render; the HTML is in `CRM_TEMPLATES` in server/server.js)

Both: from Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>, reply-to the same, the CRM's usual shell (heading, button, "Mark / Tell Me Your Story", why-line, unsubscribe footer). The 20% line only appears while the Christmas gift campaign is live (read from `GIFT_CAMPAIGNS`, ends 31 Dec). Both refuse to send, including test sends, from 00:00 UK time on 25 December.

Audience: everyone on the board (all statuses). The CRM already skips opted-out, unsubscribed, test accounts and anyone who has had that template.

---

## 1. Launch · template `xmas_scheduled_gift` · send Thu 10 Dec, ~9am

**Subject:** Too late for the post? Schedule it for Christmas morning
**Heading:** Their gift can arrive at 7am on Christmas Day

Hi [first name], the last safe date for posting a printed book has gone, so this week I added something for anyone still sorting out Christmas.

When you buy a Tell Me Your Story gift now, you can choose the date and time we email it to them. Pick 7am on Christmas Day and it will be waiting when they wake up, with your message and a button to open it. You get a confirmation straight away, with a copy of the link in case you'd rather hand it over yourself.

If you choose the Keepsake, the printed hardback is still included. It's printed once their stories are written, so the post doesn't matter.

The other new thing came from two of you asking for it. You can now add your own questions, reword mine, hide any that don't fit, and choose which question goes to them next. It's under Customise questions on each story.

Gifts are 20% off until 31 December through the button below.

**[ Schedule a gift ]** → https://tellmeyourstory.uk/gift?campaign=christmas

Mark
Tell Me Your Story

*You're getting this because you have an account at tellmeyourstory.uk and said yes to emails.*

(≈190 words. One job: schedule a gift. Custom questions gets one paragraph because existing users can use it today.)

---

## 2. Last chance · template `xmas_last_chance` · send Tue 22 Dec, ~9am

**Subject:** There is still time to give it for Christmas morning
**Heading:** Three days left to schedule it

Hi [first name], a short one. If you're still missing a present for a parent or grandparent, you can buy a Tell Me Your Story gift today and have it emailed to them at 7am on Christmas Day.

It takes a couple of minutes. Choose the gift, add their email address and your message, then pick the date and time. You'll get a confirmation straight away.

You can schedule it right up to Christmas Eve. After that you can still buy one and pass the link on yourself the moment you've paid.

Gifts are 20% off until 31 December through the button below.

**[ Schedule their gift ]** → https://tellmeyourstory.uk/gift?campaign=christmas

Mark
Tell Me Your Story

*You're getting this because you have an account at tellmeyourstory.uk and said yes to emails.*

(≈110 words.)

---

### Things I left out on purpose
- **Mummy Fever / Trustpilot / Living Well Dying Well:** these are people who already have an account, so proof adds little and costs length. If you want one line of proof in the last-chance email, I'd use "Mummy Fever put us in their Christmas Gift Guide this year", linking to https://mummyfever.co.uk/christmas-gift-guide-2026/.
- **"16 customers":** not used anywhere public.
