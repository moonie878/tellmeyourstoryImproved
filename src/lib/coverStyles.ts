// ─── Cover styles: Classic, Photo, Framed, Modern ────────────────────────────
//
// The Original style (batch 1) is drawn in generateCoverPDF.ts. These follow
// the same rules (see the top of that file): every edge from Lulu's sheet via
// coverGeometry(), every mark inside the safe area, spine text only where
// Lulu allows it. `npm run test:cover` checks each one.

import type jsPDF from 'jspdf'
import {
  COVER_COLOURS, PHOTO_GRADIENT, PHOTO_WRAP, TEXT_COLOURS,
  type CoverPalette, type RGB, type TextColour,
} from './coverColours'
import {
  PHOTO_ONTO_SPINE_MM,
  READ_WARN, contrast, contrastRgb, dpiAt, isLightText, nameFromTitle, photoCrop, relLum,
  suggestTextColour, textColoursFor, type CoverDesign, type CoverStyle, type Crop, type TextColourInfo,
} from './coverDesign'
import {
  drawSpineText, drawStack, fitText, gap, setDraw, setFill, stackHeight, textWidth,
  type Block, type ImageBlock,
} from './coverDraw'
import { outputSize, type CoverImageTools, type PhotoGradient, type PhotoSource } from './coverPhoto'
import type { CoverGeometry } from './coverSpec'

export interface StyleContext {
  doc: jsPDF
  g: CoverGeometry
  design: CoverDesign
  title: string
  subtitle: string | null
  spineText: string
  pageCount: number
  photo: { src: PhotoSource; tools: CoverImageTools } | null
  /** Resolution photos are drawn at (300 for print). */
  photoDpi: number
  onText?: (info: TextColourInfo) => void
  onPhoto?: (info: { dpi: number }) => void
}

const HOW_IT_WORKS =
  'Wherever a story was recorded aloud, a small code sits beside it on the page. Scan it with any phone camera to hear it told in their own voice.'
export const BRAND_LINE = 'Tell Me Your Story · tellmeyourstory.uk'

// ─── Colours of the words ────────────────────────────────────────────────────

export interface WordColours { title: RGB; sub: RGB; spine: RGB }

/**
 * Text on a solid cover colour. Suggested (null) keeps the colour's own pair
 * (a strong title and a softer subtitle); a chosen colour is used for both.
 * The spine follows the title unless that wouldn't read on the cover colour.
 */
export function solidWordColours(c: Pick<StyleContext, 'design' | 'onText'>, pal: CoverPalette): WordColours {
  const d = c.design
  const chosen = d.textColour ? TEXT_COLOURS[d.textColour].rgb : null
  const title = chosen ?? pal.ink
  const ratios: Partial<Record<TextColour, number>> = {}
  for (const t of textColoursFor(d.style)) ratios[t] = round1(contrastRgb(TEXT_COLOURS[t].rgb, pal.bg))
  const ratio = round1(contrastRgb(title, pal.bg))
  c.onText?.({ suggested: null, chosen: d.textColour, ratios, ratio, warn: ratio < READ_WARN })
  return { title, sub: chosen ?? pal.soft, spine: ratio >= READ_WARN ? title : pal.ink }
}

const round1 = (v: number) => Math.round(v * 10) / 10

// ─── Photos ──────────────────────────────────────────────────────────────────

/**
 * The whole photo (no crop), as large as fits maxW x maxH. `capAt96dpi` keeps
 * Original's batch 1 rule: a small photo is never blown up past its 96dpi size.
 */
export async function wholePhotoBlock(
  c: StyleContext, maxW: number, maxH: number, capAt96dpi = false,
): Promise<ImageBlock | null> {
  if (!c.photo) return null
  const { src, tools } = c.photo
  const PX_TO_MM = 0.2646
  const aspect = src.width / src.height
  let w = Math.min(maxW, maxH * aspect)
  if (capAt96dpi) w = Math.min(w, src.width * PX_TO_MM)
  const h = w / aspect
  const crop: Crop = { x: 0, y: 0, w: src.width, h: src.height }
  const { outW, outH } = outputSize(crop, w, h, c.photoDpi)
  c.onPhoto?.({ dpi: Math.round(dpiAt(src.width, w)) })
  const data = await tools.render(src, { crop, outW, outH, bw: !!c.design.photo?.bw })
  return { kind: 'image', data, w, h }
}

// ─── Shared back cover (new styles) ──────────────────────────────────────────

