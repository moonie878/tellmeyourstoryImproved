/**
 * christmas.ts — shared Christmas season constants
 *
 * Lulu takes roughly 10–14 days to print, and Royal Mail 2nd Class slows
 * down in December, so 3 December is the safe last order date for printed
 * books. Digital keepsakes have no deadline at all.
 *
 * Each season: update CHRISTMAS_YEAR. Change PRINT_CUTOFF_DAY or
 * SEASON_START_MONTH here only — every label and page reads from this file.
 */

export const CHRISTMAS_YEAR = 2026

/** Day in December after which printed books may not arrive in time */
const PRINT_CUTOFF_DAY = 3

/** Month the banner starts showing (1 = Jan … 10 = Oct) */
const SEASON_START_MONTH = 10

/**
 * When the discount stops being a quiet reward for arriving on a campaign link
 * and starts being advertised on the banner.
 *
 * Brought forward from Black Friday (27 Nov) to 25 Nov so the offer runs for
 * the whole final countdown to the 3 December print date. Still short enough
 * that it reads as a Christmas offer, not the everyday price with a sticker.
 */
const DISCOUNT_START_MONTH = 11
const DISCOUNT_START_DAY = 25

const pad = (n: number) => String(n).padStart(2, '0')

/** Last safe order date for printed books (end of that day, UK time on the visitor's clock) */
export const PRINT_CUTOFF = new Date(`${CHRISTMAS_YEAR}-12-${pad(PRINT_CUTOFF_DAY)}T23:59:59`)

/** e.g. "3 December" */
export const PRINT_CUTOFF_LABEL = `${PRINT_CUTOFF_DAY} December`

/** e.g. "3 Dec" — for tight spaces like the mobile banner */
export const PRINT_CUTOFF_SHORT_LABEL = `${PRINT_CUTOFF_DAY} Dec`

/** Banner starts showing on the 1st of SEASON_START_MONTH */
export const SEASON_START = new Date(`${CHRISTMAS_YEAR}-${pad(SEASON_START_MONTH)}-01T00:00:00`)

/** Digital gifts keep selling right up to the day */
export const CHRISTMAS_DAY = new Date(`${CHRISTMAS_YEAR}-12-25T23:59:59`)

/** Start of the fortnight where the discount is advertised publicly */
export const DISCOUNT_START = new Date(
  `${CHRISTMAS_YEAR}-${pad(DISCOUNT_START_MONTH)}-${pad(DISCOUNT_START_DAY)}T00:00:00`,
)

/** e.g. "27 November" */
export const DISCOUNT_START_LABEL = `${DISCOUNT_START_DAY} November`

/**
 * True while the banner should advertise the discount.
 *
 * Only says WHEN it is appropriate to shout — never whether a discount exists.
 * The live percentage comes from the server (GIFT_CAMPAIGNS in server.js), so
 * the banner can't promise something checkout won't honour.
 */
export function isDiscountWindow(): boolean {
  const now = new Date()
  return now >= DISCOUNT_START && now <= CHRISTMAS_DAY
}

/** True from SEASON_START to Christmas Day */
export function isChristmasSeason(): boolean {
  const now = new Date()
  return now >= SEASON_START && now <= CHRISTMAS_DAY
}

/** True while printed books can still arrive in time */
export function canStillOrderPrint(): boolean {
  return new Date() <= PRINT_CUTOFF
}

/** Whole days left to order a printed book. Zero once the cutoff passes. */
export function daysUntilPrintCutoff(): number {
  const ms = PRINT_CUTOFF.getTime() - Date.now()
  return ms <= 0 ? 0 : Math.ceil(ms / 86_400_000)
}

/** Whole days left until Christmas Day. Zero afterwards. */
export function daysUntilChristmas(): number {
  const ms = CHRISTMAS_DAY.getTime() - Date.now()
  return ms <= 0 ? 0 : Math.ceil(ms / 86_400_000)
}

/**
 * True on Christmas Day itself, UK time. By then "schedule it for Christmas
 * morning" no longer makes sense, so the banner goes back to the instant gift.
 */
export function isChristmasDayUK(now = new Date()): boolean {
  const ukDate = now.toLocaleDateString('en-CA', { timeZone: 'Europe/London' }) // "YYYY-MM-DD"
  return ukDate === `${CHRISTMAS_YEAR}-12-25`
}

/**
 * Which message the banner should show.
 *
 *  'early'     — season start until 14 days before the print cutoff
 *  'countdown' — final 14 days before the print cutoff: urgency
 *  'digital'   — after the print cutoff, before Christmas: digital only
 *  'off'       — outside the season entirely
 */
export type ChristmasPhase = 'early' | 'countdown' | 'digital' | 'off'

export function christmasPhase(): ChristmasPhase {
  if (!isChristmasSeason()) return 'off'
  if (!canStillOrderPrint()) return 'digital'
  if (daysUntilPrintCutoff() <= 14) return 'countdown'
  return 'early'
}
/**
 * The homepage Christmas band ("schedule it for Christmas morning") shows
 * during the season until 23:59 on Christmas Eve, UK time. December is GMT,
 * so UTC is UK time here. From Christmas Day it hides itself, no deploy needed.
 */
export const CHRISTMAS_EVE_END = new Date(`${CHRISTMAS_YEAR}-12-24T23:59:59Z`)

export function showChristmasBand(now = new Date()): boolean {
  return now >= SEASON_START && now <= CHRISTMAS_EVE_END
}
