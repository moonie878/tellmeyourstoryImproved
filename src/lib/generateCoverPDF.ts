import {
  BOARD_OVERHANG,
  EDGE_ALLOWANCE,
  FLAP_W,
  TRIM_H,
  TRIM_W,
  coverGeometry,
  spineFromSheet,
  type BindingType,
  type CoverGeometry,
} from './coverSpec'
import { COVER_COLOURS, ORIGINAL_STYLE, type CoverPalette } from './coverColours'
import { defaultDesign, type CoverDesign, type TextColourInfo } from './coverDesign'
import {
  ascMm, descMm, drawSpineText, drawStack, fitText, gap, newCoverDoc, setDraw, setFill, setTxt, stackHeight,
  type Block,
} from './coverDraw'
import { canvasImageTools, type CoverImageTools } from './coverPhoto'
import { STYLE_DRAWERS, solidWordColours, wholePhotoBlock, type StyleContext } from './coverStyles'

// ─── Lulu cover layout ────────────────────────────────────────────────────────
//
// Dimensions come from Lulu's /cover-dimensions/ endpoint — always pass those
// in as luluWidth/luluHeight/luluSpine.
//
// Every binding constant and every panel edge comes from ./coverSpec.ts, which
// documents where the numbers come from (Lulu's own template) and the history
// of the 2026 hardcover misprints. Read it before changing anything here.
//
// THE LAYOUT RULES:
//   1. Nothing is positioned from TRIM_W or a bleed constant — only from the
//      geometry coverGeometry() derives from Lulu's sheet and spine.
//   2. No hand-tuned offsets. If a print looks off and `npm run test:cover`
//      passes, the constants in coverSpec.ts are wrong, not this layout.
//   3. Every line of text, the cover image and every rule sits
//      inside the panel's safe box: SAFE_MARGIN in from every visible edge,
//      the spine edge included. Text that would not fit is wrapped, then
//      shrunk — never allowed to cross the line.
//   4. Vertical positions are worked out from EB Garamond's real metrics, so
//      the front block can be centred on the board exactly.
//
// `npm run test:cover` generates covers and reads every position back out of
// the PDF to prove all of the above, for every style.
//
// STYLES: a story's saved design (src/lib/coverDesign.ts) picks the style,
// colour, words and photo. With no design this draws the Original style on
// cream, exactly as batch 1 did. Original is drawn below; Classic, Photo,
// Framed and Modern live in ./coverStyles.ts. Every colour is in
// ./coverColours.ts.

export type { BindingType } from './coverSpec'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CoverOptions {
  title: string
  /**
   * The line under the title. Empty or null prints no subtitle. Ignored when
   * a design is given: the design's own subtitle is used.
   */
  subtitle: string | null
  pageCount: number
  /** Original style without a design: the photo above the title. */
  coverImageUrl?: string
  /** Loads a photo URL as a data URL (no canvas tainting). */
  loadImageAsBase64?: (url: string) => Promise<string>
  /**
   * The story's saved cover design. Omitted or null: the Original style on
   * cream with coverImageUrl, as before batch 2.
   */
  design?: CoverDesign | null
  /** A loadable URL for design.photo.path (the caller signs it). */
  photoUrl?: string | null
  /** Photo processing; the browser's canvas unless a test passes its own. */
  imageTools?: CoverImageTools
  /** Resolution photos are drawn at: 300 for print, less for the live preview. */
  photoDpi?: number
  /** How the title colour reads (for the picker). */
  onText?: (info: TextColourInfo) => void
  /** The photo's effective resolution at its printed size (for the picker). */
  onPhoto?: (info: { dpi: number }) => void
  /** No geometry log (the live preview redraws often). */
  quiet?: boolean
  /** Sheet width in mm, from Lulu /cover-dimensions. */
  luluWidth?: number
  /** Sheet height in mm, from Lulu /cover-dimensions. */
  luluHeight?: number
  /** Spine width in mm, from Lulu /cover-dimensions. Strongly preferred. */
  luluSpine?: number
  bindingType?: BindingType
}

/**
 * Works out the spine width to lay the cover out with: Lulu's figure if it
 * gave one, otherwise what the sheet width implies, otherwise page-count maths.
 *
 * Exported so CoverTestPanel reports the same number the PDF is drawn with.
 */
export function resolveSpineMm(opts: {
  totalW: number
  luluSpine?: number
  pageCount?: number
  bindingType?: BindingType
}): { spine: number; source: 'lulu' | 'sheet' | 'pages' } {
  const { totalW, luluSpine, pageCount, bindingType = 'softcover' } = opts

  if (luluSpine && luluSpine > 0) return { spine: luluSpine, source: 'lulu' }

  const bySheet = spineFromSheet(totalW, bindingType)
  if (bySheet > 0) return { spine: bySheet, source: 'sheet' }
  return { spine: getSpineWidthMm(pageCount || 28), source: 'pages' }
}

