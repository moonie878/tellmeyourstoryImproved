// ─── A story's printed-cover design ──────────────────────────────────────────
//
// Saved as story_projects.cover_design (jsonb), and copied onto the print
// order when the book is sent to Lulu, so a reprint matches. A story with no
// saved design prints the Original style (batch 1), exactly as before.
//
// No DOM and no jsPDF in here: the picker, the generator and the test script
// all share these rules.

import { COVER_COLOURS, TEXT_COLOURS, type CoverColour, type RGB, type TextColour } from './coverColours'
import { SPINE_TEXT_CLEARANCE, SPINE_TEXT_MIN_PAGES } from './coverSpec'

export type { CoverColour, TextColour } from './coverColours'

export type CoverStyle = 'current' | 'classic' | 'photo' | 'framed' | 'modern'

export interface CoverStyleInfo {
  id: CoverStyle
  /** What the customer sees. "current" is shown as Original. */
  label: string
  /** none: never a photo · optional: photo if chosen · required: needs one. */
  photo: 'none' | 'optional' | 'required'
  /** Printed gold is offered on solid-colour styles only (muddy on photos). */
  gold: boolean
}

export const COVER_STYLES: CoverStyleInfo[] = [
  { id: 'current', label: 'Original', photo: 'optional', gold: false },
  { id: 'classic', label: 'Classic',  photo: 'none',     gold: true },
  { id: 'photo',   label: 'Photo',    photo: 'required', gold: false },
  { id: 'framed',  label: 'Framed',   photo: 'required', gold: true },
  { id: 'modern',  label: 'Modern',   photo: 'none',     gold: true },
]
export const styleInfo = (s: CoverStyle) => COVER_STYLES.find((x) => x.id === s) ?? COVER_STYLES[0]

export const COLOUR_ORDER: CoverColour[] = ['cream', 'navy', 'forest', 'burgundy', 'brown']
const TEXT_ORDER: TextColour[] = ['white', 'cream', 'black', 'brown', 'navy', 'gold']

export interface CoverPhotoChoice {
  /** Path in the private story-images bucket (signed links expire, paths don't). */
  path: string
  /** 1 = the photo just fills the frame; up to MAX_ZOOM. Photo style only. */
  zoom: number
  /** Centre of what's shown, as a share of the photo's width/height (0–1). */
  x: number
  y: number
  bw: boolean
}

export interface CoverDesign {
  v: 1
  style: CoverStyle
  colour: CoverColour
  /** null = Suggested: the cover's own colours, or for Photo the best one for the photo. */
  textColour: TextColour | null
  /** null = "No subtitle". */
  subtitle: string | null
  /** null = the title. Only printed on books over 80 pages with room on the spine. */
  spineText: string | null
  /** Modern only. */
  name: string | null
  years: string | null
  photo: CoverPhotoChoice | null
  /** Photo style only. */
  textPos: 'top' | 'bottom'
  /** Photo style: continue the photo round the spine and back. */
  wrapPhoto: boolean
}

// ─── Limits ──────────────────────────────────────────────────────────────────

/**
 * Photo style, plain spine: the photo runs this far onto the spine, so a fold
 * a little off still shows no cover colour on the front edge. Under Lulu's
 * 3.175mm spine-text clearance, so it never reaches the spine text.
 */
export const PHOTO_ONTO_SPINE_MM = 3
export const MAX_ZOOM = 4
/** Effective resolution of a photo at its printed size. */
export const DPI_WARN = 300
/** Below this a Photo-style cover can't be ordered. */
export const DPI_BLOCK = 150
/** Contrast: at or above "easy" reads well anywhere; below "warn" we say so. */
export const READ_EASY = 7
export const READ_WARN = 4.5

export const LIMITS = { subtitle: 120, spineText: 80, name: 40, years: 20, title: 120 }

// ─── Type metrics (EB Garamond, as embedded) ─────────────────────────────────

export const PT = 25.4 / 72
export const FONT_ASCENT = 1.007
export const FONT_DESCENT = 0.298
const SPINE_MAX_PT = 9
const SPINE_MIN_PT = 6

/**
 * The point size the spine text prints at, or null for a plain spine.
 * Lulu: no spine text at 80 pages or fewer, and 3.175mm clear of each fold;
 * under 6pt it stays plain rather than print tiny type.
 */
export function spineTextSize(pageCount: number, spineMm: number): number | null {
  const fit = (spineMm - 2 * SPINE_TEXT_CLEARANCE) / ((FONT_ASCENT + FONT_DESCENT) * PT)
  if (pageCount < SPINE_TEXT_MIN_PAGES || fit < SPINE_MIN_PT) return null
  return Math.min(SPINE_MAX_PT, fit)
}

// ─── Contrast (WCAG relative luminance) ──────────────────────────────────────

const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
export const relLum = (c: RGB | readonly number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2])
export const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
export const contrastRgb = (a: RGB | readonly number[], b: RGB | readonly number[]) => contrast(relLum(a), relLum(b))
/** Light text gets a dark gradient behind it on a photo, dark text a light one. */
export const isLightText = (c: TextColour) => relLum(TEXT_COLOURS[c].rgb) > 0.18

export type Readability = 'easy' | 'ok' | 'poor'
export const readability = (ratio: number): Readability =>
  ratio >= READ_EASY ? 'easy' : ratio >= READ_WARN ? 'ok' : 'poor'

/** Text colours the customer can pick for a style. */
export function textColoursFor(style: CoverStyle): TextColour[] {
  return TEXT_ORDER.filter((c) => c !== 'gold' || styleInfo(style).gold)
}

