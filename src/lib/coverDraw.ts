// ─── Drawing helpers shared by every cover style ─────────────────────────────
//
// Vertical positions come from EB Garamond's real metrics (as embedded in the
// PDF), so blocks can be centred exactly and `npm run test:cover` can check
// every line against Lulu's safety line.

import jsPDF from 'jspdf'
import { EBGaramondRegular } from '../fonts/EBGaramond-Regular'
import { EBGaramondItalic } from '../fonts/EBGaramond-Italic'
import { EBGaramondBold } from '../fonts/EBGaramond-Bold'
import { EBGaramondBoldItalic } from '../fonts/EBGaramond-BoldItalic'
import type { RGB } from './coverColours'
import { FONT_ASCENT, FONT_DESCENT, PT, spineTextSize } from './coverDesign'
import type { CoverGeometry } from './coverSpec'

export { PT, FONT_ASCENT, FONT_DESCENT }

export const ascMm  = (sizePt: number) => FONT_ASCENT  * sizePt * PT
export const descMm = (sizePt: number) => FONT_DESCENT * sizePt * PT
/** Baseline-to-baseline distance for wrapped lines. */
export const leadMm = (sizePt: number) => 1.2 * sizePt * PT

export type FontStyle = 'normal' | 'italic' | 'bold' | 'bolditalic'
type Colour = RGB | readonly number[]

export function setFill(doc: jsPDF, c: Colour) { doc.setFillColor(c[0], c[1], c[2]) }
export function setTxt(doc: jsPDF, c: Colour)  { doc.setTextColor(c[0], c[1], c[2]) }
export function setDraw(doc: jsPDF, c: Colour) { doc.setDrawColor(c[0], c[1], c[2]) }

/** A cover-sized jsPDF with EB Garamond embedded in all four styles. */
export function newCoverDoc(g: CoverGeometry): jsPDF {
  const doc = new jsPDF({
    unit: 'mm',
    format: [g.totalW, g.totalH],
    orientation: g.totalW > g.totalH ? 'landscape' : 'portrait',
  })
  doc.addFileToVFS('EBGaramond-Regular.ttf', EBGaramondRegular)
  doc.addFont('EBGaramond-Regular.ttf', 'EBGaramond', 'normal')
  doc.addFileToVFS('EBGaramond-Italic.ttf', EBGaramondItalic)
  doc.addFont('EBGaramond-Italic.ttf', 'EBGaramond', 'italic')
  doc.addFileToVFS('EBGaramond-Bold.ttf', EBGaramondBold)
  doc.addFont('EBGaramond-Bold.ttf', 'EBGaramond', 'bold')
  doc.addFileToVFS('EBGaramond-BoldItalic.ttf', EBGaramondBoldItalic)
  doc.addFont('EBGaramond-BoldItalic.ttf', 'EBGaramond', 'bolditalic')
  return doc
}

/** The ornament is 36mm wide and 2mm tall, centred on (cx, y). */
export const ORNAMENT_H = 2
export function ornament(doc: jsPDF, cx: number, y: number, c: Colour) {
  setDraw(doc, c)
  doc.setLineWidth(0.3)
  doc.line(cx - 18, y, cx - 6,  y)
  doc.line(cx + 6,  y, cx + 18, y)
  doc.circle(cx,     y, 1.0, 'S')
  doc.circle(cx - 4, y, 0.4, 'S')
  doc.circle(cx + 4, y, 0.4, 'S')
}

// ─── Text fitting and stacking ────────────────────────────────────────────────

export interface TextBlock {
  kind: 'text'
  lines: string[]
  size: number
  style: FontStyle
  color: Colour
}
/** A photo: square corners, no frame. */
export interface ImageBlock { kind: 'image'; data: string; w: number; h: number }
export interface OrnamentBlock { kind: 'ornament'; color: Colour }
export interface RuleBlock { kind: 'rule'; w: number; color: Colour; lineWidth: number }
export interface GapBlock { kind: 'gap'; h: number }
export type Block = TextBlock | ImageBlock | OrnamentBlock | RuleBlock | GapBlock

/**
 * Wraps `text` to `maxW`, shrinking from `size` toward `minSize` until it fits
 * in `maxLines`. At the minimum size it may run to more lines, but no line is
 * ever wider than `maxW`, and no word is ever broken: a word too long for a
 * line at the minimum keeps shrinking (to 60% of it at most).
 */
export function fitText(
  doc: jsPDF, text: string, style: FontStyle, size: number, minSize: number,
  maxW: number, maxLines: number, color: Colour,
): TextBlock {
  doc.setFont('EBGaramond', style)
  const words = text.trim().split(/\s+/).join(' ')
  const floor = minSize * 0.6
  let s = size
  for (;;) {
    doc.setFontSize(s)
    const lines: string[] = doc.splitTextToSize(text, maxW)
    const whole = breaksBetweenWords(lines, words)
    const fits = whole && lines.length <= maxLines && lines.every((l) => doc.getTextWidth(l) <= maxW)
    if (fits || (s <= minSize && whole) || s <= floor) return { kind: 'text', lines, size: s, style, color }
    s = Math.max(s > minSize ? minSize : floor, s - 0.5)
  }
}