function drawStyleBack(c: StyleContext, pal: CoverPalette, onPhoto = false) {
  const { doc, g } = c
  const w = Math.min(g.safeW, 92)
  const ink = onPhoto ? PHOTO_WRAP.backText : pal.ink
  const soft = onPhoto ? PHOTO_WRAP.backText : pal.soft
  const blocks: Block[] = [
    fitText(doc, c.title, 'italic', 14, 11, w, 2, ink),
    gap(7), { kind: 'rule', w: 24, color: pal.rule, lineWidth: 0.35 }, gap(7),
    fitText(doc, HOW_IT_WORKS, 'normal', 10, 9, w, 5, soft),
  ]
  const h = stackHeight(blocks)
  const top = Math.max(g.contentTop, g.boardCY - h / 2 - 8)
  const FOOT_PT = 8
  const foot = fitText(doc, BRAND_LINE, 'normal', FOOT_PT, 6, g.safeW, 1, soft)
  const footTop = g.contentBot - stackHeight([foot])

  if (onPhoto) {
    // Soft panels so the words read on any photo.
    const panel = (x: number, y: number, pw: number, ph: number) => {
      doc.setGState(new (doc as any).GState({ opacity: PHOTO_WRAP.backPanelOpacity }))
      setFill(doc, PHOTO_WRAP.backPanel)
      doc.rect(x, y, pw, ph, 'F')
      doc.setGState(new (doc as any).GState({ opacity: 1 }))
    }
    const pad = Math.min(10, g.safe - 1)
    panel(g.backCX - w / 2 - pad, top - pad, w + 2 * pad, h + 2 * pad)
    const fw = textWidth(doc, foot)
    panel(g.backCX - fw / 2 - 4, footTop - 3, fw + 8, stackHeight([foot]) + 3 + Math.min(3, g.safe - 1))
  }

  drawStack(doc, blocks, g.backCX, top)
  drawStack(doc, [foot], g.backCX, footTop)
}

function solidBackground(c: StyleContext, pal: CoverPalette) {
  setFill(c.doc, pal.bg)
  c.doc.rect(0, 0, c.g.totalW, c.g.totalH, 'F')
}

const safeH = (g: CoverGeometry) => g.contentBot - g.contentTop

// ─── Classic: words only, a fine frame line ──────────────────────────────────

/** The frame sits just inside Lulu's safety line. */
export const CLASSIC_FRAME_INSET = 0.6
const CLASSIC_PAD = 8

async function drawClassic(c: StyleContext) {
  const { doc, g } = c
  const pal = COVER_COLOURS[c.design.colour]
  solidBackground(c, pal)
  const col = solidWordColours(c, pal)

  setDraw(doc, pal.rule)
  doc.setLineWidth(0.3)
  const inset = CLASSIC_FRAME_INSET
  doc.rect(g.frontLeft + g.safe + inset, g.contentTop + inset, g.safeW - 2 * inset, safeH(g) - 2 * inset)

  const maxW = g.safeW - 2 * (inset + CLASSIC_PAD)
  const blocks: Block[] = [
    fitText(doc, c.title, 'normal', 38, 24, maxW, 3, col.title),
    gap(11), { kind: 'rule', w: 30, color: pal.rule, lineWidth: 0.45 },
    ...(c.subtitle ? [gap(11), fitText(doc, c.subtitle, 'italic', 13, 10, maxW, 2, col.sub)] : []),
  ]
  const H = stackHeight(blocks)
  drawStack(doc, blocks, g.frontCX, g.contentTop + (safeH(g) - H) * 0.4)

  drawSpineText(doc, g, c.spineText, c.pageCount, col.spine)
  drawStyleBack(c, pal)
}

// ─── Framed: the photo on a card, title above, centred on the cover ──────────

const MAT = 4

