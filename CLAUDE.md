# Tell Me Your Story — notes for Claude

UK life-story keepsake service (tellmeyourstory.uk), built and run by Mark in Southampton.
Vue 3 + Vite site on Vercel, prerendered to static HTML; Express server on Render (`server/server.js`); Supabase; Resend for email.

**Always present a plan and wait for Mark's approval before changing files, URLs or content.** Once a batch is approved, carry it out fully.

---

## Outreach (link building)

Getting other sites to mention and link to us is the main lever for traffic. Process:

### 1. Pick targets
Good sources, best first:
- Pages that already feature competitors (Storyworth, Remento, StoryKeeper, From You to Me) — gift roundups, "how to capture a parent's story" articles. Find them with the Semrush connector: `backlinks` report on the competitor's root domain, filtered to `zone` contains `uk`, sorted by `page_authority_score_desc`. It costs 40 API units per row, so keep `display_limit` around 40.
- Dementia and carers' charities, care-home and activity-coordinator networks.
- Bereavement charities, hospices (especially Hampshire), independent funeral directors with resource pages.
- UK gift-guide bloggers (pitch Mother's Day guides in January; Mother's Day UK is the 4th Sunday of Lent).
- Southampton/Hampshire press, local radio, and podcasts (founder story).
- Digital-inclusion groups that help older people use technology.

Skip: paid/sponsored placement sites, coupon sites, spam or hacked pages, direct competitors, anything not UK-based or inactive.

### 2. Research and draft (Workflow)
Use a workflow: one research-and-draft agent per target group, then an independent verify agent per group (pipeline, not a barrier). Keep it under 10 agents. Pass the facts below and the list of already-contacted addresses (export them from `/admin/outreach` or the previous batch files) in `args`.

**Email address rules — non-negotiable:**
- Only addresses the organisation or person publishes themselves on their own site or official profile. Record the exact page as `source_url`.
- Never guess or construct an address (no firstname@domain), never use directories, data brokers or scraped lists.
- No published address → don't draft; list it as a manual action with the contact-form URL.
- Never re-contact an address already in the outreach table.

**Email rules:**
- Plain text, UK English, warm and direct, 110–170 words. No hype, exclamation marks, emojis or bullet lists.
- Open with something specific to them (an article title, a campaign, a service) so it's clearly not a mass mailing.
- Offers allowed: **free access** (for them to try it, or for the families/residents they support) and **Mark's founder story** (press/podcasts). Nothing else: no payment, affiliate deals, link swaps or guest-post packages, and never ask for a link outright.
- Exactly one link to tellmeyourstory.uk — the most relevant page.
- Sign-off: `Mark` / `Founder, Tell Me Your Story` / `Southampton` / `https://tellmeyourstory.uk`
- Last line, always: `If this isn't relevant to you, just reply and say so and I won't get in touch again.`
- Use only the facts below. Never invent statistics, customers, partnerships, awards, coverage or reviews.

### 3. Hand over as an import file
Save a JSON array outside the repo, e.g. `../outreach-batch-YYYY-MM.json`, plus `../outreach-batch-YYYY-MM-extras.json` for runners-up, contact-form-only sites and manual actions. Each row:

```json
{
  "org_name": "", "category": "dementia_care | bereavement | gift_guides | local_press | other",
  "contact_name": null, "email": "", "source_url": "", "website": "", "email_verified": true,
  "why_fit": "", "pitch_page": "https://tellmeyourstory.uk/...", "offer": "", "subject": "", "body": ""
}
```

Before handing over, check every row: 5-ish per category, no duplicate or already-contacted addresses, `email_verified` true, opt-out line present, one link, and read the press emails closely (Mark's medical details must match `/my-story` exactly).

### 4. Mark reviews and sends in the app
`/admin/outreach` (`src/views/AdminOutreachView.vue`, routes at the end of `server/server.js`, table `outreach_prospects` from `server/sql/outreach_prospects.sql`):
Import a batch → every row arrives as a draft → edit → Send test to me → Approve → Send. One at a time; there is deliberately no bulk send. Editing an approved email returns it to draft. Sent rows are locked. "Do not contact" blocks sending forever.

Replies go to mark-griffiths@tellmeyourstory.uk (`OUTREACH_REPLY_TO`), not into the app — Mark marks rows Replied / Declined / Do not contact. Auto-replies are not replies; bounces → Do not contact. At most one follow-up, after 7–10 days.

### Facts for outreach emails (the only claims allowed)
- UK service built and run by Mark in Southampton; helps families capture a loved one's life story.
- 100+ guided questions, answered by typing or speaking; spoken answers are transcribed and the recording is kept.
- Answers become a keepsake PDF or a printed book with a QR code beside every recorded story that plays the original voice.
- Free to start (5 questions, no card); one-time payments from £3.99, no subscription; printed softcover from £21.99 per copy, UK delivery included. Check `src/lib/printPricing.ts` and the pricing page if prices may have changed.
- The storyteller needs no account: the family sends a link and they get one question a week by email.
- Tribute video: free to preview, £19.99 to download.
- Founder story (must match `/my-story`): collapsed at the dinner table in 2017 with total heart block, pacemaker fitted, bicuspid aortic valve; open-heart surgery in 2025 to replace the valve, more surgery since, heart at about 45%, under the heart failure team. Lying in hospital he realised how little his two children would know about him, so he built it himself, from scratch, around work and family life.

---

## SEO rules for the site

- **Pages are prerendered** (`npm run build` = `vite build` + `scripts/prerender.mjs`). The prerender fails the build on broken pages and writes `dist/sitemap.xml`. `@sparticuz/chromium` only works on Linux (Vercel); to test locally, run a temporary copy of the script pointed at installed Chrome.
- **Head tags** come from `src/composables/useSeo.ts` (`PAGE_SEO` and per-view `useSeo()`). Never add a canonical in `index.html`.
- **Every guide must be in `src/data/guides.ts`.** That list drives the `/guides` hub, the "About this guide" author box and related links (`GuideFooter.vue`) and the Article schema. A page missing from it ends up with no internal links.
- **Page dates:** run `npm run page-dates` before building after editing pages; it writes `src/data/pageDates.json` from git history (used for "Last updated", Article dates and sitemap lastmod).
- **FAQ schema must match visible FAQs.** Build it with `faqPageSchema(faqs)` from the same array the page renders (`src/components/seo/FaqList.vue` for a ready-made list). Never put questions in schema that aren't on the page.
- **Never link through a redirect.** Link straight to the final URL. Redirects live in both `vercel.json` (real 308s) and the router.
- **Merging or removing a page:** add the redirect to `vercel.json` and the router, remove its route and view, update `guides.ts`, `ComparisonLinks.vue`, `SiteFooter.vue`, `public/llms.txt` and every internal link, then run `npm run page-dates`.
- **Only promise what the page delivers** (e.g. "100 questions" means 100 on the page).
- **No made-up ratings or reviews in schema** (see `src/lib/seoSchema.ts`).
- New app (non-public) routes must be added to the `rewrites` in `vercel.json`, otherwise they return 404.
