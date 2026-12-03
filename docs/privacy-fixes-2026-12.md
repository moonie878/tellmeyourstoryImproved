> **Note (3 December 2026):** section 1 was partly done already in September
> (commit `0e3de12`, "cookie banner fix"): the banner already controlled PostHog,
> Reject already stopped it, and the footer already had "Cookie settings". What
> was still missing (PostHog running before any choice, session replay, clearing
> PostHog storage on Reject) was fixed in `fdf4a35`, in the existing
> `src/lib/consent.ts` / `posthog.ts` design rather than the one described below.
> The reference files in `docs/privacy-fixes-reference/` were outdated copies and
> have been deleted.

# Privacy and signup fixes (2 December 2026)

The reference files in `docs/privacy-fixes-reference/` show the intended end
result, but they were made from OLDER copies of these files. Do not copy them
over the repo versions. Apply the same changes to the current files, keep
everything else in those files as it is, and show Mark the diff.

## 1. Analytics must wait for cookie consent (most important)
Today `CookieBanner.vue` saves the visitor's choice, but `initPostHog()` in
`main.ts` starts PostHog on every page load regardless. Clicking "Reject" does
nothing. The privacy policy (`PrivacyView.vue`) promises analytics only run if
the visitor agrees, so the site is breaking its own policy.

Change `src/lib/posthog.ts` (see reference `posthog.ts`):
- Export `CONSENT_KEY = 'cookie-consent'` and `hasAnalyticsConsent()`, which
  reads the banner's saved JSON and returns `analytics === true`. Wrap
  localStorage access in try/catch.
- In `posthog.init`:
  - `opt_out_capturing_by_default: !consented`
  - `persistence: consented ? 'localStorage+cookie' : 'memory'`
  - `disable_session_recording: true` (session replay off in code, whatever
    the PostHog dashboard says)
  - only register UTM super-properties when consented
- Export `setAnalyticsConsent(granted)`:
  - granted: `set_config({ persistence: 'localStorage+cookie' })`,
    `opt_in_capturing()`, register UTMs, capture a `$pageview`
  - rejected: `opt_out_capturing()`, `set_config({ persistence: 'memory' })`,
    delete existing `ph_*` localStorage keys (but not PostHog's opt-in/out
    flag) and `ph_*_posthog` cookies
- Keep the existing `export { posthog }`.

Change `src/components/legal/CookieBanner.vue` (see reference):
- Accept / Reject both call `setAnalyticsConsent(true|false)` after saving.
- Listen for a window event `open-cookie-settings` that re-opens the banner;
  remove the listener on unmount.
- Keep the existing template and wording.

Change `SiteFooter.vue`: add a "Cookie settings" button next to the Cookies
link that dispatches `new Event('open-cookie-settings')`.

`main.ts` can keep calling `initPostHog()` and capturing `landing_with_utm`
as it does now: PostHog drops events while opted out.

Check after: App.vue's `posthog.identify` / `posthog.reset` still work, and
nothing else calls posthog in a way that breaks while opted out.

## 2. Self-host the fonts
`index.html` loads Playfair Display, DM Sans and Lora from Google's servers,
which sends every visitor's IP address to Google.
- `npm install @fontsource/playfair-display @fontsource/dm-sans @fontsource/lora`
  (ask Mark to approve the install)
- Import in `main.ts`, after `style.css`:
  playfair-display 400, 700, 400-italic; dm-sans 300, 400, 500;
  lora 400, 500, 400-italic.
- Remove every fonts.googleapis.com / fonts.gstatic.com link, preconnect and
  noscript fallback from `index.html`. Search the whole `src` for any other
  Google Fonts `@import` and remove those too.
- Check the family names the CSS uses still match.

## 3. Confirm 18+ at signup
The terms say account holders must be 18 or over; signup never says so.
In `RegisterView.vue`:
- Change the line under the Google button to: "By continuing you confirm
  you're 18 or over and agree to our terms and privacy policy, and may
  receive occasional product updates." Link "terms" to /terms and "privacy
  policy" to /privacy.
- Add under the email "Create account" button: "By creating an account you
  confirm you're 18 or over and agree to our terms and privacy policy."
  Same links, same small grey style.

## 4. Check these November changes are in the repo
These were made on Mark's PC on 25 November. Check each is present; if any is
missing, tell Mark rather than guessing (the PC may not have pushed them):
- `ListenView.vue`: a box under the player, "Someone in your family has
  stories like this", tracked as `listen_cta_clicked`.
- `GiftView.vue`: Trustpilot rating line and three review cards.
- `HomeView.vue`: FAQ item "Is the story written by AI?" and "printed
  softcover book" in the "Why now" card.
- `useTrueBookExport.ts`: `CLOSING_QR_URL` and a QR code on the closing page.
- `src/lib/christmas.ts`: `DISCOUNT_START_DAY = 25`.
- `ChristmasDeadlineBanner.vue`: a site-wide sale (`/site-sale`) variant.
- `AdminCrmView.vue`: date filter and "Email everyone shown".

## Done when
- `npm run build` succeeds and `npm run test:cover` still passes.
- In `npm run dev`, a private window shows the banner; Reject means no
  requests go to PostHog (check the Network tab); "Cookie settings" in the
  footer reopens it; Accept starts sending events.
- No requests to fonts.googleapis.com or fonts.gstatic.com in the Network tab.
- Show Mark the diff and the results, then commit and push only when he says so.
