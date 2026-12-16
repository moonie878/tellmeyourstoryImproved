// printPricing.ts
//
// Centralised pricing for printed books. Lulu's actual print cost scales
// with page count (thicker spine = more material), so a single flat price
// per binding type either overcharges short books or — as discovered in
// June 2026 — undercharges long books to the point of losing money on
// every order. This file defines page-count brackets per binding type,
// each priced to guarantee a minimum profit even at the most expensive
// page count within that bracket.
//
// To update prices: just edit the `price` values below, and the matching
// amounts in PRINT_PRODUCTS in server/server.js. PRICING_NOTES at the bottom
// has Lulu's real costs (Dec 2026) and the margin at every bracket.

// Marketing-facing "from" price — use this everywhere a single headline
// print price is shown (homepage, pricing page, SEO landing pages, CTAs).
// This MUST match the lowest bracket price in BINDING_CONFIGS below
// (currently softcover, up to 80 pages) — if that bracket price changes,
// update this constant in the same edit so marketing copy never drifts
// out of sync with actual checkout pricing again.
export const PRINTED_BOOK_FROM_PRICE = 21.99

export type BindingId = 'softcover' | 'hardcover' | 'dustjacket' | 'bundle'

export interface PriceBracket {
  maxPages: number   // inclusive upper bound of this bracket
  price: number       // what the customer pays, in GBP, INCLUDING shipping
}

export interface BindingConfig {
  id: BindingId
  label: string
  desc: string
  podId: string
  includesPhotoBook: boolean
  brackets: PriceBracket[]
}

// UK delivery is included in every bracket price below. Lulu charges £4.04
// (MAIL) plus a £0.65 fulfilment fee per order; see PRICING_NOTES.
export const UK_SHIPPING_COST = 4.99

// Print orders go to Lulu with country_code 'GB' (PrintOrderModal.vue), and the
// Keepsake's hardback is redeemed the same way. Shown on pricing, in the
// pricing FAQ and wherever the Keepsake can be bought, so nobody outside the
// UK pays for a book we can't send.
export const PRINT_DELIVERY_NOTE = 'Printed books are delivered to UK addresses only.'

export const BINDING_CONFIGS: BindingConfig[] = [
  {
    id: 'softcover',
    label: 'Softcover',
    desc: 'Perfect bound · standard quality',
    // 80# (~118gsm) coated white since December 2026: less show-through than
    // the 60# uncoated it replaced, for £0.46–£1.60 more per book. Same price.
    podId: '0600X0900.FC.STD.PB.080CW444.MXX',
    includesPhotoBook: false,
    brackets: [
      { maxPages: 80,  price: 21.99 },
      { maxPages: 180, price: 34.99 },
      { maxPages: 280, price: 43.99 },
    ],
  },
  {
    // Re-enabled September 2026, after the cover generator was rewritten to
    // lay hardcover out from Lulu's own sheet dimensions. The earlier version
    // assumed softcover's 3.175mm bleed on every binding, so on a case wrap —
    // which folds 22.225mm around the board — the footer printed outside the
    // finished cover, the design sat 9mm high and the spine title landed on
    // the back. Do not re-enable a binding without checking a generated cover
    // through scripts/check-cover.mjs and Lulu's previewer first.
    //
    // Matte since December 2026 (gloss before). Same Lulu price either way.
    // Margin at each bracket's worst page count is in PRICING_NOTES.
    id: 'hardcover',
    label: 'Hardcover',
    desc: 'Case wrap · premium colour interior',
    podId: '0600X0900.FC.PRE.CW.080CW444.MXX',
    includesPhotoBook: false,
    brackets: [
      { maxPages: 80,  price: 29.99 },
      { maxPages: 180, price: 42.99 },
      { maxPages: 280, price: 52.99 },
    ],
  },
/*
  STILL DISABLED — both need a cover file the rewritten generator has not been
  checked against yet.

  'dustjacket' is Lulu's Hardcover LINEN Wrap: plain cloth boards plus a
  printed paper jacket with two 3in flaps. generateCoverPDF supports flaps,
  but no dust jacket cover has been through check-cover.mjs or Lulu's
  previewer, so it is not safe to sell.

  'bundle' ships a second, separate photo book alongside the story book. The
  photo book cover is currently generated at hardcoded softcover dimensions
  (see DashboardView), which is fine for softcover and wrong for anything else.

  {
    id: 'dustjacket',
    label: 'Hardcover + Dust Jacket',
    desc: 'Linen wrap · foil spine · premium',
    podId: '0600X0900.FC.PRE.LW.080CW444.GNG',
    includesPhotoBook: false,
    brackets: [
      { maxPages: 80,  price: 34.99 },
      { maxPages: 180, price: 46.99 },
      { maxPages: 280, price: 56.99 },
    ],
  },
  {
    id: 'bundle',
    label: 'Story + Photo Book',
    desc: 'Softcover story book AND a separate photo-only book · both delivered together',
    podId: '0600X0900.FC.STD.PB.060UW444.MXX',
    includesPhotoBook: true,
    brackets: [
      { maxPages: 80,  price: 21.99 + 23 },
      { maxPages: 180, price: 34.99 + 23 },
      { maxPages: 280, price: 43.99 + 23 },
    ],
  },
*/
]

