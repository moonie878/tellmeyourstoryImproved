# Christmas launch plan: 8–24 December 2026

**Main message:** "Too late for the post? Schedule their gift for Christmas morning."
**Supporting message:** Make the questions your own: add your own, reword, hide, choose what's sent next.
**Hub (where everything points):** `https://tellmeyourstory.uk/gift?campaign=christmas` (gift page, 20% Christmas gift discount live until 31 Dec). Custom-questions posts point to `/register` (or the dashboard for existing users).
**Conversion event:** gift purchase with `deliveryMode = scheduled`. Secondary: `christmas_banner_clicked` (phase `digital`), sign-ups.
**Tag links:** `?utm_source=<channel>&utm_medium=social&utm_campaign=xmas_schedule` on social; CRM emails link without UTMs (CRM already records sends).

This is a single feature launch with a deadline, so it's one launch day (Thu 10 Dec) and then a steady drumbeat to Christmas Eve. I haven't planned it as a launch week.

## Readiness gate: before anything is announced (Tue 8 – Wed 9 Dec)
Both features are already pushed to `origin/main` (a263e70, a5826a0, 4e7c5f5). Before telling anyone:

- [ ] **The delivery cron is calling `/cron/gift-deliveries` every 10 minutes** on the cron service (it's outside the repo, so I can't see it). Without it, nothing goes out on Christmas morning except the fallback send at payment time. Run it once with `&dry=1` and check the response.
- [ ] **End-to-end test on live:** buy the cheapest gift (£3.99) to your own second address, scheduled 15 minutes ahead. Check the buyer confirmation arrives straight away, the gift arrives once, the redeem link works, and admin shows "sent at".
- [ ] **Render is awake at 7am on 25 Dec:** if the cron pings wake Render, fine; if Render free tier sleeps and the cron times out, the first run may fail. Check the cron service's retry/timeout setting.
- [ ] **Customise questions:** open one real story on a phone, then add, reword, hide and send next. Confirm the storyteller's next weekly email uses it.
- [ ] Supabase migrations for both features have been run (gift columns, `project_custom_questions`, `project_question_overrides`).
- **Stop condition:** a scheduled test gift doesn't arrive, or arrives twice. If so, pause the email and the social posts, and the banner falls back to the instant message (see the banner draft).

## Dated plan

| Date | Owned (email, site) | Rented (social) | Borrowed (partners) |
|------|------|------|------|
| **Tue 8 Dec** | Review these drafts. Readiness checks above. | — | — |
| **Wed 9 Dec** | Merge branch `christmas-scheduled-gift-launch` and deploy (server first, then site). Send both CRM emails to yourself with **Send test**. | Record the 15-second screen recording (script in social-posts.md). | Send partner notes (below). |
| **Thu 10 Dec — launch day** | **Launch email** via CRM bulk send, ~9am. Banner shows the new message. | Day 1: FB, IG Reel, TikTok, LinkedIn | — |
| Fri 11 Dec | Reply to every email reply the same day. | Day 2 | — |
| Sat 12 Dec | — | Day 3 (custom questions) | — |
| Sun 13 Dec | — | Day 4 | — |
| Mon 14 Dec | **Check:** scheduled gifts so far, banner clicks, email replies. Add one Learnings row if something is clear. | Day 5 | Follow up any partner who replied |
| Tue 15 Dec | — | Day 6 (Indie Hackers) | — |
| Wed 16 Dec | — | Day 7 | — |
| Thu 17 Dec | — | Re-post the screen recording as a Story/Reel (best performer from days 1–7) | — |
| Sat 19 Dec | — | FB + IG: "Last weekend before Christmas" (reuse Day 1 copy, new first line) | — |
| Mon 21 Dec | Check the cron is still running (dry run). | TikTok: screen recording again, new caption | — |
| **Tue 22 Dec** | **Last-chance email** via CRM, ~9am (opted-in people only; anyone who already had this template is skipped automatically). | FB, IG, LinkedIn: "Three days left" | — |
| Wed 23 Dec | — | IG/FB Story: the screen recording | — |
| **Thu 24 Dec** | Banner unchanged (still accurate). Last chance to schedule; both CRM templates stop being sendable at midnight. | FB + IG Story, ~10am: "Tonight's the last night to schedule it for 7am tomorrow" | — |
| Fri 25 Dec | Banner switches back to "they get their link instantly" on Christmas Day (built into the banner draft). **7:15am: check admin, scheduled gifts show "sent".** | — | — |
| 27–31 Dec | Discount ends 31 Dec (already configured). Record results in docs/product-marketing.md Learnings. | — | Thank partners |

## Channel notes
- **Email (CRM):** two sends only, opted-in users, consent and duplicate checks already enforced by `crmSendOne`. Both templates refuse to send from 25 Dec.
- **Banner:** the "after 3 December" (`digital`) phase. It already runs until Christmas Day.
- **Gift page:** already says "Or we can email it to them on the day you choose, like Christmas morning." No change needed. Optional: make that line a heading during December. Not included, to keep this batch small.
- **Pinterest:** evergreen pins to `/gift`; they'll keep earning into Mother's Day (UK Mother's Day is 7 March 2027), so word them without "Christmas" in the pin title where possible.
- **Indie Hackers:** one build-in-public post (founder audience, not buyers). Useful for backlinks and feedback, not sales.

## Partner notes
Drafts for Mummy Fever, Living Well Dying Well and St John's Winchester are in [partner-notes.md](partner-notes.md). Send Wed 9 Dec.

## Measures (check Mon 14 and Sun 27 Dec)
- Scheduled gifts bought (admin purchases), and what share of all gifts were scheduled
- Banner clicks in the `digital` phase vs the same days last week
- Launch email and last-chance email: sent / skipped counts from the bulk send summary, replies
- Stories with any customisation (`project_question_overrides` or `project_custom_questions` rows) created since 10 Dec