async function drawFramed(c: StyleContext) {
  const { doc, g } = c
  const pal = COVER_COLOURS[c.design.colour]
  solidBackground(c, pal)
  const col = solidWordColours(c, pal)
  const sw = g.safeW

  const t = fitText(doc, c.title, 'normal', 30, 20, sw, 2, col.title)
  const s = c.subtitle ? fitText(doc, c.subtitle, 'italic', 12, 10, sw, 2, col.sub) : null
  const img = await wholePhotoBlock(c, sw * 0.72, safeH(g) * 0.42)

  if (!img) {
    // No photo chosen: words only, with the ornament.
    const blocks: Block[] = [t, gap(10), { kind: 'ornament', color: pal.rule }, ...(s ? [gap(10), s] : [])]
    drawStack(doc, blocks, g.frontCX, g.contentTop + (safeH(g) - stackHeight(blocks)) / 2)
  } else {
    const cardH = img.h + 2 * MAT
    const H = stackHeight([t]) + 12 + cardH + (s ? 12 + stackHeight([s]) : 0)
    let y = g.contentTop + (safeH(g) - H) / 2
    y = drawStack(doc, [t], g.frontCX, y) + 12
    const x = g.frontCX - img.w / 2 - MAT
    setFill(doc, pal.mat)
    doc.rect(x, y, img.w + 2 * MAT, cardH, 'F')
    setDraw(doc, pal.rule)
    doc.setLineWidth(0.3)
    doc.rect(x, y, img.w + 2 * MAT, cardH)
    doc.addImage(img.data, 'JPEG', g.frontCX - img.w / 2, y + MAT, img.w, img.h)
    y += cardH + 12
    if (s) drawStack(doc, [s], g.frontCX, y)
  }

  drawSpineText(doc, g, c.spineText, c.pageCount, col.spine)
  drawStyleBack(c, pal)
}

// ─── Modern: a big name, years, set left ─────────────────────────────────────

/** Modern's words start this far inside the safety line. */
export const MODERN_INDENT = 2

async function drawModern(c: StyleContext) {
  const { doc, g } = c
  const d = c.design
  const pal = COVER_COLOURS[d.colour]
  solidBackground(c, pal)
  const col = solidWordColours(c, pal)
  const left = g.frontLeft + g.safe + MODERN_INDENT
  const maxW = g.safeW - MODERN_INDENT

  const name = d.name || nameFromTitle(c.title) || c.title
  const blocks: Block[] = [fitText(doc, name, 'normal', 60, 34, maxW, 2, col.title)]
  if (d.years) blocks.push(gap(5), fitText(doc, d.years, 'italic', 18, 12, maxW, 1, col.sub))
  blocks.push(gap(10), { kind: 'rule', w: 22, color: pal.rule, lineWidth: 0.45 })
  // Large enough to balance the name (16pt, down to 12 for a long one).
  if (c.subtitle) blocks.push(gap(9), fitText(doc, c.subtitle, 'italic', 16, 12, maxW, 2, col.sub))
  const H = stackHeight(blocks)
  const top = Math.max(g.contentTop, Math.min(g.contentTop + safeH(g) * 0.3, g.contentBot - H))
  drawStack(doc, blocks, left, top, 'left')

  drawSpineText(doc, g, c.spineText, c.pageCount, col.spine)
  drawStyleBack(c, pal)
}

// ─── Photo: the photo fills the front ────────────────────────────────────────

/** Words sit this far inside the safe area, at the top or the bottom. */
const PHOTO_TEXT_INSET = 4
/** Text colours are judged on a small copy of the photo, this many pixels per inch. */
const SAMPLE_PPI = 40

