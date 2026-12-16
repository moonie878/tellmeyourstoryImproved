/**
 * scripts/test-cover-geometry.mjs   —   npm run test:cover
 *
 * Proves the printed cover will line up with Lulu's template, without calling
 * Lulu. For each case it:
 *
 *   1. Generates a real cover PDF with src/lib/generateCoverPDF.ts (loaded
 *      through Vite, as the app does), from the sheet and spine Lulu returns.
 *   2. Reads every line of text, every image and every stroked rule back OUT
 *      OF THE PDF — positions from the content stream, glyph widths from the
 *      embedded font's /W table, ascent/descent from its FontDescriptor, text
 *      from its ToUnicode map. Nothing is taken from the generator's own maths.
 *   3. Compares them with Lulu's template numbers, which are typed in below
 *      from scripts/fixtures/lulu-hardcover-6x9-66p-template.pdf and deliberately NOT imported from
 *      src/lib/coverSpec.ts — otherwise a wrong constant would agree with
 *      itself and pass, which is exactly how three misprints got through.
 *
 * Asserts, per case:
 *   - the sheet Lulu gave matches the template's arithmetic
 *   - front, back and spine content are centred on Lulu's board/spine centres
 *     (±0.3mm), and the front block (Original, Framed) on the board's vertical centre
 *   - every text line is centred on its panel (±0.3mm), except the back
 *     header label, which is centred on the dark band (ends 6mm before the
 *     spine fold); no rules on the spine folds
 *   - every text line, image and rule is inside Lulu's safety line
 *   - the front carries no brand line, and at most one ornament
 *   - spine text only above 80 pages, 3.175mm clear of each fold (Lulu)
 *
 * Cover styles (batch 2): every style (Original, Classic, Photo, Framed,
 * Modern) x hardback/softcover x with/without spine text, plus the Photo
 * style's wrap-round and title-at-top options, gold on Classic, and the spine
 * colour fallback. Per style: Modern's words are set left (checked against
 * the safety line + indent instead of the centre); a full-bleed photo is a
 * background and may run to the sheet edge; only Original has the back
 * header band and is centred down the board. The design rules in
 * src/lib/coverDesign.ts (gold only on solid styles, limits, crop, spine
 * text sizes, suggestions) are checked as their own case.
 *
 * Writes the PDFs to scripts/output/, plus cover-check.png: the 66-page
 * hardcover with Lulu's template guides drawn on top (Windows only — it uses
 * the built-in Windows PDF renderer via scripts/render-pdf-png.ps1).
 */

import { mkdir, readFile, writeFile } from 'fs/promises'
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'
import path from 'path'
import zlib from 'zlib'
import { createServer } from 'vite'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT  = path.join(ROOT, 'scripts', 'output')
const MM_PER_PT = 25.4 / 72
const TOL = 0.3     // mm — centring tolerance from docs/cover-fix-2026-12.md
const EPS = 0.01    // mm — "inside the line" tolerance for rounding

// ─── Lulu's numbers — typed in from the template, not imported ───────────────
//
// Hardcover case wrap, from scripts/fixtures/lulu-hardcover-6x9-66p-template.pdf
// (0600X0900.FC.PRE.CW.080CW444.GXX, 66 pages):
//   wrap area 0.625in, board ("book trim") 6.25 x 9.5in, safety 0.625in from
//   the wrap edge, i.e. from the board edge.
const LULU = {
  hardcover: { wrap: 15.875, boardW: 158.75, boardH: 241.3, safety: 15.875, verified: true },
  // Softcover: NOT from a Lulu template. The 0.125in bleed is confirmed by
  // Lulu's /cover-dimensions (Dec 2026); the 0.5in safety margin is the Book
  // Creation Guide's paperback figure.
  softcover: { wrap: 3.175, boardW: 152.4, boardH: 228.6, safety: 12.7, verified: false },
}

// Lulu: "If your book is 80 pages or fewer, do not include spine text", and
// 0.125in between spine text and each fold. Typed in, not imported.
const SPINE_MIN_PAGES = 81
const SPINE_CLEAR = 3.175
const PT_MM = 25.4 / 72
/** Whether a spine this wide can carry text at 6pt or more inside the clearance. */
const spineLettered = (c) => c.pages >= SPINE_MIN_PAGES && (c.spine - 2 * SPINE_CLEAR) / ((1.007 + 0.298) * PT_MM) >= 6

const TITLE = "Dorothy's Story"
const SUBTITLE = 'A life in her own words'

