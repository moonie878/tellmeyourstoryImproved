import jsPDF from 'jspdf'
import { EBGaramondRegular } from '../fonts/EBGaramond-Regular'
import { EBGaramondItalic } from '../fonts/EBGaramond-Italic'
import { EBGaramondBold } from '../fonts/EBGaramond-Bold'
import { EBGaramondBoldItalic } from '../fonts/EBGaramond-BoldItalic'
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
//   3. Every line of text, the cover image, its frame and every rule sits
//      inside the panel's safe box: SAFE_MARGIN in from every visible edge,
//      the spine edge included. Text that would not fit is wrapped, then
//      shrunk — never allowed to cross the line.
//   4. Vertical positions are worked out from EB Garamond's real metrics, so
//      the front block can be centred on the board exactly.
//
// `npm run test:cover` generates covers and reads every position back out of
// the PDF to prove all of the above.

export type { BindingType } from './coverSpec'

const IMG_QUALITY = 0.85

// ─── Type metrics ─────────────────────────────────────────────────────────────
// EB Garamond's ascent and descent, per em, as embedded in the PDF's
// FontDescriptor (/Ascent 1007 /Descent -298) — identical for all four styles.
const PT = 25.4 / 72
const FONT_ASCENT  = 1.007
const FONT_DESCENT = 0.298
const ascMm  = (sizePt: number) => FONT_ASCENT  * sizePt * PT
const descMm = (sizePt: number) => FONT_DESCENT * sizePt * PT
/** Baseline-to-baseline distance for wrapped lines. */
const leadMm = (sizePt: number) => 1.2 * sizePt * PT

// ─── Colours ──────────────────────────────────────────────────────────────────
const C_PAGE_BG   = [248, 244, 239] as const
const C_PRIMARY   = [38, 34, 32]    as const
const C_SECONDARY = [92, 84, 78]    as const
const C_MUTED     = [140, 132, 126] as const
const C_ACCENT    = [148, 116, 74]  as const
const C_DIVIDER   = [221, 214, 206] as const
const C_DARK      = [28, 25, 23]    as const
const C_HEADER_TX = [198, 168, 130] as const

// ─── Helpers ──────────────────────────────────────────────────────────────────

type RGB = readonly number[]
type FontStyle = 'normal' | 'italic' | 'bold' | 'bolditalic'

function setFill(doc: jsPDF, c: RGB) { doc.setFillColor(c[0], c[1], c[2]) }
function setTxt(doc: jsPDF, c: RGB)  { doc.setTextColor(c[0], c[1], c[2]) }
function setDraw(doc: jsPDF, c: RGB) { doc.setDrawColor(c[0], c[1], c[2]) }

/** Ornament is 36mm wide and 2mm tall, centred on (cx, y). */
const ORNAMENT_H = 2
function ornament(doc: jsPDF, cx: number, y: number) {
  setDraw(doc, C_ACCENT)
  doc.setLineWidth(0.3)
  doc.line(cx - 18, y, cx - 6,  y)
  doc.line(cx + 6,  y, cx + 18, y)
  doc.circle(cx,     y, 1.0, 'S')
  doc.circle(cx - 4, y, 0.4, 'S')
  doc.circle(cx + 4, y, 0.4, 'S')
}

async function compressImage(imgData: string, targetW: number, targetH: number): Promise<string> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas')
    const img    = new Image()
    img.onload = () => {
      const scale   = Math.min((targetW * 11.811) / img.width, (targetH * 11.811) / img.height, 1)
      canvas.width  = Math.round(img.width  * scale)
      canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', IMG_QUALITY))
    }
    img.onerror = () => resolve(imgData)
    img.src = imgData
  })
}

// ─── Text fitting and stacking ────────────────────────────────────────────────