/**
 * Returns the correct price for a binding type given the real page count.
 * Pages beyond the largest defined bracket fall back to the top bracket's
 * price — update brackets if you regularly see books longer than 280 pages,
 * since pricing isn't guaranteed accurate beyond the ranges tested against
 * real Lulu cost data.
 */
export function getPrintPrice(bindingId: BindingId, pageCount: number): number {
  const config = BINDING_CONFIGS.find((b) => b.id === bindingId)
  if (!config) throw new Error(`Unknown binding id: ${bindingId}`)

  const bracket = config.brackets.find((b) => pageCount <= b.maxPages)
  return bracket ? bracket.price : config.brackets[config.brackets.length - 1].price
}

export function getBindingConfig(bindingId: BindingId): BindingConfig {
  const config = BINDING_CONFIGS.find((b) => b.id === bindingId)
  if (!config) throw new Error(`Unknown binding id: ${bindingId}`)
  return config
}

/*
PRICING_NOTES — Lulu's real costs, from its print-job cost calculation (sandbox,
15 Dec 2026, delivery to a Southampton address, MAIL). They match Lulu's
published spec sheet. Every figure includes Lulu's UK delivery (£4.04) and
fulfilment fee (£0.65). Margin = price − Lulu cost − Stripe (1.5% + 20p),
at each bracket's worst (highest) page count.

  Softcover, 80# coated (0600X0900.FC.STD.PB.080CW444.MXX) — live
    80 pages  → £9.79    at £21.99 → £11.67
    180 pages → £14.21   at £34.99 → £20.06
    280 pages → £18.63   at £43.99 → £24.50

  Softcover, 60# uncoated (0600X0900.FC.STD.PB.060UW444.MXX) — until Dec 2026
    80 / 180 / 280 pages → £9.33 / £13.18 / £17.03

  Hardcover, premium colour, matte (0600X0900.FC.PRE.CW.080CW444.MXX) — live
  (gloss, …GXX, costs exactly the same)
    80 pages  → £21.92   at £29.99 → £7.42
    180 pages → £33.26   at £42.99 → £8.89
    280 pages → £44.60   at £52.99 → £7.40

  Hardcover, standard colour, matte (0600X0900.FC.STD.CW.080CW444.MXX) — being
  proofed against premium colour
    80 / 180 / 280 pages → £16.39 / £20.81 / £25.23

  Linen + dust jacket, premium colour (0600X0900.FC.PRE.LW.080CW444.GNG) — disabled
    80 / 180 / 280 pages → £25.76 / £37.10 / £48.44

  The £79 Keepsake's included hardback costs up to £44.60 (280 pages).

The figures that used to be here (June 2026) were premium-colour prices and
overstated the softcover's cost by about half.

If Lulu's pricing changes, re-run the cost checks (POST
/print-job-cost-calculations/ in the sandbox) and update these notes.
*/