const CASES = [
  {
    name: 'hardcover-66p',
    note: "Lulu's template case (sheet and spine from scripts/fixtures/lulu-hardcover-6x9-66p-template.pdf)",
    binding: 'hardcover', pages: 66, sheetW: 355.6, sheetH: 273.05, spine: 6.35,
    title: TITLE, subtitle: SUBTITLE, image: true,
    // The four numbers docs/cover-fix-2026-12.md asks for, asserted literally.
    expect: { frontCX: 260.35, backCX: 95.25, spineCX: 177.8, cy: 136.525 },
    png: true,
  },
  {
    name: 'hardcover-66p-text-only',
    note: 'same sheet, no cover image (the fallback layout)',
    binding: 'hardcover', pages: 66, sheetW: 355.6, sheetH: 273.05, spine: 6.35,
    title: TITLE, subtitle: SUBTITLE, image: false,
    expect: { frontCX: 260.35, backCX: 95.25, spineCX: 177.8, cy: 136.525 },
  },
  {
    name: 'hardcover-66p-long-title',
    note: 'same sheet, very long title and subtitle (must wrap/shrink, not cross)',
    binding: 'hardcover', pages: 66, sheetW: 355.6, sheetH: 273.05, spine: 6.35,
    title: 'The Remarkable Life and Times of Margaret Elizabeth Thompson-Whitfield of Southampton',
    subtitle: 'Ninety-one years of family, friendship, wartime evacuations, dance halls, three grandchildren and one very stubborn tortoise',
    image: true,
    expect: { frontCX: 260.35, backCX: 95.25, spineCX: 177.8, cy: 136.525 },
  },
  {
    name: 'hardcover-160p',
    note: "thick book — sheet 365.12mm as Lulu's API returned it for 160 pages (from an October 2026 cover PDF)",
    binding: 'hardcover', pages: 160, sheetW: 365.12, sheetH: 273.05, spine: 15.87,
    title: TITLE, subtitle: SUBTITLE, image: true,
  },
  {
    name: 'hardcover-300p',
    note: 'thicker book — spine 23.81mm (0.9375in) is ASSUMED, not from Lulu; replace with Lulu\'s figure',
    binding: 'hardcover', pages: 300, sheetW: 2 * 15.875 + 2 * 158.75 + 23.81, sheetH: 273.05, spine: 23.81,
    title: TITLE, subtitle: SUBTITLE, image: true,
  },
  {
    name: 'hardcover-180p',
    note: "sheet and spine as Lulu's sandbox returned them for 180 pages (Dec 2026)",
    binding: 'hardcover', pages: 180, sheetW: 366.73, sheetH: 273.05, spine: 17.48,
    title: TITLE, subtitle: SUBTITLE, image: true,
  },
  {
    name: 'hardcover-180p-no-subtitle',
    note: 'same sheet, "No subtitle" chosen',
    binding: 'hardcover', pages: 180, sheetW: 366.73, sheetH: 273.05, spine: 17.48,
    title: TITLE, subtitle: null, image: false,
  },
  {
    name: 'softcover-180p',
    note: "sheet and spine as Lulu's sandbox returned them for 180 pages (Dec 2026)",
    binding: 'softcover', pages: 180, sheetW: 322.97, sheetH: 234.95, spine: 11.82,
    title: TITLE, subtitle: SUBTITLE, image: true,
  },
  {
    name: 'softcover-66p',
    note: 'softcover path (bleed/safety unverified against a Lulu template)',
    binding: 'softcover', pages: 66, sheetW: 2 * 152.4 + 2 * 3.175 + 3.78, sheetH: 228.6 + 2 * 3.175, spine: 3.78,
    title: TITLE, subtitle: SUBTITLE, image: true,
  },
  {
    name: 'softcover-300p',
    note: 'softcover with a lettered spine (spine from the generator\'s page-count fallback)',
    binding: 'softcover', pages: 300, sheetW: 2 * 152.4 + 2 * 3.175 + 17.16, sheetH: 228.6 + 2 * 3.175, spine: 17.16,
    title: TITLE, subtitle: SUBTITLE, image: false,
  },
]

// ─── Cover styles × binding × spine text ─────────────────────────────────────
// Sheets as Lulu returns them: 180 pages has a lettered spine on both
// bindings, 66 pages never does (80 pages or fewer).
const SHEETS = {
  'hardcover-180p': { binding: 'hardcover', pages: 180, sheetW: 366.73, sheetH: 273.05, spine: 17.48 },
  'hardcover-66p':  { binding: 'hardcover', pages: 66,  sheetW: 355.6,  sheetH: 273.05, spine: 6.35 },
  'softcover-180p': { binding: 'softcover', pages: 180, sheetW: 322.97, sheetH: 234.95, spine: 11.82 },
  'softcover-66p':  { binding: 'softcover', pages: 66,  sheetW: 2 * 152.4 + 2 * 3.175 + 3.78, sheetH: 228.6 + 2 * 3.175, spine: 3.78 },
}
const PHOTO = { path: 'test/sample-cover.jpg', zoom: 1.3, x: 0.5, y: 0.4, bw: false }
function design(style, extra = {}) {
  return {
    v: 1, style, colour: style === 'photo' ? 'forest' : 'navy', textColour: null,
    subtitle: SUBTITLE, spineText: null, name: null, years: null,
    photo: ['current', 'photo', 'framed'].includes(style) ? PHOTO : null,
    textPos: 'bottom', wrapPhoto: false, ...extra,
  }
}
for (const style of ['current', 'classic', 'photo', 'framed', 'modern']) {
  for (const [sheet, dims] of Object.entries(SHEETS)) {
    CASES.push({
      name: `style-${style}-${sheet}`,
      note: `${style} style, ${dims.pages > 80 ? 'spine lettered if it fits' : 'plain spine (80 pages or fewer)'}`,
      ...dims, title: TITLE, subtitle: SUBTITLE, style, design: design(style, style === 'modern' ? { years: '1931–2024' } : {}),
    })
  }
}
CASES.push(
  { name: 'style-photo-wrap-hardcover-180p', note: 'Photo style, photo round the spine and back (panel behind the back text)',
    ...SHEETS['hardcover-180p'], title: TITLE, subtitle: SUBTITLE, style: 'photo', design: design('photo', { wrapPhoto: true }) },
  { name: 'style-photo-top-bw-softcover-180p', note: 'Photo style, title at the top, black and white, no subtitle',
    ...SHEETS['softcover-180p'], title: TITLE, subtitle: null, style: 'photo', design: design('photo', { textPos: 'top', subtitle: null, photo: { ...PHOTO, bw: true } }) },
  { name: 'style-classic-gold-long-title-hardcover-180p', note: 'Classic, gold text, very long title and subtitle (must wrap/shrink inside the frame)',
    ...SHEETS['hardcover-180p'], title: 'The Remarkable Life and Times of Margaret Elizabeth Thompson-Whitfield of Southampton', subtitle: SUBTITLE, style: 'classic',
    design: design('classic', { textColour: 'gold', subtitle: 'Ninety-one years of family, friendship, wartime evacuations, dance halls, three grandchildren and one very stubborn tortoise' }) },
  { name: 'style-modern-long-name-softcover-180p', note: 'Modern, long name, own spine text',
    ...SHEETS['softcover-180p'], title: TITLE, subtitle: SUBTITLE, style: 'modern', design: design('modern', { name: 'Margaret Elizabeth Thompson-Whitfield', years: '1931–', spineText: 'Margaret: her story' }) },
  { name: 'style-photo-spine-fallback-hardcover-180p', note: 'Photo style, white title on a cream cover: the spine falls back to the cream colour\'s own ink',
    ...SHEETS['hardcover-180p'], title: TITLE, subtitle: SUBTITLE, style: 'photo', design: design('photo', { colour: 'cream', textColour: 'white' }),
    expectSpineRgb: [38, 34, 32] },
  { name: 'style-framed-no-photo-hardcover-180p', note: 'Framed with no photo chosen: words and ornament only',
    ...SHEETS['hardcover-180p'], title: TITLE, subtitle: SUBTITLE, style: 'framed', design: design('framed', { photo: null }) },
)

