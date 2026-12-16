// ─── Lulu cover spec — the single source of truth ────────────────────────────
//
// Imported by src/lib/generateCoverPDF.ts (the cover itself),
// scripts/check-cover.mjs (guide lines) and scripts/test-cover-geometry.mjs
// (the automated test). Node 26 loads this .ts file directly, so keep it to
// plain, erasable TypeScript: no enums, no namespaces, no imports.
//
// THE RULE:
//   Nothing is positioned from TRIM_W or BLEED. Every panel edge is derived
//   from the sheet Lulu returns and the spine Lulu returns, plus the
//   per-binding constants below. There are no hand-tuned nudges anywhere. If a
//   printed book is off and the test passes, a constant here is wrong — fix it
//   here, from a Lulu template, not with an offset in the layout.
//
// ─── Where the hardcover numbers come from ───────────────────────────────────
//
// Lulu's cover template for 0600X0900.FC.PRE.CW.080CW444.GXX at 66 pages
// (kept at scripts/fixtures/lulu-hardcover-6x9-66p-template.pdf; originally
// downloaded as w48pvz9-cover-template.pdf) states:
//
//     TOTAL DOCUMENT SIZE (with wrap)  14" x 10.75"  (355.6mm x 273.05mm)
//     BOOK TRIM SIZE (= the board)     6.25" x 9.5"  (158.75mm x 241.3mm)
//     WRAP AREA (from sheet edge)      0.625"        (15.875mm)
//     SAFETY MARGIN (from wrap edge)   0.625"        (15.875mm)
//     Spine width                      0.25"         (6.35mm)
//
//   Width:  15.875 + 158.75 + 6.35 + 158.75 + 15.875 = 355.6
//   Height: 15.875 + 241.3 + 15.875                  = 273.05
//
// So on that sheet: back board 15.875..174.625, spine 174.625..180.975,
// front board 180.975..339.725, safe areas 31.75..158.75 and 196.85..323.85
// across and 31.75..241.3 down. Board centres: back 95.25, spine 177.8,
// front 260.35, vertical 136.525.
//
// History of the 2026 hardcover bugs, in order:
//   June-Sept: laid out as though only a 3.175mm bleed was lost; the front
//   footer printed 13mm outside the finished cover.
//   October: wrap 22.225mm — over-corrected, panels 6.35mm toward the spine.
//   October: wrap 19.05mm with an assumed 3.175mm (1/8in) board overhang —
//   still 3.175mm toward the spine. Lulu's overhang is 6.35mm (1/4in).
//   6 Oct: wrap 15.875, overhang 6.35, safe 15.875, read off the template.
//   December (see docs/cover-fix-2026-12.md): constants moved here and shared; safe margin enforced on every
//   line of text and image; geometry proven by `npm run test:cover`.
//
// Softcover: the 3.175mm bleed is confirmed by Lulu's /cover-dimensions (the
// sheet is two pages + spine + 2 x 3.175mm). The 12.7mm (0.5in) safety margin
// is Lulu's Book Creation Guide figure; it has not been measured off a
// softcover template. Dustjacket has NOT been checked against a template —
// download the one for 0600X0900.FC.PRE.LW.080CW444.GNG before selling it.

export type BindingType = 'softcover' | 'hardcover' | 'dustjacket'

/**
 * Which cover layout a Lulu package needs, read from its binding segment
 * (Trim.Ink.Quality.BINDING.Paper.Finish): CW = case wrap (hardcover),
 * LW = linen wrap with a dust jacket, anything else (PB, CO…) = softcover.
 * Finish, paper and colour quality don't change the cover geometry, so a
 * matte or standard-colour package gets the same layout as gloss/premium.
 */
export function bindingFromPodId(podId: string | null | undefined): BindingType {
  const binding = String(podId || '').split('.')[3]
  if (binding === 'CW') return 'hardcover'
  if (binding === 'LW') return 'dustjacket'
  return 'softcover'
}

/**
 * Lulu: "If your book is 80 pages or fewer, do not include spine text", and
 * keep 0.125in (3.175mm) between spine text and each spine fold.
 */
export const SPINE_TEXT_MIN_PAGES = 81
export const SPINE_TEXT_CLEARANCE = 3.175

export const TRIM_W = 152.4   // mm — 6in page. Fallback sizing only; never used for layout.
export const TRIM_H = 228.6   // mm — 9in page. Fallback sizing only; never used for layout.
export const FLAP_W = 76.2    // mm — standard 3in dust jacket flap

/**
 * SHEET arithmetic only — how much wider the PDF is than two trimmed pages
 * plus the spine, per side. Use it to estimate the sheet size or infer the
 * spine, never to position anything.
 *
 * Hardcover is 22.225 even though the wrap is 15.875, because
 * 15.875 (wrap) + 158.75 (board) === 22.225 + 152.4 (page).
 */