interface TextBlock {
  kind: 'text'
  lines: string[]
  size: number
  style: FontStyle
  color: RGB
}
/** `frame` is the gap between the image and its frame line. */
interface ImageBlock { kind: 'image'; data: string; w: number; h: number; frame: number }
const FRAME_LINE = 0.3
/** Image edge to the outside of its frame stroke. */
const framePad = (b: ImageBlock) => b.frame + FRAME_LINE / 2
interface OrnamentBlock { kind: 'ornament' }
interface GapBlock { kind: 'gap'; h: number }
type Block = TextBlock | ImageBlock | OrnamentBlock | GapBlock

/**
 * Wraps `text` to `maxW`, shrinking from `size` toward `minSize` until it fits
 * in `maxLines`. At the minimum size it may run to more lines, but no line is
 * ever wider than `maxW`.
 */
function fitText(
  doc: jsPDF, text: string, style: FontStyle, size: number, minSize: number,
  maxW: number, maxLines: number, color: RGB,
): TextBlock {
  doc.setFont('EBGaramond', style)
  let s = size
  for (;;) {
    doc.setFontSize(s)
    const lines: string[] = doc.splitTextToSize(text, maxW)
    const fits = lines.length <= maxLines && lines.every((l) => doc.getTextWidth(l) <= maxW)
    if (fits || s <= minSize) return { kind: 'text', lines, size: s, style, color }
    s = Math.max(minSize, s - 0.5)
  }
}

const gap = (h: number): GapBlock => ({ kind: 'gap', h })

function blockHeight(b: Block): number {
  switch (b.kind) {
    case 'text':     return ascMm(b.size) + (b.lines.length - 1) * leadMm(b.size) + descMm(b.size)
    case 'image':    return b.h + 2 * framePad(b)
    case 'ornament': return ORNAMENT_H
    case 'gap':      return b.h
  }
}

const stackHeight = (blocks: Block[]) => blocks.reduce((sum, b) => sum + blockHeight(b), 0)