// ─── Browser stand-ins, just enough for the cover image path ─────────────────

function jpegSize(dataUrl) {
  const b = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
  let i = 2
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue }
    const m = b[i + 1]
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }
    }
    i += 2 + b.readUInt16BE(i + 2)
  }
  return null
}

class FakeImage {
  constructor() { this.width = 0; this.height = 0; this.onload = null; this.onerror = null; this._src = '' }
  get src() { return this._src }
  set src(v) {
    this._src = v
    setTimeout(() => {
      const d = jpegSize(v)
      if (!d) return this.onerror?.(new Error('not a JPEG'))
      this.width = d.w; this.height = d.h
      this.onload?.()
    })
  }
}
globalThis.Image = FakeImage
globalThis.document = {
  // compressImage() draws onto a canvas and re-encodes; here it passes the JPEG through.
  createElement: () => {
    let last = ''
    return { width: 0, height: 0, getContext: () => ({ drawImage: (img) => { last = img.src } }), toDataURL: () => last }
  },
}

// ─── Minimal PDF reader for jsPDF output ─────────────────────────────────────

function readPdf(buf) {
  const src = buf.toString('latin1')
  const objs = new Map()
  for (const m of src.matchAll(/(\d+) 0 obj\b([\s\S]*?)endobj/g)) objs.set(+m[1], m[2])

  const streamOf = (body) => {
    const m = body.match(/stream\r?\n([\s\S]*?)\r?\nendstream/)
    if (!m) return ''
    const raw = Buffer.from(m[1], 'latin1')
    return /\/FlateDecode/.test(body) ? zlib.inflateSync(raw).toString('latin1') : m[1]
  }
  const ref = (body, key) => { const m = body.match(new RegExp(`/${key}\\s+(\\d+) 0 R`)); return m ? +m[1] : null }

  const pageBody = [...objs.values()].find((b) => /\/Type\s*\/Page\b/.test(b))
  const mb = pageBody.match(/\/MediaBox\s*\[([^\]]+)\]/)[1].trim().split(/\s+/).map(Number)
  const pageH = mb[3]
  const resBody = objs.get(ref(pageBody, 'Resources')) ?? pageBody
  const content = streamOf(objs.get(ref(pageBody, 'Contents')))

  const fonts = {}
  const fontDict = resBody.match(/\/Font\s*<<([\s\S]*?)>>/)
  for (const m of (fontDict?.[1] ?? '').matchAll(/\/(\w+)\s+(\d+) 0 R/g)) {
    const f = objs.get(+m[2])
    const desc = f.match(/\/DescendantFonts\s*\[\s*(\d+) 0 R/)
    if (!desc) continue
    const cid = objs.get(+desc[1])
    const fd = objs.get(ref(cid, 'FontDescriptor'))
    const widths = new Map()
    const wTok = (cid.match(/\/W\s*\[([\s\S]*)\]/)?.[1] ?? '').match(/\[|\]|-?\d+(?:\.\d+)?/g) ?? []
    for (let i = 0; i < wTok.length;) {
      const c = +wTok[i++]
      if (wTok[i] === '[') {
        i++
        let k = 0
        while (wTok[i] !== ']') widths.set(c + k++, +wTok[i++])
        i++
      } else {
        const last = +wTok[i++]; const w = +wTok[i++]
        for (let g = c; g <= last; g++) widths.set(g, w)
      }
    }
    const uni = new Map()
    const cmap = streamOf(objs.get(ref(f, 'ToUnicode')) ?? '')
    for (const blk of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const p of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        uni.set(parseInt(p[1], 16), String.fromCodePoint(parseInt(p[2], 16)))
      }
    }
    for (const blk of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const p of blk[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        const a = parseInt(p[1], 16); const b = parseInt(p[2], 16); const u = parseInt(p[3], 16)
        for (let g = a; g <= b; g++) uni.set(g, String.fromCodePoint(u + g - a))
      }
    }
    fonts[m[1]] = {
      widths,
      dw: +(cid.match(/\/DW\s+(\d+)/)?.[1] ?? 1000),
      ascent: +fd.match(/\/Ascent\s+(-?[\d.]+)/)[1] / 1000,
      descent: -fd.match(/\/Descent\s+(-?[\d.]+)/)[1] / 1000,
      uni,
    }
  }

  // Tokenise and interpret the content stream.
  const toks = content.match(/%[^\n]*|\/[^\s/<>[\]()]+|<[0-9a-fA-F\s]*>|\((?:\\.|[^\\)])*\)|\[|\]|[-+]?(?:\d+\.?\d*|\.\d+)|[A-Za-z'"*]+/g) ?? []
  const mul = (m, n) => [
    m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
  ]
  const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
  const toMm = ([x, y]) => [x * MM_PER_PT, (pageH - y) * MM_PER_PT]
  const bbox = (pts) => {
    const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1])
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
  }

  const items = []   // { kind: 'text'|'image'|'stroke'|'fill', box (mm, y down), text?, size?, rgb? }
  let ctm = [1, 0, 0, 1, 0, 0]
  let lw = 1
  let fillRgb = [0, 0, 0]
  const stack = []
  let font = null; let size = 0; let tm = null; let lm = null; let lead = 0
  let pathPts = []; let segs = 0; let curved = false
  let ops = []

  for (const t of toks) {
    if (t[0] === '%') continue
    if (!/^[A-Za-z'"*]+$/.test(t)) { ops.push(t); continue }
    const n = (i) => +ops[i]
    switch (t) {
      case 'q': stack.push({ ctm, lw, fillRgb }); break
      case 'Q': ({ ctm, lw, fillRgb } = stack.pop()); break
      case 'rg': fillRgb = ops.map(Number); break
      case 'g': fillRgb = [n(0), n(0), n(0)]; break
      case 'cm': ctm = mul(ops.map(Number), ctm); break
      case 'w': lw = n(0); break
      case 'BT': tm = lm = [1, 0, 0, 1, 0, 0]; break
      case 'Tf': font = fonts[ops[0].slice(1)]; size = n(1); break
      case 'TL': lead = n(0); break
      case 'Td': lm = mul([1, 0, 0, 1, n(0), n(1)], lm); tm = lm; break
      case 'Tm': lm = tm = ops.map(Number); break
      case 'T*': lm = mul([1, 0, 0, 1, 0, -lead], lm); tm = lm; break
      case 'Tj': {
        if (!font) break
        const hex = ops[0].replace(/[<>\s]/g, '')
        let w = 0; let text = ''
        for (let i = 0; i < hex.length; i += 4) {
          const gid = parseInt(hex.slice(i, i + 4), 16)
          w += (font.widths.get(gid) ?? font.dw) / 1000
          text += font.uni.get(gid) ?? '?'
        }
        const m = mul(mul([size, 0, 0, size, 0, 0], tm), ctm)
        const box = bbox([[0, -font.descent], [w, -font.descent], [0, font.ascent], [w, font.ascent]]
          .map(([x, y]) => toMm(apply(m, x, y))))
        items.push({ kind: 'text', text, size, box, rgb: fillRgb })
        tm = mul([1, 0, 0, 1, w * size, 0], tm)
        break
      }
      case 'm': pathPts.push(apply(ctm, n(0), n(1))); break
      case 'l': pathPts.push(apply(ctm, n(0), n(1))); segs++; break
      case 'c': for (let i = 0; i < 6; i += 2) pathPts.push(apply(ctm, n(i), n(i + 1))); segs++; curved = true; break
      case 're': {
        const [x, y, w, h] = ops.map(Number)
        pathPts.push(...[[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([a, b]) => apply(ctm, a, b)))
        segs += 4
        break
      }
      case 'S': case 's': case 'B': case 'b': case 'B*': case 'b*': {
        if (pathPts.length) {
          const b = bbox(pathPts.map(toMm))
          const half = (lw * MM_PER_PT) / 2
          // A single straight segment has butt caps: it only grows across its length.
          const straight = segs === 1 && !curved
          const horiz = straight && b.y1 - b.y0 < 1e-6
          const vert = straight && b.x1 - b.x0 < 1e-6
          items.push({
            kind: 'stroke',
            box: {
              x0: b.x0 - (horiz ? 0 : half), x1: b.x1 + (horiz ? 0 : half),
              y0: b.y0 - (vert ? 0 : half), y1: b.y1 + (vert ? 0 : half),
            },
            vertical: vert,
          })
        }
        pathPts = []; segs = 0; curved = false
        break
      }
      case 'f': case 'F': case 'f*':
        if (pathPts.length) items.push({ kind: 'fill', box: bbox(pathPts.map(toMm)), rgb: fillRgb })
        pathPts = []; segs = 0; curved = false
        break
      case 'n':
        pathPts = []; segs = 0; curved = false
        break
      case 'Do':
        items.push({ kind: 'image', box: bbox([[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => toMm(apply(ctm, x, y)))) })
        break
    }
    ops = []
  }

  return { widthMm: mb[2] * MM_PER_PT, heightMm: mb[3] * MM_PER_PT, items }
}

// ─── Checks ──────────────────────────────────────────────────────────────────

const union = (boxes) => ({
  x0: Math.min(...boxes.map((b) => b.x0)), x1: Math.max(...boxes.map((b) => b.x1)),
  y0: Math.min(...boxes.map((b) => b.y0)), y1: Math.max(...boxes.map((b) => b.y1)),
})
const cx = (b) => (b.x0 + b.x1) / 2
const cy = (b) => (b.y0 + b.y1) / 2
const f2 = (v) => v.toFixed(2)
const f3 = (v) => v.toFixed(3)

/** Lulu's board, spine and safety lines for this sheet, from the template numbers above. */
function luluLines(c) {
  const L = LULU[c.binding]
  const spineLeft = (c.sheetW - c.spine) / 2
  const spineRight = spineLeft + c.spine
  return {
    L,
    spineLeft, spineRight, spineCX: c.sheetW / 2,
    back:  { x0: L.wrap, x1: L.wrap + L.boardW },
    front: { x0: c.sheetW - L.wrap - L.boardW, x1: c.sheetW - L.wrap },
    top: L.wrap, bot: c.sheetH - L.wrap, cy: c.sheetH / 2,
    safeTop: L.wrap + L.safety, safeBot: c.sheetH - L.wrap - L.safety,
  }
}

function checkCase(c, pdf) {
  const style = c.style ?? 'current'
  const fails = []
  const lines = []
  const say = (s) => lines.push(s)
  const near = (label, got, want) => {
    const d = got - want
    const ok = Math.abs(d) <= TOL
    say(`    ${ok ? 'ok  ' : 'FAIL'} ${label.padEnd(30)} ${f3(got).padStart(8)}  want ${f3(want).padStart(8)}  (${d >= 0 ? '+' : ''}${f3(d)})`)
    if (!ok) fails.push(`${label}: ${f3(got)} vs ${f3(want)}`)
  }

  const g = luluLines(c)

  // Sheet must agree with the template's arithmetic, or nothing else means anything.
  const wantW = 2 * g.L.wrap + 2 * g.L.boardW + c.spine
  const wantH = 2 * g.L.wrap + g.L.boardH
  if (Math.abs(pdf.widthMm - wantW) > 0.05 || Math.abs(pdf.heightMm - wantH) > 0.05) {
    fails.push(`sheet ${f2(pdf.widthMm)}x${f2(pdf.heightMm)} is not wrap+board+spine+board+wrap = ${f2(wantW)}x${f2(wantH)}`)
  }
  say(`    sheet ${f2(pdf.widthMm)} x ${f2(pdf.heightMm)} mm · spine ${f2(c.spine)} · back board ${f3(g.back.x0)}..${f3(g.back.x1)} · front board ${f3(g.front.x0)}..${f3(g.front.x1)}`)

  if (c.expect) {
    // Template's own centres, asserted against the lines derived above too.
    near('Lulu front board centre', cx(g.front), c.expect.frontCX)
    near('Lulu back board centre', cx(g.back), c.expect.backCX)
    near('Lulu spine centre', g.spineCX, c.expect.spineCX)
    near('Lulu board vertical centre', g.cy, c.expect.cy)
  }

  // Ignore the spine fold rules — they sit on the fold by design.
  const isFoldRule = (it) => it.kind === 'stroke' && it.vertical &&
    (Math.abs(cx(it.box) - g.spineLeft) < EPS || Math.abs(cx(it.box) - g.spineRight) < EPS)
  // A full-bleed photo (Photo style) is a background: it runs to the sheet edge.
  const isBackground = (it) => it.kind === 'image' &&
    it.box.y0 < EPS && it.box.y1 > c.sheetH - EPS && it.box.x1 > c.sheetW - EPS
  const backgrounds = pdf.items.filter(isBackground)
  if (style === 'photo' && c.design?.photo && backgrounds.length !== 1) fails.push(`photo style: ${backgrounds.length} full-bleed photos, want 1`)
  if (style === 'photo' && backgrounds.length) {
    // Plain spine: 3mm onto the spine (PHOTO_ONTO_SPINE_MM, typed in).
    const want = c.design.wrapPhoto ? 0 : (c.sheetW + c.spine) / 2 - 3
    near('photo starts at', backgrounds[0].box.x0, want)
  }
  const marks = pdf.items.filter((it) => it.kind !== 'fill' && !isFoldRule(it) && !isBackground(it))
  if (pdf.items.some(isFoldRule)) fails.push('a rule is drawn on a spine fold')

  // ── Back header band ──────────────────────────────────────────────────────
  // The dark band at the top of the back: must bleed off the top and outer
  // edge, stop HEADER_SPINE_GAP short of the spine fold, and carry its label
  // centred in the band's visible part.
  const HEADER_SPINE_GAP = 6
  const band = style === 'current' && pdf.items.find((it) => it.kind === 'fill' && it.rgb.every((v) => v < 0.3) &&
    it.box.x0 < EPS && it.box.y0 < EPS && it.box.x1 < g.spineLeft)
  let bandLabels = []
  if (style === 'current' && !band) fails.push('back header band not found')
  else if (band) {
    bandLabels = marks.filter((it) => it.kind === 'text' &&
      cx(it.box) > band.box.x0 && cx(it.box) < band.box.x1 && cy(it.box) < band.box.y1)
    near('header band end (spine side)', band.box.x1, g.spineLeft - HEADER_SPINE_GAP)
    if (!bandLabels.length) fails.push('header band has no label')
    else {
      const lb = union(bandLabels.map((it) => it.box))
      near('header label centre (across)', cx(lb), (Math.max(band.box.x0, g.back.x0) + band.box.x1) / 2)
      near('header label centre (down)', cy(lb), (g.top + band.box.y1) / 2)
    }
  }
  const panelOf = (it) => {
    const x = cx(it.box)
    if (x < g.spineLeft) return 'back'
    if (x > g.spineRight) return 'front'
    return 'spine'
  }
  const on = (p) => marks.filter((it) => panelOf(it) === p)
  const front = on('front'); const back = on('back'); const spine = on('spine')

  // ── Centring ──────────────────────────────────────────────────────────────
  // The front is one centred block: no footer, no brand line.
  const frontTexts = front.filter((it) => it.kind === 'text')
  const brand = frontTexts.filter((it) => /tellmeyourstory|tell me your story/i.test(it.text))
  if (brand.length) fails.push(`brand text on the front: "${brand[0].text}"`)
  // Original: one ornament = two rules + three circles. Classic: its frame
  // line and one rule. Framed: the card's edge (or the ornament without a
  // photo). Modern: one rule. Photo: nothing but words.
  const maxStrokes = { current: 5, classic: 2, framed: c.design?.photo === null ? 5 : 1, modern: 1, photo: 0 }[style]
  const frontStrokes = front.filter((it) => it.kind === 'stroke').length
  say(`    ${frontStrokes <= maxStrokes ? 'ok  ' : 'FAIL'} front strokes (${style})            ${frontStrokes} (max ${maxStrokes})`)
  if (frontStrokes > maxStrokes) fails.push(`front has ${frontStrokes} strokes — ${style} allows ${maxStrokes}`)
  const fb = union(front.map((it) => it.box))
  if (style !== 'modern') near('front content centre (across)', cx(fb), cx(g.front))
  if (style === 'current' || style === 'framed') near('front content centre (down)', cy(fb), g.cy)
  if (style === 'framed' && c.design?.photo && !front.some((it) => it.kind === 'image')) fails.push('framed: no photo on the front')
  near('back content centre (across)', cx(union(back.filter((it) => !bandLabels.includes(it)).map((it) => it.box))), cx(g.back))
  const spineTexts = spine.filter((it) => it.kind === 'text')
  if (!spineLettered(c)) {
    say(`    ${spineTexts.length ? 'FAIL' : 'ok  '} no spine text                     ${c.pages}pp, spine ${f2(c.spine)}mm`)
    if (spineTexts.length) fails.push(`spine text on a ${c.pages}-page book with a ${f2(c.spine)}mm spine`)
  } else {
    if (!spineTexts.length) fails.push('spine is wide enough to letter but has no text')
    else {
      const sb = union(spineTexts.map((it) => it.box))
      near('spine title centre (across)', cx(sb), g.spineCX)
      near('spine title centre (down)', cy(sb), g.cy)
      // A photo on the front reaches onto the spine; never under the words.
      if (style === 'photo' && !c.design.wrapPhoto && backgrounds.length && sb.x1 > backgrounds[0].box.x0 - EPS) {
        fails.push(`spine text (to ${f2(sb.x1)}mm) runs into the photo (from ${f2(backgrounds[0].box.x0)}mm)`)
      }
      const want = c.design?.spineText || c.title
      const got = spineTexts.map((it) => it.text).join('')
      if (!got.startsWith(want.slice(0, 12).replace(/…$/, ''))) fails.push(`spine reads "${got}", want "${want}"`)
      if (c.expectSpineRgb) {
        const rgb = spineTexts[0].rgb.map((v) => Math.round(v * 255))
        const ok = rgb.every((v, i) => Math.abs(v - c.expectSpineRgb[i]) <= 1)
        say(`    ${ok ? 'ok  ' : 'FAIL'} spine colour fallback            rgb(${rgb}) want rgb(${c.expectSpineRgb})`)
        if (!ok) fails.push(`spine text rgb(${rgb}), want the cover's own ink rgb(${c.expectSpineRgb})`)
      }
    }
  }

  // Every individual line of text is centred on its panel — except Modern's
  // front, which is set left, MODERN_INDENT (2mm) inside the safety line.
  let worstLine = { d: 0 }
  for (const it of marks.filter((m) => m.kind === 'text' && panelOf(m) !== 'spine' && !bandLabels.includes(m))) {
    const leftSet = style === 'modern' && panelOf(it) === 'front'
    const want = leftSet ? g.front.x0 + g.L.safety + 2 : cx(panelOf(it) === 'front' ? g.front : g.back)
    const d = (leftSet ? it.box.x0 : cx(it.box)) - want
    if (Math.abs(d) > Math.abs(worstLine.d)) worstLine = { d, it }
    if (Math.abs(d) > TOL) fails.push(`"${it.text}" ${leftSet ? 'left edge' : 'centred'} ${f3(d)}mm off`)
  }
  say(`    ${Math.abs(worstLine.d) <= TOL ? 'ok  ' : 'FAIL'} every text line ${style === 'modern' ? 'aligned' : 'centred'}         worst ${f3(worstLine.d)}mm ("${worstLine.it?.text ?? ''}")`)

  // ── Safety line ───────────────────────────────────────────────────────────
  let inside = 0
  const outside = []
  for (const it of marks) {
    const p = panelOf(it)
    const zone = p === 'spine'
      ? { x0: g.spineLeft + SPINE_CLEAR, x1: g.spineRight - SPINE_CLEAR, y0: g.safeTop, y1: g.safeBot }
      : { x0: g[p].x0 + g.L.safety, x1: g[p].x1 - g.L.safety, y0: g.safeTop, y1: g.safeBot }
    const over = Math.max(zone.x0 - it.box.x0, it.box.x1 - zone.x1, zone.y0 - it.box.y0, it.box.y1 - zone.y1)
    if (over > EPS) {
      const what = it.kind === 'text' ? `text "${it.text}"` : it.kind
      outside.push(`${what} on ${p} crosses the safety line by ${f2(over)}mm`)
    } else inside++
  }
  fails.push(...outside)
  const counts = ['text', 'image', 'stroke'].map((k) => `${marks.filter((m) => m.kind === k).length} ${k}`).join(', ')
  say(`    ${outside.length ? 'FAIL' : 'ok  '} inside Lulu safety line          ${inside}/${marks.length} marks (${counts})`)
  for (const o of outside) say(`         - ${o}`)

  return { fails, lines, frontBlock: fb }
}

// ─── Guide overlay for the PNG ───────────────────────────────────────────────

async function writeGuides(c, pdfBytes, outPdf) {
  const g = luluLines(c)
  const doc = await PDFDocument.load(pdfBytes)
  const page = doc.getPages()[0]
  const H = page.getHeight()
  const P = (v) => v / MM_PER_PT
  const font = await doc.embedFont(StandardFonts.Helvetica)

  const WRAP   = rgb(0.13, 0.71, 0.93)  // Lulu's template light blue
  const BOARD  = rgb(0.85, 0.1, 0.2)
  const SAFE   = rgb(0.0, 0.55, 0.25)
  const SPINE  = rgb(0.62, 0.13, 0.69)  // Lulu's template purple
  const CENTRE = rgb(0.9, 0.3, 0.75)

  // Wrap area, tinted — everything here folds under the board.
  const tint = (x, y, w, h) => page.drawRectangle({ x: P(x), y: H - P(y + h), width: P(w), height: P(h), color: WRAP, opacity: 0.35 })
  tint(0, 0, c.sheetW, g.L.wrap)
  tint(0, c.sheetH - g.L.wrap, c.sheetW, g.L.wrap)
  tint(0, g.L.wrap, g.L.wrap, c.sheetH - 2 * g.L.wrap)
  tint(c.sheetW - g.L.wrap, g.L.wrap, g.L.wrap, c.sheetH - 2 * g.L.wrap)

  const v = (x, y0, y1, color, dash, t = 0.9) => page.drawLine({ start: { x: P(x), y: H - P(y0) }, end: { x: P(x), y: H - P(y1) }, thickness: t, color, dashArray: dash })
  const h = (y, x0, x1, color, dash, t = 0.9) => page.drawLine({ start: { x: P(x0), y: H - P(y) }, end: { x: P(x1), y: H - P(y) }, thickness: t, color, dashArray: dash })

  // Board edges (= wrap edge on a case wrap)
  for (const b of [g.back, g.front]) {
    v(b.x0, g.top, g.bot, BOARD); v(b.x1, g.top, g.bot, BOARD)
    h(g.top, b.x0, b.x1, BOARD); h(g.bot, b.x0, b.x1, BOARD)
    // Safety line
    const s = g.L.safety
    v(b.x0 + s, g.safeTop, g.safeBot, SAFE, [3, 2]); v(b.x1 - s, g.safeTop, g.safeBot, SAFE, [3, 2])
    h(g.safeTop, b.x0 + s, b.x1 - s, SAFE, [3, 2]); h(g.safeBot, b.x0 + s, b.x1 - s, SAFE, [3, 2])
    // Board centre
    v(cx(b), g.top, g.bot, CENTRE, [1, 3], 0.5)
  }
  h(g.cy, g.front.x0, g.front.x1, CENTRE, [1, 3], 0.5)
  // Spine folds
  v(g.spineLeft, 0, c.sheetH, SPINE, [4, 2], 1.1)
  v(g.spineRight, 0, c.sheetH, SPINE, [4, 2], 1.1)

  const label = (s, x, y, color) => page.drawText(s, { x: P(x), y: H - P(y), size: 7, font, color })
  label('LIGHT BLUE = wrap area (folds under the board)', 4, 6, rgb(0.05, 0.25, 0.45))
  label('RED = board edge     GREEN dashed = Lulu safety line     PURPLE = spine folds     PINK dotted = board centres', 4, 11, rgb(0.05, 0.25, 0.45))
  label(`Lulu template ${c.sheetW} x ${c.sheetH}mm, spine ${c.spine}mm, wrap ${g.L.wrap}, safety ${g.L.safety}`, 4, c.sheetH - 6, rgb(0.05, 0.25, 0.45))

  await writeFile(outPdf, await doc.save())
}

// ─── Run ─────────────────────────────────────────────────────────────────────

await mkdir(OUT, { recursive: true })

const vite = await createServer({
  root: ROOT,
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
  ssr: { noExternal: [/^jspdf$/] },
  plugins: [{
    // jspdf's Node build is CommonJS, so under Node `import jsPDF from 'jspdf'`
    // yields the exports object rather than the class. Hand it the class.
    name: 'jspdf-node-default',
    enforce: 'pre',
    resolveId: (id) => (id === 'jspdf' ? '\0jspdf-node' : null),
    load: (id) => (id === '\0jspdf-node'
      ? `import { createRequire } from 'node:module'; const m = createRequire(${JSON.stringify(path.join(ROOT, 'package.json'))})('jspdf'); export default m.jsPDF;`
      : null),
  }],
})

let failed = 0
try {
  const { generateCoverPDF } = await vite.ssrLoadModule('/src/lib/generateCoverPDF.ts')
  const rules = await vite.ssrLoadModule('/src/lib/coverDesign.ts')
  const sampleJpeg = `data:image/jpeg;base64,${(await readFile(path.join(ROOT, 'src/assets/sample-cover.jpg'))).toString('base64')}`
  const sampleSize = jpegSize(sampleJpeg)
  // Stands in for the canvas: the layout doesn't depend on the pixels.
  const fakeTools = {
    load: async () => ({ width: sampleSize.w, height: sampleSize.h }),
    render: async () => sampleJpeg,
    luminance: async () => ({ lo: 0.02, hi: 0.3 }),
  }

  // ── Design rules (src/lib/coverDesign.ts) ─────────────────────────────────
  {
    const fails = []
    const check = (label, ok) => { if (!ok) fails.push(label) }
    const base = rules.defaultDesign({ title: TITLE, subtitle: SUBTITLE, photoPath: null })
    const n = (raw) => rules.normaliseDesign(raw, base)
    check('gold dropped on Photo', n({ style: 'photo', textColour: 'gold' }).textColour === null)
    check('gold dropped on Original', n({ style: 'current', textColour: 'gold' }).textColour === null)
    for (const st of ['classic', 'framed', 'modern']) check(`gold kept on ${st}`, n({ style: st, textColour: 'gold' }).textColour === 'gold')
    check('gold not offered on Photo', !rules.textColoursFor('photo').includes('gold'))
    check('unknown style falls back to Original', n({ style: 'fancy' }).style === 'current')
    check('unknown colour falls back to cream', n({ colour: 'pink' }).colour === 'cream')
    check('"No subtitle" kept', n({ subtitle: null }).subtitle === null)
    check('missing subtitle uses the default', n({}).subtitle === SUBTITLE)
    check('subtitle capped at 120', n({ subtitle: 'x'.repeat(300) }).subtitle.length === 120)
    check('zoom clamped to 1..4', n({ photo: { path: 'a', zoom: 9 } }).photo.zoom === 4 && n({ photo: { path: 'a', zoom: 0.2 } }).photo.zoom === 1)
    check('photo without a path dropped', n({ photo: { zoom: 2 } }).photo === null)
    check('not an object → defaults', JSON.stringify(n('nonsense')) === JSON.stringify(base))
    check('name from title', rules.nameFromTitle("Margaret's Life Story") === 'Margaret' && rules.nameFromTitle("Mum’s Story") === 'Mum')
    // Crop: a 4000x3000 photo in a 165x241mm frame, zoom 1, centred.
    const cr = rules.photoCrop(4000, 3000, 165, 241, 1, 0.5, 0.5)
    check('crop fills the frame height', Math.abs(cr.h - 3000) < 1e-6 && Math.abs(cr.w - 3000 * 165 / 241) < 1e-6)
    check('crop stays inside the photo', rules.photoCrop(4000, 3000, 165, 241, 2, 1, 1).x + rules.photoCrop(4000, 3000, 165, 241, 2, 1, 1).w <= 4000 + 1e-9)
    check('dpi: 2070px across 175.26mm is 300dpi', Math.round(rules.dpiAt(2070, 175.26)) === 300)
    check('quality bands', rules.photoQuality(300) === 'good' && rules.photoQuality(200) === 'soft' && rules.photoQuality(149) === 'too-small')
    check('no spine text at 80 pages', rules.spineTextSize(80, 30) === null)
    check('no spine text on the 122-page softcover proof (8.5mm spine)', rules.spineTextSize(122, 8.5) === null)
    check('6.4pt spine text on a 9.3mm spine', Math.abs(rules.spineTextSize(136, 9.3) - 6.41) < 0.01)
    check('spine text at 81 pages with room', rules.spineTextSize(81, 17.48) === 9)
    check('suggest: first that reads easily', rules.suggestTextColour({ cream: 3, brown: 8, white: 12 }) === 'brown')
    check('suggest: best when none does', rules.suggestTextColour({ cream: 3, brown: 2, white: 6.5, black: 1, navy: 1 }) === 'white')
    check('readability bands', rules.readability(7) === 'easy' && rules.readability(4.5) === 'ok' && rules.readability(4.4) === 'poor')
    console.log(`\n${fails.length ? 'FAIL' : 'PASS'}  design-rules  —  coverDesign.ts: gold, limits, crop, dpi, spine text, suggestions`)
    if (fails.length) { failed++; for (const f of fails) console.log(`    ✗ ${f}`) }
  }

  const log = console.log
  for (const c of CASES) {
    console.log = () => {}   // the generator's own geometry log is noise here
    let blob
    try {
      blob = await generateCoverPDF({
        title: c.title,
        subtitle: c.subtitle,
        pageCount: c.pages,
        coverImageUrl: c.image ? 'sample-cover.jpg' : undefined,
        loadImageAsBase64: c.image ? async () => sampleJpeg : undefined,
        luluWidth: c.sheetW,
        luluHeight: c.sheetH,
        luluSpine: c.spine,
        bindingType: c.binding,
        ...(c.design ? { design: c.design, photoUrl: c.design.photo ? 'sample-cover.jpg' : null, imageTools: fakeTools } : {}),
      })
    } finally {
      console.log = log
    }
    const bytes = Buffer.from(await blob.arrayBuffer())
    const file = path.join(OUT, `cover-${c.name}.pdf`)
    await writeFile(file, bytes)

    const pdf = readPdf(bytes)
    if (c.image && !pdf.items.some((it) => it.kind === 'image')) {
      console.log(`\n${c.name}: the cover image did not render — the text-only fallback was used`)
    }
    const r = checkCase(c, pdf)
    const verified = LULU[c.binding].verified ? '' : '  [binding constants unverified]'
    console.log(`\n${r.fails.length ? 'FAIL' : 'PASS'}  ${c.name}  —  ${c.note}${verified}`)
    for (const l of r.lines) console.log(l)
    if (r.fails.length) {
      failed++
      for (const f of r.fails) console.log(`    ✗ ${f}`)
    }

    if (c.png) {
      const guidesPdf = path.join(OUT, 'cover-check.pdf')
      await writeGuides(c, bytes, guidesPdf)
      if (process.platform === 'win32') {
        try {
          execFileSync('powershell', [
            '-NoProfile', '-ExecutionPolicy', 'Bypass',
            '-File', path.join(ROOT, 'scripts', 'render-pdf-png.ps1'),
            guidesPdf, path.join(OUT, 'cover-check.png'), '150',
          ], { stdio: 'pipe' })
          console.log(`    PNG with Lulu guides: ${path.relative(ROOT, path.join(OUT, 'cover-check.png'))}`)
        } catch (err) {
          console.log(`    (PNG render failed: ${err.stderr?.toString().trim() || err.message})`)
        }
      } else {
        console.log(`    Guides PDF: ${path.relative(ROOT, guidesPdf)} (PNG rendering is Windows-only)`)
      }
    }
  }
} finally {
  await vite.close()
}

console.log(`\n${failed ? `${failed} of ${CASES.length + 1} cases FAILED` : `All ${CASES.length + 1} cases passed (${CASES.length} covers + design rules)`}  ·  PDFs in ${path.relative(ROOT, OUT)}\n`)
process.exitCode = failed ? 1 : 0