export const EDGE_ALLOWANCE: Record<BindingType, number> = {
  softcover:  3.175,
  hardcover:  22.225,
  dustjacket: 3.175,
}

/**
 * LAYOUT — how much of each outer sheet edge disappears on the finished book:
 * where the visible cover begins.
 *
 *  softcover              — 3.175mm (0.125in) bleed, trimmed off. Confirmed by Lulu's API.
 *  dustjacket             — 3.175mm, assumed. UNVERIFIED.
 *  hardcover case wrap    — 15.875mm (0.625in) folded under the board. Template.
 */
export const LOST_EDGE: Record<BindingType, number> = {
  softcover:  3.175,
  hardcover:  15.875,
  dustjacket: 3.175,
}

/**
 * How much larger the board is than the trimmed page, on the fore-edge, head
 * and tail (never the spine edge). Hardcover: 6.35mm — a 6x9in page gets a
 * 6.25x9.5in board. Used for checks and the log, not for positioning.
 */
export const BOARD_OVERHANG: Record<BindingType, number> = {
  softcover:  0,
  hardcover:  6.35,
  dustjacket: 0,
}

/**
 * Keep every piece of text, every image and every rule at least this far
 * inside each visible panel edge — the spine edge included.
 * Hardcover 15.875mm is Lulu's template safety margin. Softcover 12.7mm
 * (0.5in) is the Book Creation Guide's paperback figure. Dustjacket 8mm is our
 * own choice, unverified against a template.
 */
export const SAFE_MARGIN: Record<BindingType, number> = {
  softcover:  12.7,
  hardcover:  15.875,
  dustjacket: 8,
}

/** Everything the drawing code needs, all derived from Lulu's sheet. */
export interface CoverGeometry {
  binding: BindingType
  totalW: number
  totalH: number
  /** Visible edge, measured in from every outer sheet edge. */
  edge: number
  safe: number
  flap: number
  spine: number
  spineLeft: number
  spineRight: number
  spineCX: number
  backLeft: number
  backRight: number
  backCX: number
  frontLeft: number
  frontRight: number
  frontCX: number
  panelW: number
  /** Board (visible panel) top and bottom. */
  boardTop: number
  boardBot: number
  boardCY: number
  /** Safe zone top and bottom — keep all text and images between these. */
  contentTop: number
  contentBot: number
  /** Width available for text/images inside one panel's safe zone. */
  safeW: number
}

/**
 * Derives every panel edge from the finished sheet. The cover is symmetrical
 * about the spine, so the spine sits dead centre and each panel runs from its
 * spine fold out to the visible edge.
 */
export function coverGeometry(
  totalW: number,
  totalH: number,
  spineIn: number,
  binding: BindingType,
): CoverGeometry {
  const edge = LOST_EDGE[binding] ?? LOST_EDGE.softcover
  const safe = SAFE_MARGIN[binding] ?? SAFE_MARGIN.softcover
  const sheetEdge = EDGE_ALLOWANCE[binding] ?? EDGE_ALLOWANCE.softcover
  const flap = binding === 'dustjacket' ? FLAP_W : 0

  // Never let a bad spine collapse the layout.
  const maxSpine = totalW - 2 * sheetEdge - 2 * flap - 40
  const spine = Math.max(0, Math.min(spineIn, maxSpine))

  const spineLeft  = (totalW - spine) / 2
  const spineRight = spineLeft + spine

  // Boards butt straight onto the spine folds — Lulu's template has no joint gap.
  const backLeft   = edge + flap
  const backRight  = spineLeft
  const frontLeft  = spineRight
  const frontRight = totalW - edge - flap
  const panelW     = frontRight - frontLeft

  return {
    binding,
    totalW,
    totalH,
    edge,
    safe,
    flap,
    spine,
    spineLeft,
    spineRight,
    spineCX: totalW / 2,
    backLeft,
    backRight,
    backCX: (backLeft + backRight) / 2,
    frontLeft,
    frontRight,
    frontCX: (frontLeft + frontRight) / 2,
    panelW,
    boardTop: edge,
    boardBot: totalH - edge,
    boardCY: totalH / 2,
    contentTop: edge + safe,
    contentBot: totalH - edge - safe,
    safeW: panelW - 2 * safe,
  }
}

/**
 * The spine implied by the sheet width: whatever is left once two trimmed
 * pages, the per-side sheet allowance and any flaps are taken off. Returns 0
 * when the result is not plausible.
 */
export function spineFromSheet(totalW: number, binding: BindingType): number {
  const sheetEdge = EDGE_ALLOWANCE[binding] ?? EDGE_ALLOWANCE.softcover
  const flap = binding === 'dustjacket' ? FLAP_W : 0
  const s = totalW - sheetEdge * 2 - flap * 2 - TRIM_W * 2
  return s > 1 && s < totalW / 3 ? s : 0
}
