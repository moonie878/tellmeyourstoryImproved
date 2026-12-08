# Product Marketing Context — Tell Me Your Story

**Document version:** v1
**Last updated:** 2026-12-08

Every marketing skill reads this first. Claims in public copy must come from the Proof Points and Product sections; if a fact isn't here or on the live site, don't use it.

## Product Overview
**One-liner:** A UK life-story service that asks a parent or grandparent 100+ questions and turns their answers into a book with their voice inside it.
**What it does:** The family (or the storyteller) answers guided questions by typing or talking. Spoken answers are transcribed and the recording is kept. The answers become a keepsake PDF or a printed book, with a QR code beside every recorded answer that plays the original voice.
**Product category:** Life story book / memory book with voice recordings / "gift for parents who have everything". People search for: questions to ask your parents, life story book, Storyworth alternative UK, memory book that plays their voice.
**Product type:** Consumer web app plus print-on-demand books (Vue site, Stripe checkout, printing via Lulu).
**Business model:** Free to start (5 questions, no card). One-time payments, no subscription:
- Keepsake Book £3.99 (PDF, no photos) · Book + Photos £7.99 · All Stories £11.99 · Premium Keepsake £17.99
- **The Keepsake £79**: all 100+ questions, every story type, photos, voice recording, and one printed 6×9 hardback posted to you, UK delivery included. Extra copies £45.
- Printed softcover from £21.99 per copy, UK delivery included (price rises with page count; see `src/lib/printPricing.ts`).
- Tribute video: free to preview, £19.99 to download.
- Gifts: any of the above, bought as a gift link. Christmas gift campaign: 20% off via `/gift?campaign=christmas` until 31 Dec 2026 (`GIFT_CAMPAIGNS` in `server/server.js`).