async function drawPhoto(c: StyleContext) {
  const { doc, g } = c
  const d = c.design
  const pal = COVER_COLOURS[d.colour]
  solidBackground(c, pal)

  // Plain spine and back by default; the photo can run round them.
  const frame = d.wrapPhoto
    ? { x: 0, y: 0, w: g.totalW, h: g.totalH }
    : { x: g.spineRight - PHOTO_ONTO_SPINE_MM, y: 0, w: g.totalW - g.spineRight + PHOTO_ONTO_SPINE_MM, h: g.totalH }
  const top = d.textPos === 'top'
  const sw = g.safeW
  const WRAP_FEATHER_PAST_FOLD = 8 // mm

  // Lay the words out first (colour doesn't change the layout), so we know
  // exactly what sits behind them.
  const t = fitText(doc, c.title, 'normal', 36, 22, sw, 2, [0, 0, 0])
  const s = c.subtitle ? fitText(doc, c.subtitle, 'italic', 13, 10, sw, 2, [0, 0, 0]) : null
  const words: Block[] = [t, ...(s ? [gap(7), s] : [])]
  const H = stackHeight(words)
  const y0 = top ? g.contentTop + PHOTO_TEXT_INSET : g.contentBot - PHOTO_TEXT_INSET - H
  const tw = Math.max(textWidth(doc, t), s ? textWidth(doc, s) : 0)
  const behind = { x: g.frontCX - tw / 2 - 2, y: y0 - 2, w: tw + 4, h: H + 4 }

  const ratios: Partial<Record<TextColour, number>> = {}
  let suggested: TextColour
  let drawPhotoWith: ((chosen: TextColour) => Promise<void>) | null = null

  if (c.photo) {
    const { src, tools } = c.photo
    const p = d.photo!
    const crop = photoCrop(src.width, src.height, frame.w, frame.h, p.zoom, p.x, p.y)
    c.onPhoto?.({ dpi: Math.round(dpiAt(crop.w, frame.w)) })

    const gradient = (light: boolean, pxPerMm: number): PhotoGradient => ({
      fromTop: top,
      tone: light ? PHOTO_GRADIENT.dark : PHOTO_GRADIENT.light,
      maxOpacity: PHOTO_GRADIENT.maxOpacity,
      curve: PHOTO_GRADIENT.curve,
      // Wrapped: fades in across the spine to full strength just past the
      // fold, so there's no hard edge on the spine or the hinge.
      // Plain spine: the shade covers the strip on the spine too.
      x0: d.wrapPhoto ? (g.spineRight + WRAP_FEATHER_PAST_FOLD - frame.x) * pxPerMm : 0,
      feather: d.wrapPhoto ? (g.spineRight - g.spineLeft + WRAP_FEATHER_PAST_FOLD) * pxPerMm : 0,
      height: g.totalH * PHOTO_GRADIENT.heightOfSheet * pxPerMm,
    })

    // Each colour against the worst part of what's behind it, with the
    // gradient that colour gets: the brightest 10% under light text, the
    // darkest 10% under dark text.
    const k = SAMPLE_PPI / 25.4
    const small = { crop, outW: frame.w * k, outH: frame.h * k, bw: p.bw }
    const region = { x: (behind.x - frame.x) * k, y: (behind.y - frame.y) * k, w: behind.w * k, h: behind.h * k }
    const [underLight, underDark] = await Promise.all([
      tools.luminance(src, { ...small, gradient: gradient(true, k) }, region),
      tools.luminance(src, { ...small, gradient: gradient(false, k) }, region),
    ])
    for (const tc of textColoursFor('photo')) {
      const L = relLum(TEXT_COLOURS[tc].rgb)
      ratios[tc] = round1(isLightText(tc) ? contrast(L, underLight.hi) : contrast(L, underDark.lo))
    }
    suggested = suggestTextColour(ratios)

    drawPhotoWith = async (chosen) => {
      const { outW, outH } = outputSize(crop, frame.w, frame.h, c.photoDpi)
      const data = await tools.render(src, { crop, outW, outH, bw: p.bw, gradient: gradient(isLightText(chosen), outW / frame.w) })
      doc.addImage(data, 'JPEG', frame.x, frame.y, frame.w, frame.h)
    }
  } else {
    // No photo yet: the words sit on the cover colour.
    for (const tc of textColoursFor('photo')) ratios[tc] = round1(contrastRgb(TEXT_COLOURS[tc].rgb, pal.bg))
    suggested = suggestTextColour(ratios)
  }

  const chosen = d.textColour && textColoursFor('photo').includes(d.textColour) ? d.textColour : suggested
  const ratio = ratios[chosen] ?? 0
  c.onText?.({ suggested, chosen: d.textColour, ratios, ratio, warn: ratio < READ_WARN, area: behind })
  if (drawPhotoWith) await drawPhotoWith(chosen)

  const tc = TEXT_COLOURS[chosen].rgb
  for (const b of words) if (b.kind === 'text') b.color = tc
  drawStack(doc, words, g.frontCX, y0)

  if (d.wrapPhoto && c.photo) {
    drawSpineText(doc, g, c.spineText, c.pageCount, PHOTO_WRAP.spineText, { rgb: PHOTO_WRAP.backPanel, opacity: PHOTO_WRAP.backPanelOpacity })
    drawStyleBack(c, pal, true)
  } else {
    drawSpineText(doc, g, c.spineText, c.pageCount, contrastRgb(tc, pal.bg) >= READ_WARN ? tc : pal.ink)
    drawStyleBack(c, pal)
  }
}

export const STYLE_DRAWERS: Record<Exclude<CoverStyle, 'current'>, (c: StyleContext) => Promise<void>> = {
  classic: drawClassic,
  photo: drawPhoto,
  framed: drawFramed,
  modern: drawModern,
}