// ─── Main cover generator ─────────────────────────────────────────────────────

export async function generateCoverPDF(options: CoverOptions): Promise<Blob> {
  const {
    title,
    subtitle,
    pageCount,
    coverImageUrl,
    loadImageAsBase64,
    luluWidth,
    luluHeight,
    luluSpine,
    bindingType = 'softcover',
  } = options

  const isDustJacket = bindingType === 'dustjacket'
  // Sheet arithmetic only — the layout uses the visible edge, from coverGeometry.
  const sheetEdge = EDGE_ALLOWANCE[bindingType] ?? EDGE_ALLOWANCE.softcover

  // ── Sheet size ─────────────────────────────────────────────────────────────
  let totalW = luluWidth
  let totalH = luluHeight

  if (!totalW || !totalH) {
    console.warn(
      `[generateCoverPDF] No luluWidth/luluHeight for bindingType="${bindingType}". ` +
      `Falling back to an estimate — Lulu may reject this. Fetch real dimensions ` +
      `from /lulu-cover-dimensions first.`,
    )
    const estSpine = getSpineWidthMm(pageCount || 28)
    totalW = totalW || TRIM_W * 2 + estSpine + sheetEdge * 2 + (isDustJacket ? FLAP_W * 2 : 0)
    totalH = totalH || TRIM_H + sheetEdge * 2
  }

  // ── Spine ──────────────────────────────────────────────────────────────────
  const { spine, source: spineSource } = resolveSpineMm({
    totalW, luluSpine, pageCount, bindingType,
  })

  if (spineSource !== 'lulu' && !options.quiet) {
    console.warn(
      `[generateCoverPDF] Lulu returned no spine — using ${spine.toFixed(2)}mm ` +
      `derived from the ${spineSource === 'sheet' ? 'sheet width' : 'page count'}.`,
    )
  }

  const g = coverGeometry(totalW, totalH, spine, bindingType)

  // Panel edges are logged so they can be checked against Lulu's template.
  if (!options.quiet) console.log(
    `Cover PDF (${bindingType}): ${g.totalW.toFixed(2)}x${g.totalH.toFixed(2)}mm · ` +
    `spine ${g.spine.toFixed(2)}mm (${spineSource}) · visible panel ${g.panelW.toFixed(2)}mm ` +
    `(page ${TRIM_W} + ${(BOARD_OVERHANG[bindingType] ?? 0).toFixed(3)}mm board) · ` +
    `wrap ${g.edge.toFixed(3)}mm · safe ${g.safe.toFixed(3)}mm · ` +
    `back ${g.backLeft.toFixed(3)}..${g.backRight.toFixed(3)} · ` +
    `front ${g.frontLeft.toFixed(3)}..${g.frontRight.toFixed(3)} · ` +
    `safe band ${g.contentTop.toFixed(2)}..${g.contentBot.toFixed(2)} down`,
  )

  // ── Design ─────────────────────────────────────────────────────────────────
  // No design: Original on cream with the story's cover image, as batch 1.
  // The linen dust jacket (not on sale) only has the Original layout.
  const design: CoverDesign = options.design
    ? { ...options.design, style: isDustJacket ? 'current' : options.design.style }
    : defaultDesign({ title, subtitle: (subtitle ?? '').trim() || null, photoPath: coverImageUrl ? 'cover' : null })
  const sub = (design.subtitle ?? '').trim() || null
  const photoUrl = options.design ? (design.photo ? options.photoUrl : null) : coverImageUrl
  const tools = options.imageTools ?? canvasImageTools(loadImageAsBase64)
  const usesPhoto = design.style !== 'classic' && design.style !== 'modern'

  let photo: StyleContext['photo'] = null
  if (photoUrl && usesPhoto && (options.design || loadImageAsBase64)) {
    try {
      photo = { src: await tools.load(photoUrl), tools }
    } catch (err) {
      // A cover without its photo is better than no book.
      console.warn('[generateCoverPDF] photo could not be loaded; drawing without it', err)
    }
  }

  const doc = newCoverDoc(g)
  const ctx: StyleContext = {
    doc, g, design, title, subtitle: sub,
    spineText: design.spineText || title,
    pageCount,
    photo,
    photoDpi: options.photoDpi ?? 300,
    onText: options.onText,
    onPhoto: options.onPhoto,
  }

  if (design.style !== 'current') {
    await STYLE_DRAWERS[design.style](ctx)
    return doc.output('blob')
  }

  await drawOriginal(ctx, COVER_COLOURS[design.colour], isDustJacket)
  return doc.output('blob')
}