/** Photo style suggests the first of these that reads easily, else the best. */
export const SUGGEST_ORDER: TextColour[] = ['cream', 'brown', 'white', 'black', 'navy']

export function suggestTextColour(ratios: Partial<Record<TextColour, number>>): TextColour {
  const ok = SUGGEST_ORDER.find((c) => (ratios[c] ?? 0) >= READ_EASY)
  return ok ?? SUGGEST_ORDER.reduce((a, b) => ((ratios[b] ?? 0) > (ratios[a] ?? 0) ? b : a))
}

/** What the generator reports about the title colour, for the picker. */
export interface TextColourInfo {
  /** The colour "Suggested" uses. null = the cover colour's own text colours. */
  suggested: TextColour | null
  /** What's printed (null = suggested). */
  chosen: TextColour | null
  /** Contrast of every pickable colour against what sits behind the title. */
  ratios: Partial<Record<TextColour, number>>
  /** Contrast of what's printed. */
  ratio: number
  warn: boolean
  /** Photo style: where the words sit (sheet mm), for the photo positioner. */
  area?: Crop
}

// ─── Photos ──────────────────────────────────────────────────────────────────

export interface Crop { x: number; y: number; w: number; h: number }

/**
 * The part of a photo shown in a frame of frameW x frameH (mm), filling it
 * (cover fit), zoomed in by `zoom` around (cx, cy).
 */
export function photoCrop(imgW: number, imgH: number, frameW: number, frameH: number, zoom: number, cx: number, cy: number): Crop {
  const ar = frameW / frameH
  let w = imgW
  let h = imgW / ar
  if (h > imgH) { h = imgH; w = imgH * ar }
  const z = clamp(zoom, 1, MAX_ZOOM)
  w /= z; h /= z
  const x = clamp(cx * imgW - w / 2, 0, imgW - w)
  const y = clamp(cy * imgH - h / 2, 0, imgH - h)
  return { x, y, w, h }
}

/** Effective dots per inch of `pixels` printed `mm` wide. */
export const dpiAt = (pixels: number, mm: number) => pixels / (mm / 25.4)

export type PhotoQuality = 'good' | 'soft' | 'too-small'
export const photoQuality = (dpi: number): PhotoQuality =>
  dpi >= DPI_WARN ? 'good' : dpi >= DPI_BLOCK ? 'soft' : 'too-small'

// ─── Defaults and checks ─────────────────────────────────────────────────────

/** "Margaret's Life Story" → "Margaret"; "Mum's Story" → "Mum". */
export function nameFromTitle(title: string): string {
  const t = (title || '').trim()
  const m = t.match(/^(.+?)['’]s\b/)
  return (m ? m[1] : t.split(/\s+/)[0] || '').slice(0, LIMITS.name)
}

export function defaultDesign(opts: { title: string; subtitle: string | null; photoPath?: string | null }): CoverDesign {
  return {
    v: 1,
    style: 'current',
    colour: 'cream',
    textColour: null,
    subtitle: opts.subtitle,
    spineText: null,
    name: null,
    years: null,
    photo: opts.photoPath ? { path: opts.photoPath, zoom: 1, x: 0.5, y: 0.5, bw: false } : null,
    textPos: 'bottom',
    wrapPhoto: false,
  }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
function str(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const s = v.replace(/\s+/g, ' ').trim().slice(0, max)
  return s || null
}

/**
 * A design read from the database (or anywhere else), made safe to use:
 * unknown values fall back, text is trimmed and capped, gold is dropped where
 * it isn't offered. Missing fields come from `fallback`.
 */
export function normaliseDesign(raw: unknown, fallback: CoverDesign): CoverDesign {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...fallback }
  const r = raw as Record<string, any>
  const style: CoverStyle = COVER_STYLES.some((s) => s.id === r.style) ? r.style : fallback.style
  const colour: CoverColour = r.colour in COVER_COLOURS ? r.colour : fallback.colour
  const textColour: TextColour | null =
    r.textColour in TEXT_COLOURS && textColoursFor(style).includes(r.textColour) ? r.textColour : null

  let photo: CoverPhotoChoice | null = fallback.photo
  if (r.photo === null) photo = null
  else if (r.photo && typeof r.photo === 'object' && typeof r.photo.path === 'string' && r.photo.path) {
    photo = {
      path: r.photo.path.slice(0, 300),
      zoom: clamp(num(r.photo.zoom, 1), 1, MAX_ZOOM),
      x: clamp(num(r.photo.x, 0.5), 0, 1),
      y: clamp(num(r.photo.y, 0.5), 0, 1),
      bw: r.photo.bw === true,
    }
  }

  return {
    v: 1,
    style,
    colour,
    textColour,
    subtitle: 'subtitle' in r ? str(r.subtitle, LIMITS.subtitle) : fallback.subtitle,
    spineText: str(r.spineText, LIMITS.spineText),
    name: str(r.name, LIMITS.name),
    years: str(r.years, LIMITS.years),
    photo,
    textPos: r.textPos === 'top' ? 'top' : 'bottom',
    wrapPhoto: r.wrapPhoto === true,
  }
}

/** A short line for logs and the admin: "photo · navy · white". */
export const describeDesign = (d: CoverDesign) =>
  [styleInfo(d.style).label, COVER_COLOURS[d.colour].label, d.textColour ? TEXT_COLOURS[d.textColour].label : 'suggested text'].join(' · ')