/** Draws the blocks top-down from `top`, each centred on `cx`. Returns the bottom. */
function drawStack(doc: jsPDF, blocks: Block[], cx: number, top: number): number {
  let y = top
  for (const b of blocks) {
    if (b.kind === 'text') {
      doc.setFont('EBGaramond', b.style)
      doc.setFontSize(b.size)
      setTxt(doc, b.color)
      b.lines.forEach((ln, i) => {
        doc.text(ln, cx, y + ascMm(b.size) + i * leadMm(b.size), { align: 'center' })
      })
    } else if (b.kind === 'image') {
      const ix = cx - b.w / 2
      const iy = y + framePad(b)
      setDraw(doc, C_DIVIDER)
      doc.setLineWidth(FRAME_LINE)
      doc.roundedRect(ix - b.frame, iy - b.frame, b.w + 2 * b.frame, b.h + 2 * b.frame, 2, 2)
      doc.addImage(b.data, 'JPEG', ix, iy, b.w, b.h)
    } else if (b.kind === 'ornament') {
      ornament(doc, cx, y + ORNAMENT_H / 2)
    }
    y += blockHeight(b)
  }
  return y
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CoverOptions {
  title: string
  subtitle: string
  pageCount: number
  coverImageUrl?: string
  loadImageAsBase64?: (url: string) => Promise<string>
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

  if (spineSource !== 'lulu') {
    console.warn(
      `[generateCoverPDF] Lulu returned no spine — using ${spine.toFixed(2)}mm ` +
      `derived from the ${spineSource === 'sheet' ? 'sheet width' : 'page count'}.`,
    )
  }

  const g = coverGeometry(totalW, totalH, spine, bindingType)

  // Panel edges are logged so they can be checked against Lulu's template.
  console.log(
    `Cover PDF (${bindingType}): ${g.totalW.toFixed(2)}x${g.totalH.toFixed(2)}mm · ` +
    `spine ${g.spine.toFixed(2)}mm (${spineSource}) · visible panel ${g.panelW.toFixed(2)}mm ` +
    `(page ${TRIM_W} + ${(BOARD_OVERHANG[bindingType] ?? 0).toFixed(3)}mm board) · ` +
    `wrap ${g.edge.toFixed(3)}mm · safe ${g.safe.toFixed(3)}mm · ` +
    `back ${g.backLeft.toFixed(3)}..${g.backRight.toFixed(3)} · ` +
    `front ${g.frontLeft.toFixed(3)}..${g.frontRight.toFixed(3)} · ` +
    `safe band ${g.contentTop.toFixed(2)}..${g.contentBot.toFixed(2)} down`,
  )

  // ── Document ───────────────────────────────────────────────────────────────
  const doc = new jsPDF({
    unit:        'mm',
    format:      [g.totalW, g.totalH],
    orientation: g.totalW > g.totalH ? 'landscape' : 'portrait',
  })

  doc.addFileToVFS('EBGaramond-Regular.ttf',    EBGaramondRegular)
  doc.addFont('EBGaramond-Regular.ttf',    'EBGaramond', 'normal')
  doc.addFileToVFS('EBGaramond-Italic.ttf',     EBGaramondItalic)
  doc.addFont('EBGaramond-Italic.ttf',     'EBGaramond', 'italic')
  doc.addFileToVFS('EBGaramond-Bold.ttf',       EBGaramondBold)
  doc.addFont('EBGaramond-Bold.ttf',       'EBGaramond', 'bold')
  doc.addFileToVFS('EBGaramond-BoldItalic.ttf', EBGaramondBoldItalic)
  doc.addFont('EBGaramond-BoldItalic.ttf', 'EBGaramond', 'bolditalic')

  // Background runs to the sheet edge so the wrap folds in the same colour.
  setFill(doc, C_PAGE_BG)
  doc.rect(0, 0, g.totalW, g.totalH, 'F')

  // ── Dust jacket flaps ──────────────────────────────────────────────────────
  if (isDustJacket) {
    setFill(doc, [242, 237, 230])
    doc.rect(g.edge, g.edge, FLAP_W, g.totalH - g.edge * 2, 'F')
    doc.rect(g.frontRight, g.edge, FLAP_W, g.totalH - g.edge * 2, 'F')

    setDraw(doc, C_DIVIDER)
    doc.setLineWidth(0.3)
    doc.line(g.backLeft,   g.edge, g.backLeft,   g.totalH - g.edge)
    doc.line(g.frontRight, g.edge, g.frontRight, g.totalH - g.edge)

    doc.setFont('EBGaramond', 'italic')
    doc.setFontSize(9)
    setTxt(doc, C_MUTED)
    doc.text('Tell Me Your Story', g.edge + FLAP_W / 2, g.totalH / 2, {
      align: 'center', maxWidth: FLAP_W - 12,
    })

    doc.setFont('EBGaramond', 'normal')
    doc.setFontSize(8)
    setTxt(doc, C_MUTED)
    doc.text('tellmeyourstory.uk', g.frontRight + FLAP_W / 2, g.totalH / 2, {
      align: 'center', maxWidth: FLAP_W - 12,
    })
  }

  // ── Footers (both panels) ──────────────────────────────────────────────────
  // The footer text's descenders sit exactly on the safe line; the rule sits a
  // fixed distance above the taller of the two footers so both rules align.
  const FRONT_FOOT_PT = 7.5
  const BACK_FOOT_PT  = 7
  const footerBase  = g.contentBot - descMm(FRONT_FOOT_PT)
  const footerRuleY = footerBase - ascMm(FRONT_FOOT_PT) - 3
  /** Lowest point the main content on either panel may reach. */
  const contentLimit = footerRuleY - 6

  // ── Front cover ────────────────────────────────────────────────────────────

  let frontBlocks: Block[] | null = null

  if (coverImageUrl && loadImageAsBase64) {
    try {
      const rawImg = await loadImageAsBase64(coverImageUrl)
      const img    = new Image()
      img.src      = rawImg
      await new Promise<void>((resolve, reject) => {
        img.onload  = () => resolve()
        img.onerror = reject
      })

      const titleB = fitText(doc, title, 'bold', 22, 16, g.safeW, 2, C_PRIMARY)
      const subB   = fitText(doc, subtitle, 'italic', 10, 8, g.safeW, 2, C_SECONDARY)
      const textBlocks: Block[] = [
        gap(10), { kind: 'ornament' }, gap(6), titleB, gap(6), { kind: 'ornament' }, gap(7), subB,
      ]

      // The image takes what is left, capped at 46% of the safe height.
      const FRAME = 1.5
      const pad   = FRAME + FRAME_LINE / 2
      const maxIW = g.safeW - 2 * pad
      const maxIH = Math.min(
        (g.contentBot - g.contentTop) * 0.46,
        contentLimit - g.contentTop - stackHeight(textBlocks) - 2 * pad,
      )

      // img.width/height are pixels — convert to mm at 96dpi.
      const PX_TO_MM = 0.2646
      const naturalW = img.width  * PX_TO_MM
      const naturalH = img.height * PX_TO_MM
      const ratio = Math.min(maxIW / naturalW, maxIH / naturalH, 1)
      const iw    = naturalW * ratio
      const ih    = naturalH * ratio

      const compressed = await compressImage(rawImg, iw, ih)
      frontBlocks = [{ kind: 'image', data: compressed, w: iw, h: ih, frame: FRAME }, ...textBlocks]
    } catch {
      frontBlocks = null
    }
  }

  if (!frontBlocks) {
    frontBlocks = [
      fitText(doc, 'A MEMORY WORTH KEEPING', 'normal', 9, 7, g.safeW, 1, C_MUTED),
      gap(8), { kind: 'ornament' }, gap(7),
      fitText(doc, title, 'bold', 26, 16, g.safeW, 3, C_PRIMARY),
      gap(9), { kind: 'ornament' }, gap(8),
      fitText(doc, subtitle, 'italic', 10, 8, g.safeW, 2, C_SECONDARY),
    ]
  }

  // Centre the block on the board, then keep it inside the safe band and clear
  // of the footer. For any normal title the clamp does nothing.
  const frontH = stackHeight(frontBlocks)
  const frontTop = Math.max(
    g.contentTop,
    Math.min(g.boardCY - frontH / 2, contentLimit - frontH),
  )
  drawStack(doc, frontBlocks, g.frontCX, frontTop)

  // Front footer
  setDraw(doc, C_DIVIDER)
  doc.setLineWidth(0.2)
  doc.line(g.frontLeft + g.safe, footerRuleY, g.frontRight - g.safe, footerRuleY)
  drawStack(doc, [
    fitText(doc, 'Tell Me Your Story · tellmeyourstory.uk', 'normal', FRONT_FOOT_PT, 6, g.safeW, 1, C_MUTED),
  ], g.frontCX, footerBase - ascMm(FRONT_FOOT_PT))

  // ── Spine ──────────────────────────────────────────────────────────────────

  if (g.spine > 0) {
    // No spine fill and no rules on the folds: the sheet background
    // (C_PAGE_BG) runs straight across, so a binding that sits a little off
    // the folds shows no colour edge or stray line.

    // Only letter a spine wide enough to carry type legibly.
    if (g.spine >= 6) {
      // Cap the size so the whole line height (ascent + descent) fits across
      // the spine with at least 1mm either side.
      const fitPt = (g.spine - 2) / ((FONT_ASCENT + FONT_DESCENT) * PT)
      const spineFont = Math.min(9, Math.max(6, g.spine * 1.6), fitPt)
      doc.setFont('EBGaramond', 'bold')
      doc.setFontSize(spineFont)
      setTxt(doc, C_PRIMARY)

      // NEVER pass align:'center' together with angle:90. jsPDF applies the
      // centring offset along X instead of along the rotated baseline, so the
      // title slides sideways by half its own length. Positioned by hand:
      //   x — rotated 90°, the glyphs extend `ascent` to the left of the
      //       baseline and `descent` to the right, so the baseline sits
      //       (ascent - descent) / 2 right of the spine centre.
      //   y — rotated text runs upward from the anchor, so start half its
      //       length below the board centre.
      const maxTitleLen = g.contentBot - g.contentTop
      let spineTitle = title
      while (spineTitle.length > 4 && doc.getTextWidth(spineTitle) > maxTitleLen) {
        spineTitle = spineTitle.slice(0, -1)
      }
      if (spineTitle !== title) {
        spineTitle = spineTitle.trimEnd()
        while (spineTitle.length > 1 && doc.getTextWidth(`${spineTitle}…`) > maxTitleLen) {
          spineTitle = spineTitle.slice(0, -1).trimEnd()
        }
        spineTitle = `${spineTitle}…`
      }

      const titleLen = doc.getTextWidth(spineTitle)
      doc.text(
        spineTitle,
        g.spineCX + (ascMm(spineFont) - descMm(spineFont)) / 2,
        g.boardCY + titleLen / 2,
        { angle: 90 },
      )
    }
  }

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

  setFill(doc, C_DARK)
  doc.rect(0, 0, headerRight, headerBot, 'F')

  drawStack(doc, [
    fitText(doc, 'TELL ME YOUR STORY', 'normal', HEADER_PT, 6, headerLabelW, 1, C_HEADER_TX),
  ], headerCX, g.boardTop + (headerVisibleH - headerTextH) / 2)

  const desc = 'A life told through memories, moments, and love. Created with Tell Me Your Story — capturing the stories that matter most, before they are lost.'
  const how  = 'Wherever a story was recorded aloud, a code sits beside it on the page. Scan that code with any phone camera and you will hear it told in their own voice.'

  const backBlocks: Block[] = [
    gap(15), { kind: 'ornament' }, gap(7),
    fitText(doc, `"${title}"`, 'italic', 11, 9, g.safeW, 2, C_SECONDARY),
    gap(9),
    fitText(doc, desc, 'normal', 9, 8, Math.min(g.panelW - 32, g.safeW), 4, C_SECONDARY),
    // How the book works — the one thing a recipient holding this for the
    // first time will not work out on their own.
    gap(12),
    fitText(doc, 'HEAR THEM TELL IT', 'bold', 8, 6, g.safeW, 1, C_ACCENT),
    gap(5),
    fitText(doc, how, 'normal', 9, 8, Math.min(g.panelW - 36, g.safeW), 4, C_SECONDARY),
  ]
  const backEnd = drawStack(doc, backBlocks, g.backCX, Math.max(headerBot, g.contentTop))

  // ── Closing mark ───────────────────────────────────────────────────────────
  // Sits just above the footer so the two read as one foot group.
  const urlB = fitText(doc, 'tellmeyourstory.uk', 'normal', 8, 6, g.safeW, 1, C_MUTED)
  const closeGroup: Block[] = [{ kind: 'ornament' }, gap(7), urlB]
  const closeTop = Math.max(backEnd + 10, contentLimit - stackHeight(closeGroup))
  drawStack(doc, closeGroup, g.backCX, closeTop)

  // Back footer
  setDraw(doc, C_DIVIDER)
  doc.setLineWidth(0.2)
  doc.line(g.backLeft + g.safe, footerRuleY, g.backRight - g.safe, footerRuleY)
  drawStack(doc, [
    fitText(doc, 'Printed by Lulu Press · tellmeyourstory.uk', 'normal', BACK_FOOT_PT, 6, g.safeW, 1, C_MUTED),
  ], g.backCX, footerBase - ascMm(BACK_FOOT_PT))

  return doc.output('blob')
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