// ─── Original style (batch 1) ─────────────────────────────────────────────────

async function drawOriginal(c: StyleContext, pal: CoverPalette, isDustJacket: boolean) {
  const { doc, g, title } = c
  const col = solidWordColours(c, pal)

  // Background runs to the sheet edge so the wrap folds in the same colour.
  setFill(doc, pal.bg)
  doc.rect(0, 0, g.totalW, g.totalH, 'F')

  // ── Dust jacket flaps ──────────────────────────────────────────────────────
  if (isDustJacket) {
    setFill(doc, ORIGINAL_STYLE.flapBg)
    doc.rect(g.edge, g.edge, FLAP_W, g.totalH - g.edge * 2, 'F')
    doc.rect(g.frontRight, g.edge, FLAP_W, g.totalH - g.edge * 2, 'F')

    setDraw(doc, pal.divider)
    doc.setLineWidth(0.3)
    doc.line(g.backLeft,   g.edge, g.backLeft,   g.totalH - g.edge)
    doc.line(g.frontRight, g.edge, g.frontRight, g.totalH - g.edge)

    doc.setFont('EBGaramond', 'italic')
    doc.setFontSize(9)
    setTxt(doc, ORIGINAL_STYLE.flapText)
    doc.text('Tell Me Your Story', g.edge + FLAP_W / 2, g.totalH / 2, {
      align: 'center', maxWidth: FLAP_W - 12,
    })

    doc.setFont('EBGaramond', 'normal')
    doc.setFontSize(8)
    setTxt(doc, ORIGINAL_STYLE.flapText)
    doc.text('tellmeyourstory.uk', g.frontRight + FLAP_W / 2, g.totalH / 2, {
      align: 'center', maxWidth: FLAP_W - 12,
    })
  }

  // ── Footer (back only) ─────────────────────────────────────────────────────
  // The brand line lives on the back; the front carries only the book's own
  // title. The footer's descenders sit exactly on the safe line.
  const FOOT_PT = 7.5
  const footerBase  = g.contentBot - descMm(FOOT_PT)
  const footerRuleY = footerBase - ascMm(FOOT_PT) - 3
  /** Lowest point the back's main content may reach. */
  const backLimit = footerRuleY - 6

  // ── Front cover ────────────────────────────────────────────────────────────
  // Photo (square corners, no frame), title, ONE ornament, subtitle — centred
  // on the board as one block.

  const textBlocks: Block[] = [
    fitText(doc, title, 'bold', 32, 20, g.safeW, 3, col.title),
    gap(9), { kind: 'ornament', color: pal.rule },
    ...(c.subtitle ? [gap(9), fitText(doc, c.subtitle, 'italic', 12.5, 10, g.safeW, 2, col.sub)] : []),
  ]
  let frontBlocks: Block[] = textBlocks

  if (c.photo) {
    const PHOTO_GAP = 16
    // The photo takes what is left, capped at 56% of the safe height.
    const safeH = g.contentBot - g.contentTop
    const maxIH = Math.min(safeH * 0.56, safeH - stackHeight(textBlocks) - PHOTO_GAP)
    try {
      const img = await wholePhotoBlock(c, g.safeW, maxIH, true)
      if (img) frontBlocks = [img, gap(PHOTO_GAP), ...textBlocks]
    } catch (err) {
      console.warn('[generateCoverPDF] photo could not be drawn; text only', err)
    }
  }

  // Centre the block on the board, then keep it inside the safe band. For any
  // normal title the clamp does nothing.
  const frontH = stackHeight(frontBlocks)
  const frontTop = Math.max(
    g.contentTop,
    Math.min(g.boardCY - frontH / 2, g.contentBot - frontH),
  )
  drawStack(doc, frontBlocks, g.frontCX, frontTop)

  // ── Spine ──────────────────────────────────────────────────────────────────
  // No spine fill and no rules on the folds: the sheet background runs
  // straight across, so a binding that sits a little off the folds shows no
  // colour edge or stray line. Lulu's rules for spine text: see coverDraw.ts.
  if (g.spine > 0) drawSpineText(doc, g, c.spineText, c.pageCount, col.spine)

  // ── Back cover ─────────────────────────────────────────────────────────────

  // Header band bleeds off the top and outer edge so it still reaches the board
  // edge after the wrap folds under, and stops HEADER_SPINE_GAP short of the
  // spine fold so a binding shift never puts a dark edge on the spine. Its
  // label is centred in the visible part of the band, across and down, and
  // the band is tall enough that the label clears the safe line.
  const HEADER_PT = 8
  const headerTextH = ascMm(HEADER_PT) + descMm(HEADER_PT)
  const headerVisibleH = Math.max(
    (g.boardBot - g.boardTop) * 0.12,
    2 * g.safe + headerTextH + 4,
  )
  const headerBot = g.boardTop + headerVisibleH
  const HEADER_SPINE_GAP = 6
  const headerRight = g.backRight - HEADER_SPINE_GAP
  const headerCX = (g.backLeft + headerRight) / 2
  // Widest label that stays centred on headerCX, inside the safety line and
  // at least 2mm inside the band's spine-side end.
  const headerLabelW = 2 * Math.min(
    headerCX - (g.backLeft + g.safe),
    Math.min(g.backRight - g.safe, headerRight - 2) - headerCX,
  )

  setFill(doc, ORIGINAL_STYLE.headerBand)
  doc.rect(0, 0, headerRight, headerBot, 'F')

  drawStack(doc, [
    fitText(doc, 'TELL ME YOUR STORY', 'normal', HEADER_PT, 6, headerLabelW, 1, ORIGINAL_STYLE.headerText),
  ], headerCX, g.boardTop + (headerVisibleH - headerTextH) / 2)

  const desc = 'A life told through memories, moments, and love. Created with Tell Me Your Story — capturing the stories that matter most, before they are lost.'
  const how  = 'Wherever a story was recorded aloud, a code sits beside it on the page. Scan that code with any phone camera and you will hear it told in their own voice.'

  const backBlocks: Block[] = [
    gap(15), { kind: 'ornament', color: pal.rule }, gap(7),
    fitText(doc, `"${title}"`, 'italic', 11, 9, g.safeW, 2, pal.soft),
    gap(9),
    fitText(doc, desc, 'normal', 9, 8, Math.min(g.panelW - 32, g.safeW), 4, pal.soft),
    // How the book works — the one thing a recipient holding this for the
    // first time will not work out on their own.
    gap(12),
    fitText(doc, 'HEAR THEM TELL IT', 'bold', 8, 6, g.safeW, 1, pal.rule),
    gap(5),
    fitText(doc, how, 'normal', 9, 8, Math.min(g.panelW - 36, g.safeW), 4, pal.soft),
  ]
  const backEnd = drawStack(doc, backBlocks, g.backCX, Math.max(headerBot, g.contentTop))
  if (backEnd > backLimit) console.warn('[generateCoverPDF] back text runs into the footer')

  // Back footer — the brand line, moved here from the front.
  setDraw(doc, pal.divider)
  doc.setLineWidth(0.2)
  doc.line(g.backLeft + g.safe, footerRuleY, g.backRight - g.safe, footerRuleY)
  drawStack(doc, [
    fitText(doc, 'Tell Me Your Story · tellmeyourstory.uk', 'normal', FOOT_PT, 6, g.safeW, 1, pal.soft),
  ], g.backCX, footerBase - ascMm(FOOT_PT))
}