/** True when every line ends at a space in the text, or after a hyphen. */
function breaksBetweenWords(lines: string[], words: string): boolean {
  let pos = 0
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim()
    if (!l) continue
    const at = words.indexOf(l, pos)
    if (at < 0) return false
    pos = at + l.length
    const last = i === lines.length - 1
    if (!last && pos < words.length && words[pos] !== ' ' && !l.endsWith('-')) return false
  }
  return true
}

export const gap = (h: number): GapBlock => ({ kind: 'gap', h })

export function blockHeight(b: Block): number {
  switch (b.kind) {
    case 'text':     return ascMm(b.size) + (b.lines.length - 1) * leadMm(b.size) + descMm(b.size)
    case 'image':    return b.h
    case 'ornament': return ORNAMENT_H
    case 'rule':     return 0
    case 'gap':      return b.h
  }
}

export const stackHeight = (blocks: Block[]) => blocks.reduce((sum, b) => sum + blockHeight(b), 0)

/** Widest line of a text block, in mm. */
export function textWidth(doc: jsPDF, b: TextBlock): number {
  doc.setFont('EBGaramond', b.style)
  doc.setFontSize(b.size)
  return Math.max(0, ...b.lines.map((l) => doc.getTextWidth(l)))
}

/**
 * Draws the blocks top-down from `top`. Centred on `x` by default, or with
 * their left edge on `x` when align is 'left'. Returns the bottom.
 */
export function drawStack(doc: jsPDF, blocks: Block[], x: number, top: number, align: 'center' | 'left' = 'center'): number {
  let y = top
  for (const b of blocks) {
    if (b.kind === 'text') {
      doc.setFont('EBGaramond', b.style)
      doc.setFontSize(b.size)
      setTxt(doc, b.color)
      b.lines.forEach((ln, i) => {
        doc.text(ln, x, y + ascMm(b.size) + i * leadMm(b.size), align === 'center' ? { align: 'center' } : undefined)
      })
    } else if (b.kind === 'image') {
      doc.addImage(b.data, 'JPEG', align === 'center' ? x - b.w / 2 : x, y, b.w, b.h)
    } else if (b.kind === 'ornament') {
      ornament(doc, align === 'center' ? x : x + 18, y + ORNAMENT_H / 2, b.color)
    } else if (b.kind === 'rule') {
      setDraw(doc, b.color)
      doc.setLineWidth(b.lineWidth)
      const x0 = align === 'center' ? x - b.w / 2 : x
      doc.line(x0, y, x0 + b.w, y)
    }
    y += blockHeight(b)
  }
  return y
}

// ─── Spine ────────────────────────────────────────────────────────────────────

/**
 * The spine title, or nothing when Lulu's rules leave the spine plain (80
 * pages or fewer, or no room for 6pt inside 3.175mm of each fold). Too long
 * for the board, it's cut with an ellipsis.
 */
/** A see-through panel behind the spine text, for a photo running round the spine. */
export interface SpinePanel { rgb: Colour; opacity: number }

export function drawSpineText(doc: jsPDF, g: CoverGeometry, text: string, pageCount: number, color: Colour, panel?: SpinePanel): boolean {
  const size = spineTextSize(pageCount, g.spine)
  if (size === null || !text.trim()) return false
  doc.setFont('EBGaramond', 'bold')
  doc.setFontSize(size)
  setTxt(doc, color)

  const maxLen = g.contentBot - g.contentTop
  let t = text.trim()
  if (doc.getTextWidth(t) > maxLen) {
    while (t.length > 1 && doc.getTextWidth(`${t}…`) > maxLen) t = t.slice(0, -1).trimEnd()
    t = `${t}…`
  }

  // NEVER pass align:'center' together with angle:90. jsPDF applies the
  // centring offset along X instead of along the rotated baseline, so the
  // title slides sideways by half its own length. Positioned by hand:
  //   x — rotated 90°, the glyphs extend `ascent` to the left of the
  //       baseline and `descent` to the right, so the baseline sits
  //       (ascent - descent) / 2 right of the spine centre.
  //   y — rotated text runs upward from the anchor, so start half its
  //       length below the board centre.
  const len = doc.getTextWidth(t)
  if (panel) {
    const pad = 4
    doc.saveGraphicsState()
    doc.setGState(new (doc as any).GState({ opacity: panel.opacity }))
    setFill(doc, panel.rgb)
    doc.rect(g.spineLeft, g.boardCY - len / 2 - pad, g.spineRight - g.spineLeft, len + 2 * pad, 'F')
    doc.restoreGraphicsState()
    doc.setFont('EBGaramond', 'bold')
    doc.setFontSize(size)
    setTxt(doc, color)
  }
  doc.text(t, g.spineCX + (ascMm(size) - descMm(size)) / 2, g.boardCY + len / 2, { angle: 90 })
  return true
}
