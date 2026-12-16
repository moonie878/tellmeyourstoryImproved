// ─── Every colour on a printed cover, in one place ───────────────────────────
//
// Change a value here and every cover style, the picker's swatches and the
// live preview follow. Values are sRGB 0–255. Lulu prints CMYK, so expect a
// printed proof to look a little flatter than the screen; judge from proofs.
//
// Lulu: "light tints of 20% or less are hard to control" — keep every solid
// colour well clear of near-white.
//
// Plain TypeScript only (no imports), so scripts can load it as it is.

export type RGB = readonly [number, number, number]

// ─── Cover colours (the board) ───────────────────────────────────────────────

export type CoverColour = 'navy' | 'forest' | 'burgundy' | 'cream' | 'brown'

export interface CoverPalette {
  label: string
  /** The board, spine and wrap. */
  bg: RGB
  /** Title and main text when the customer leaves "Suggested" on. */
  ink: RGB
  /** Subtitle and back-cover text. */
  soft: RGB
  /** Ornaments, rules and the Classic frame line. */
  rule: RGB
  /** The thin line above the back-cover footer (Original style). */
  divider: RGB
  /** The card behind the photo on the Framed style. */
  mat: RGB
}

/** In the order the picker shows them. Cream is the default. */
export const COVER_COLOURS: Record<CoverColour, CoverPalette> = {
  cream: {
    label: 'Cream',
    // Batch 1 values: Original on cream must not change.
    bg: [238, 228, 210], ink: [38, 34, 32], soft: [92, 84, 78], rule: [148, 116, 74],
    divider: [196, 180, 154], mat: [248, 244, 236],
  },
  navy: {
    label: 'Navy',
    bg: [31, 42, 68], ink: [243, 236, 222], soft: [205, 196, 180], rule: [201, 169, 110],
    divider: [86, 96, 120], mat: [246, 240, 230],
  },
  forest: {
    label: 'Forest green',
    bg: [44, 72, 58], ink: [243, 236, 222], soft: [205, 200, 182], rule: [201, 169, 110],
    divider: [92, 118, 104], mat: [246, 240, 230],
  },
  burgundy: {
    label: 'Burgundy',
    bg: [107, 39, 55], ink: [246, 236, 224], soft: [222, 200, 190], rule: [208, 172, 112],
    divider: [146, 86, 100], mat: [246, 240, 230],
  },
  brown: {
    label: 'Brown',
    // Our brand brown, #7C5C3B.
    bg: [124, 92, 59], ink: [248, 240, 226], soft: [232, 214, 190], rule: [226, 196, 140],
    divider: [160, 128, 94], mat: [246, 240, 230],
  },
}

// ─── Text colours (title and subtitle, always the same colour) ───────────────

export type TextColour = 'white' | 'cream' | 'black' | 'brown' | 'navy' | 'gold'

export const TEXT_COLOURS: Record<TextColour, { label: string; rgb: RGB }> = {
  white: { label: 'White',      rgb: [255, 255, 255] },
  cream: { label: 'Cream',      rgb: [243, 236, 222] },
  black: { label: 'Black',      rgb: [22, 20, 18] },
  brown: { label: 'Dark brown', rgb: [62, 44, 30] },
  navy:  { label: 'Navy',       rgb: [31, 42, 68] },
  // Printed ink, not foil. Offered on Classic, Framed and Modern only.
  gold:  { label: 'Gold',       rgb: [196, 160, 98] },
}

// ─── Original style (today's cover, batch 1) ─────────────────────────────────

export const ORIGINAL_STYLE = {
  /** The dark band across the top of the back cover, and its label. */
  headerBand: [28, 25, 23] as RGB,
  headerText: [198, 168, 130] as RGB,
  /** Dust jacket flaps (linen hardback, not on sale). */
  flapBg: [230, 218, 197] as RGB,
  flapText: [112, 102, 92] as RGB,
}

// ─── Photo style ─────────────────────────────────────────────────────────────

/**
 * The soft shade drawn into the photo behind the title. Light text gets the
 * dark tone, dark text the light tone. Opacity runs from maxOpacity at the
 * cover's edge to nothing, along (1 - t)^curve.
 * Stronger gradient: agreed in principle, decide after the proofs. Raise
 * maxOpacity (e.g. 0.88) or heightOfSheet here.
 */
export const PHOTO_GRADIENT = {
  dark: [18, 16, 14] as RGB,
  light: [246, 240, 230] as RGB,
  maxOpacity: 0.82,
  curve: 1.5,
  /** How far down (or up) the cover the shade reaches, as a share of its height. */
  heightOfSheet: 0.5,
}

/** "Continue the photo round the spine and back": the panel behind the back text. */
export const PHOTO_WRAP = {
  backPanel: [20, 18, 16] as RGB,
  backPanelOpacity: 0.55,
  backText: [235, 228, 216] as RGB,
  spineText: [250, 246, 238] as RGB,
}

// ─── Picker guide lines (preview only, never printed) ────────────────────────

export const GUIDE_COLOURS = {
  trim: '#e62828',     // red: board edge / trim
  safe: '#14aa50',     // green dashed: safe area for faces and text
  spine: '#2878e6',    // blue: spine folds
  hinge: '#f0a000',    // orange: hardback hinge
}

/** CSS colour for a swatch. */
export const css = (c: RGB) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`