// ─── Utilities ────────────────────────────────────────────────────────────────

/** Rough spine width from page count. Fallback only — prefer Lulu's figure. */
export function getSpineWidthMm(pageCount: number): number {
  return pageCount * 0.002252 * 25.4
}

/**
 * Estimated sheet size, for previews and sanity checks only.
 * Real print jobs must use /lulu-cover-dimensions.
 */
export function getCoverDimensions(
  pageCount: number,
  bindingType: BindingType = 'softcover',
) {
  const spine = getSpineWidthMm(pageCount)
  const sheetEdge = EDGE_ALLOWANCE[bindingType] ?? EDGE_ALLOWANCE.softcover
  const flap = bindingType === 'dustjacket' ? FLAP_W : 0
  const width = TRIM_W * 2 + spine + sheetEdge * 2 + flap * 2
  const height = TRIM_H + sheetEdge * 2
  const g: CoverGeometry = coverGeometry(width, height, spine, bindingType)

  return {
    width_mm:  width,
    height_mm: height,
    spine_mm:  spine,
    /** Per-side sheet allowance — for sizing the PDF. */
    edge_mm:   sheetEdge,
    /** Per-side loss — where the visible cover starts. For layout. */
    visible_edge_mm: g.edge,
    /** Finished board size — page plus overhang. */
    board_w_mm: TRIM_W + (BOARD_OVERHANG[bindingType] ?? 0),
    board_h_mm: TRIM_H + (BOARD_OVERHANG[bindingType] ?? 0) * 2,
  }
}