## Target Audience
**Buyer:** Adults (roughly 30–60, more often daughters) with ageing parents or grandparents, in the UK. Often buying a gift: Christmas, Mother's/Father's Day, milestone birthdays.
**Storyteller:** The parent or grandparent. Often not confident with technology; needs no account. The family sends a link and they get one question a week by email.
**Secondary:** End-of-life doulas, hospices, bereavement and dementia-care professionals, care-home activity coordinators.
**Primary use case:** Capture a loved one's life story, in their own words and voice, before it's too late.
**Jobs to be done:**
- "Help me ask the questions I never got round to asking Mum and Dad."
- "Give me a meaningful present for a parent who has everything."
- "Keep their voice, so the family can hear them after they've gone."
**Use cases:**
- Christmas / birthday gift for a parent or grandparent
- A parent recording their own story for their children (the founder's own reason)
- End-of-life and bereavement: a last gift, a memorial book, a tribute video
- Dementia and care settings: life-story books for reminiscence

## Personas
| Persona | Cares about | Challenge | Value we promise |
|---------|-------------|-----------|------------------|
| Gift buyer | A present that means something, arriving on time | Parent "has everything"; print/post deadlines | A gift they can give digitally, on Christmas morning, with a hardback later |
| Storyteller | Not being made to feel stupid by technology | Typing is hard; doesn't want an account | One question a week by email; they can just talk |
| Professional (doula, care staff) | Something simple to recommend to families | Time; families' tech confidence | Free to start; voice; printed book; free access for the families they support (outreach offer) |

## Problems & Pain Points
**Core problem:** "I wish I'd asked more." The big facts survive; the texture of a life (childhood home, how they met, what frightened them) disappears when they die.
**Why alternatives fall short:**
- Paper guided journals: they have to write it all by hand, and the voice is lost.
- US subscription services: annual plans, US-based, delivery charged to the UK.
- Doing it yourself with a phone recorder: hours of audio nobody ever listens to or turns into a book.
**What it costs them:** The chance to ask, once it's gone. Regret.
**Emotional tension:** Mortality (unspoken), guilt about not having asked, fear the parent won't engage or won't manage the technology.

## Competitive Landscape
Checked December 2026 unless dated otherwise. Keep public claims to what each company's own site says.
**Direct — YourStory (yourstory.co.uk), main UK competitor.** OurStories Ltd, Bristol, sister-and-brother run. £149 one payment, one printed colour hardback (up to 200 pages), free UK delivery, printed in the UK, extra copies £50. Free trial of 3 questions. 30-day money-back until printed. Storyteller answers by replying to an email or online. Buyer can write their own questions and amend future ones; gift email can be scheduled for a date and time. Same £149 for two people. **Voice recording: not mentioned anywhere on their site** (say "not mentioned on their site as of Dec 2026", never "they can't").
**Direct — Storyworth (US):** from £49/year, weekly questions, hardcover included, delivery charged to the UK; voice on upgraded plans; one QR code on the last page. (Checked Sept 2026.)
**Direct — StoryKeeper (London):** from £79 one-time, hardcover + free UK delivery, audio/video, QR per chapter. (Checked Sept 2026.)
**Direct — Remento (US):** voice-first, AI-written stories. See `/remento-review`.
**Secondary:** Paper "Tell Me Your Story" journals (not connected to us); memory boxes.
**Indirect:** Recording a parent on your phone; a ghostwriter (hundreds to thousands of pounds).

## Differentiation
**Key differentiators:**
- Talk to answer: tap the microphone, it types it up and keeps the recording.
- A QR code beside every recorded answer in the printed book that plays their voice (not one code at the back, not one per chapter).
- From £3.99, one-time; print only if you want to. The Keepsake (£79) includes the hardback.
- 5 questions free, no card.
- Built and run by one person in Southampton, for a personal reason (see `/my-story`).
**New in December 2026:**
- **Scheduled gift delivery:** buy a gift and choose the date and time we email it to them, in UK time (e.g. 7am Christmas Day). The buyer gets a confirmation and backup link straight away. If the time has passed at payment, it sends at once.
- **Customise questions** (per story): add your own (up to 50, 300 characters), reword unanswered ones, hide ones that don't fit, and choose "send this one next". Found under "Customise questions" on the dashboard and in the story editor. Free and paid limits apply as normal.
**Honest gaps:** No phone-call recording, no video answers. Hardback only included in the £79 Keepsake. YourStory and StoryKeeper both include a hardback in their headline price.

## Objections
| Objection | Response |
|-----------|----------|
| "Mum won't use an app." | She doesn't need an account. She gets one question a week by email and can just talk. |
| "It's too late for Christmas." | Schedule the gift for 7am Christmas Day. The book is printed once the stories are written, so the post doesn't matter. |
| "Some of the questions aren't right for Dad." | Hide them, reword them, or add your own. |
| "What if it doesn't get finished?" | No deadline, no subscription; you only print when you're ready. |
| "Is it safe/private?" | Only people you share it with can see it (see `/privacy`). |

**Anti-persona:** People wanting a ghostwritten, professionally edited memoir; people wanting video interviews; families outside the UK wanting local printing.

## Switching Dynamics
**Push:** Subscriptions, US delivery charges, hand-writing a journal, no voice.
**Pull:** Their voice in the book; pay once; free to start; UK-made.
**Habit:** "We'll do it next time we visit." A paper journal already in the drawer.
**Anxiety:** Will they engage? Will it look good printed? Will I have wasted money?

## Customer Language
**How they describe the problem:**
- "I wish I'd asked more." (homepage headline, the phrase families use)
- "change some of the questions before they are sent" (customer request, Dec 2026)
**How they describe us (Trustpilot):**
- "It guides you through everything step by step." (Suzanne-May G.)
- "It's made to what you want and how you want to tell them." (Hollie)
- "Such a lovely idea to create something truly special for family and friends to look back on." (Jayne B.)
**Words to use:** their voice, their own words, ask, questions, keepsake, book, Mum/Dad/Gran/Grandad (UK spellings), one question a week, pay once.
**Words to avoid:** "app" in headlines for storytellers (scary), "content", "platform", "AI", "legacy solution", "preserve memories forever", "unlock", "journey". No US spellings (Mom, color).
**Glossary:**
| Term | Meaning |
|------|---------|
| Storyteller | The person whose story it is |
| The Keepsake | £79 bundle including a printed hardback |
| Keepsake Book | £3.99 PDF tier (don't confuse with The Keepsake) |
| Scheduled gift | Gift emailed to the recipient at a chosen date and time |
| Customise questions | Per-story add / reword / hide / send-next |

## Brand Voice
| Attribute | Means | Doesn't mean | Example line |
|-----------|-------|--------------|--------------|
| Warm, plain | Short sentences, everyday words | Sentimental or gushing | "You don't have to plan anything." |
| Honest | Says what it can't do, recommends others when they fit | Self-deprecating | "It's far more likely to be my fault than yours, and I can fix it." |
| Personal | Mark writes as Mark, first person | Overshares the medical story in sales copy | "Just reply and say the word." |
| Gently direct | One clear next step | Pushy urgency, countdown gimmicks | "Open the first question, answer it however it comes out." |

**Tone by context:**
- Support: first person, takes the blame, offers to do it for them.
- Launch: what's new, why (customers asked), one action.
- Errors: plain, what happened, what to do.
- Sales: deadline facts, never invented scarcity.
- Social: founder's voice; real examples; no hype.
**Terms we own:** "their voice in the book", "a QR code beside every recorded story", "I wish I'd asked more".
**Never use (and why):** exclamation marks and emojis in email (reads as mass marketing); made-up stats or reviews (trust and legal); "forever" (we can't promise it); the founder's medical details anywhere except where they match `/my-story` exactly.

## Proof Points
**Metrics:** 16 paying customers (Dec 2026, internal; don't publish the number without Mark's say-so). 10 Trustpilot reviews, rated 5.0 (shown on the site).
**Coverage / endorsements:**
- Featured in Mummy Fever's Christmas Gift Guide 2026: https://mummyfever.co.uk/christmas-gift-guide-2026/ (not yet linked from our site).
- Recommended by Living Well Dying Well (end-of-life doula training); logo on the homepage, links to lwdwtraining.uk.
**Partners for outreach:** Mummy Fever, St John's Winchester, Living Well Dying Well.
**Testimonials:** see Customer Language (Trustpilot, verified).
**Value themes:**
| Theme | Proof |
|-------|-------|
| Their voice, kept | QR code beside every recorded answer; `/listen/:id` pages |
| Easy for them | No account for the storyteller; reviews cite "step by step" |
| Fair price | From £3.99 one-time; £79 Keepsake vs £149 YourStory |
| Made in the UK, by a person | `/my-story` |

## Goals
**Business goal:** More paying customers, Christmas gifts first (season ends 25 Dec).
**Conversion action:** Gift purchase on `/gift`; otherwise free sign-up → paid unlock.
**Current metrics:** 16 paying customers; Trustpilot 5.0 from 10 reviews. Track banner clicks (`christmas_banner_clicked`) and gift purchases with `deliveryMode = scheduled`.

## Learnings
*Decisions and tested lessons. Newest first. Keep it to about 20 active entries.*
| Date | Learning | Evidence | Applies to | Status |
|------|----------|----------|------------|--------|
| 2026-12 | Customers want to change the questions before they're sent | 2 customer requests in a fortnight; built as Customise questions | product, email, social | watch |
| 2026-09 | Comparison pages are the only pages that have converted from search; `/storyworth-alternative` brings ~a quarter of UK search clicks | Search Console notes in `ComparisonLinks.vue` | SEO, competitors | active |
| 2026-11 | The banner sells the deadline; the discount is only shouted in the final fortnight | `christmas.ts` decision | banner, sales | active |

## Changelog
*Newest first. One line per revision: what changed and why.*
- v1 (2026-12-08) — Initial context, drafted from the site, repo docs and Mark's brief; adds YourStory (checked Dec 2026), scheduled gifts and custom questions.
