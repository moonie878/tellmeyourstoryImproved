import jsPDF from 'jspdf'
import { ref } from 'vue'
import type { StoryImage, StoryProject, StorySection, StoryProfile } from '../types/story'
import { EBGaramondRegular } from '../fonts/EBGaramond-Regular'
import { EBGaramondItalic } from '../fonts/EBGaramond-Italic'
import { EBGaramondBold } from '../fonts/EBGaramond-Bold'
import { EBGaramondBoldItalic } from '../fonts/EBGaramond-BoldItalic'
import { generateQRDataUrl } from '../utils/qrUtils'
import { supabase } from '../lib/supabase'

// ─── Bleed ────────────────────────────────────────────────────────────
// Blurb requires 3mm bleed on all sides for print
const BLEED = 0

// ─── Page dimensions — 6x9 inch + bleed ──────────────────────────────
const PW = 152.4   // 158.4mm
const PH = 228.6   // 234.6mm

// ─── Margins (offset inward from bleed edge) ──────────────────────────
// The inside (gutter) margin is set per book by gutterFor(): thick books
// curve into the spine, so Lulu recommends a wider one as pages go up.
// Builds run one at a time (see buildQueue) so this can't change mid-book.
let INNER_MARGIN = 22
const RECTO_OUTER  =  16
const RECTO_TOP    =  20
const RECTO_BOTTOM =  18

const VERSO_OUTER  =  16
const VERSO_TOP    =  20

/**
 * Lulu's recommended inside margin by page count (Book Creation Guide):
 * under 60 → 0.5in, 61–150 → 0.625in, 151–400 → 1in, 401–600 → 1.125in,
 * over 600 → 1.25in. Never below our own 22mm, which already clears the first two.
 */
export function gutterFor(pages: number): number {
  const lulu = pages <= 60 ? 12.7 : pages <= 150 ? 15.875 : pages <= 400 ? 25.4 : pages <= 600 ? 28.575 : 31.75
  return Math.max(22, lulu)
}
const VERSO_BOTTOM =  18

// ─── Typography ───────────────────────────────────────────────────────
const TITLE_SIZE       = 22
const SUBTITLE_SIZE    = 10
const CHAPTER_SIZE     = 18
const CHAPTER_NUM_SIZE = 9
const QUESTION_SIZE    = 10.5
const ANSWER_SIZE      = 10
const RUNNING_SIZE     = 7.5
const PAGE_NUM_SIZE    = 8
const QR_CAPTION_SIZE  = 8    // Lulu: nothing under 8pt
const LINE_HEIGHT      = 5.8
const QUESTION_GAP     = 7
const SECTION_GAP      = 10

// ─── Colours ──────────────────────────────────────────────────────────
// Pages are plain paper. They used to be filled with a ~3% cream tint, which
// Lulu warns prints unevenly and which ran to the edge of a PDF with no bleed.
const C_PRIMARY   = [38, 34, 32]    as const
const C_SECONDARY = [148, 116, 74]  as const
const C_MUTED     = [140, 132, 126] as const
const C_ACCENT    = [148, 116, 74]  as const
const C_DIVIDER   = [221, 214, 206] as const

// ─── Image compression quality for print ──────────────────────────────
// JPEG at 85% gives excellent print quality at ~5-10x smaller file size
const IMG_QUALITY = 0.85

// ─── Helpers ──────────────────────────────────────────────────────────
function isRecto(pageNum: number) { return pageNum % 2 !== 0 }

function contentX(pageNum: number) {
  return isRecto(pageNum) ? INNER_MARGIN : VERSO_OUTER
}

function contentWidth(pageNum: number) {
  return PW - (isRecto(pageNum) ? INNER_MARGIN + RECTO_OUTER : VERSO_OUTER + INNER_MARGIN)
}

function setTxt(doc: jsPDF, c: readonly number[]) {
  doc.setTextColor(c[0], c[1], c[2])
}

function setDraw(doc: jsPDF, c: readonly number[]) {
  doc.setDrawColor(c[0], c[1], c[2])
}

function line(doc: jsPDF, x1: number, y1: number, x2: number, y2: number) {
  doc.line(x1, y1, x2, y2)
}

function ornament(doc: jsPDF, cx: number, y: number) {
  setDraw(doc, C_ACCENT)
  doc.setLineWidth(0.25)
  line(doc, cx - 18, y, cx - 6,  y)
  line(doc, cx + 6,  y, cx + 18, y)
  doc.circle(cx,     y, 1.0, 'S')
  doc.circle(cx - 4, y, 0.4, 'S')
  doc.circle(cx + 4, y, 0.4, 'S')
}




// ─── Fetch voice recordings that have show_qr enabled ────────────
async function fetchVoiceRecordings(projectId: string): Promise<Map<string, string>> {
  // Returns Map<section_id, listen_url>
  const { data } = await supabase
    .from('voice_recordings')
    .select('id, section_id, show_qr')
    .eq('project_id', projectId)
    .eq('show_qr', true)

  const map = new Map<string, string>()
  if (data) {
    for (const rec of data) {
      map.set(rec.section_id, `https://tellmeyourstory.uk/listen/${rec.id}`)
    }
  }
  return map
}

// ─── Fetch the "About this person" profile, if one exists ──────────
async function fetchStoryProfile(projectId: string): Promise<StoryProfile | null> {
  const { data, error } = await supabase
    .from('story_profiles')
    .select('*')
    .eq('project_id', projectId)
    .maybeSingle()

  if (error) {
    console.error('Failed to load story profile for export:', error)
    return null
  }

  return data ?? null
}

function hasAnyProfileData(profile: StoryProfile | null): boolean {
  if (!profile) return false
  return !!(
    profile.full_name ||
    profile.date_of_birth ||
    profile.birth_place ||
    profile.occupation ||
    profile.father_name ||
    profile.mother_name ||
    profile.spouse_name ||
    profile.children_names ||
    profile.siblings_names
  )
}

function formatDob(dob: string | null): string {
  if (!dob) return ''
  try {
    const d = new Date(dob)
    if (isNaN(d.getTime())) return dob
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  } catch {
    return dob
  }
}

// ─── "About this person" page — fixed first page, before chapters ────
function renderProfilePage(
  doc: jsPDF,
  profile: StoryProfile,
  pageNum: { n: number },
  skipHeader: Set<number>
) {
  skipHeader.add(pageNum.n)

  const cx = PW / 2
  const contentXPos = contentX(pageNum.n)
  const contentW = contentWidth(pageNum.n)

  let y = RECTO_TOP + 18

  // Small label
  doc.setFont('EBGaramond', 'normal')
  doc.setFontSize(9)
  setTxt(doc, C_MUTED)
  doc.text('ABOUT THIS PERSON', cx, y, { align: 'center' })
  y += 10

  ornament(doc, cx, y)
  y += 14

  // Name — large, centred
  if (profile.full_name) {
    doc.setFont('EBGaramond', 'bold')
    doc.setFontSize(TITLE_SIZE - 2)
    setTxt(doc, C_PRIMARY)
    const nameLines = splitText(doc, profile.full_name, contentW)
    nameLines.forEach((line, i) => {
      doc.text(line, cx, y + i * (LINE_HEIGHT + 2), { align: 'center' })
    })
    y += nameLines.length * (LINE_HEIGHT + 2) + 6
  }

  // DOB + birthplace subtitle
  const dobLine = formatDob(profile.date_of_birth)
  const subtitleParts = [dobLine, profile.birth_place].filter(Boolean)
  if (subtitleParts.length) {
    doc.setFont('EBGaramond', 'italic')
    doc.setFontSize(SUBTITLE_SIZE + 1)
    setTxt(doc, C_SECONDARY)
    doc.text(subtitleParts.join(' · '), cx, y, { align: 'center' })
    y += 12
  }

  ornament(doc, cx, y)
  y += 16

  // Details as a simple two-column label/value list
  const rawDetails: Array<[string, string | null]> = [
    ['Occupation', profile.occupation],
    ["Father's name", profile.father_name],
    ["Mother's name", profile.mother_name],
    ["Spouse's name", profile.spouse_name],
    ["Children", profile.children_names],
    ["Siblings", profile.siblings_names],
  ]

  const details: Array<[string, string]> = []
  for (const [label, value] of rawDetails) {
    if (value) details.push([label, value])
  }

  const labelW = 38
  const rowGap = 9

  details.forEach(([label, value], i) => {
    const rowY = y + i * rowGap

    doc.setFont('EBGaramond', 'italic')
    doc.setFontSize(ANSWER_SIZE)
    setTxt(doc, C_MUTED)
    doc.text(label, contentXPos + (contentW / 2) - labelW, rowY, { align: 'left' })

    doc.setFont('EBGaramond', 'normal')
    doc.setFontSize(ANSWER_SIZE)
    setTxt(doc, C_PRIMARY)
    const valueLines = splitText(doc, value, contentW / 2 - 6)
    doc.text(valueLines[0] || '', contentXPos + (contentW / 2) + 2, rowY, { align: 'left' })
  })
}



function splitText(doc: jsPDF, text: string, width: number): string[] {
  return doc.splitTextToSize(text, width)
}

function textHeight(lines: string[]): number {
  return lines.length * LINE_HEIGHT
}

// ─── Compress image to JPEG for print ────────────────────────────────
// Converts any image data URL to JPEG at print quality
// Returns [compressedDataUrl, 'JPEG']
async function compressImage(
  imgData: string,
  targetWidth: number,
  targetHeight: number
): Promise<string> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas')
    const img = new Image()
    img.onload = () => {
      // Scale to target dimensions — ensures 300 DPI equivalent
      const scale = Math.min(
        (targetWidth * 11.811) / img.width,   // convert mm to ~300dpi px
        (targetHeight * 11.811) / img.height,
        1                                       // never upscale
      )
      canvas.width  = Math.round(img.width  * scale)
      canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', IMG_QUALITY))
    }
    img.onerror = () => resolve(imgData) // fallback to original
    img.src = imgData
  })
}

// ─── Running header ───────────────────────────────────────────────────
function drawRunningHeader(
  doc: jsPDF,
  pageNum: number,
  bookTitle: string,
  chapterName: string,
  skipHeader: Set<number>
) {
  if (skipHeader.has(pageNum)) return

  doc.setFont('EBGaramond', 'italic')
  doc.setFontSize(RUNNING_SIZE)
  setTxt(doc, C_MUTED)

  setDraw(doc, C_DIVIDER)
  doc.setLineWidth(0.2)

  if (isRecto(pageNum)) {
    const x = PW - RECTO_OUTER
    doc.text(chapterName, x, RECTO_TOP - 4, { align: 'right' })
    line(doc, INNER_MARGIN, RECTO_TOP - 2, PW - RECTO_OUTER, RECTO_TOP - 2)

    doc.setFont('EBGaramond', 'normal')
    doc.setFontSize(PAGE_NUM_SIZE)
    doc.text(String(pageNum), x, PH - RECTO_BOTTOM + 6, { align: 'right' })
  } else {
    const x = VERSO_OUTER
    doc.text(bookTitle, x, VERSO_TOP - 4, { align: 'left' })
    line(doc, VERSO_OUTER, VERSO_TOP - 2, PW - INNER_MARGIN, VERSO_TOP - 2)

    doc.setFont('EBGaramond', 'normal')
    doc.setFontSize(PAGE_NUM_SIZE)
    doc.text(String(pageNum), x, PH - VERSO_BOTTOM + 6, { align: 'left' })
  }
}

// ─── Ensure chapter starts on recto (odd) page ─────────────────────
function ensureRecto(doc: jsPDF, currentPage: { n: number }, skipHeader: Set<number>) {
  if (isRecto(currentPage.n)) return
  doc.addPage()
  currentPage.n++
  skipHeader.add(currentPage.n)
}

// ─── Front matter: half title ─────────────────────────────────────
async function renderHalfTitle(
  doc: jsPDF,
  title: string,
  pageNum: { n: number },
  skipHeader: Set<number>,
  coverImageUrl: string,
  loadImageAsBase64: (url: string) => Promise<string>
) {
  skipHeader.add(pageNum.n)

  const cx = PW / 2

  if (coverImageUrl) {
    try {
      const rawImgData = await loadImageAsBase64(coverImageUrl)
      const img = new Image()
      img.src = rawImgData
      await new Promise((resolve, reject) => {
        img.onload = resolve
        img.onerror = reject
      })
      const maxW = 100
      const maxH = 70
      const ratio = Math.min(maxW / img.width, maxH / img.height)
      const iw = img.width * ratio
      const ih = img.height * ratio
      const ix = (PW - iw) / 2
      const iy = PH * 0.28

      const imgData = await compressImage(rawImgData, iw, ih)

      doc.addImage(imgData, 'JPEG', ix, iy, iw, ih)

      ornament(doc, cx, iy + ih + 12)

      doc.setFont('EBGaramond', 'bold')
      doc.setFontSize(TITLE_SIZE - 2)
      setTxt(doc, C_PRIMARY)
      doc.text(title, cx, iy + ih + 26, { align: 'center', maxWidth: 120 })
    } catch {
      renderHalfTitleText(doc, title, cx)
    }
  } else {
    renderHalfTitleText(doc, title, cx)
  }

  doc.setFont('EBGaramond', 'normal')
  doc.setFontSize(8)
  setTxt(doc, C_MUTED)
  doc.text('Tell Me Your Story', cx, PH - BLEED - 16, { align: 'center' })
}

function renderHalfTitleText(doc: jsPDF, title: string, cx: number) {
  doc.setFont('EBGaramond', 'bold')
  doc.setFontSize(TITLE_SIZE - 4)
  setTxt(doc, C_PRIMARY)
  doc.text(title, cx, PH / 2 - 10, { align: 'center' })
}

// ─── Front matter: blank verso ────────────────────────────────────
function renderBlankVerso(doc: jsPDF, pageNum: { n: number }, skipHeader: Set<number>) {
  doc.addPage()
  pageNum.n++
  skipHeader.add(pageNum.n)
}

// ─── Front matter: full title page ───────────────────────────────
async function renderTitlePage(
  doc: jsPDF,
  title: string,
  subtitle: string,
  coverImageUrl: string,
  loadImageAsBase64: (url: string) => Promise<string>,
  pageNum: { n: number },
  skipHeader: Set<number>
) {
  doc.addPage()
  pageNum.n++
  skipHeader.add(pageNum.n)

  const cx = PW / 2

  if (coverImageUrl) {
    try {
      const rawImgData = await loadImageAsBase64(coverImageUrl)
      const img = new Image()
      img.src = rawImgData
      await new Promise((resolve, reject) => {
        img.onload = resolve
        img.onerror = reject
      })

      const maxW = 110
      const maxH = 80
      const ratio = Math.min(maxW / img.width, maxH / img.height)
      const iw = img.width * ratio
      const ih = img.height * ratio
      const ix = (PW - iw) / 2
      const iy = BLEED + 28

      const imgData = await compressImage(rawImgData, iw, ih)

      doc.addImage(imgData, 'JPEG', ix, iy, iw, ih)

      ornament(doc, cx, iy + ih + 12)

      doc.setFont('EBGaramond', 'bold')
      doc.setFontSize(TITLE_SIZE)
      setTxt(doc, C_PRIMARY)
      doc.text(title, cx, iy + ih + 26, { align: 'center', maxWidth: 120 })

      ornament(doc, cx, iy + ih + 36)

      if (subtitle) {
        doc.setFont('EBGaramond', 'italic')
        doc.setFontSize(SUBTITLE_SIZE)
        setTxt(doc, C_SECONDARY)
        doc.text(subtitle, cx, iy + ih + 48, { align: 'center', maxWidth: 110 })
      }

    } catch {
      renderTitlePageNoImage(doc, title, subtitle, cx)
    }
  } else {
    renderTitlePageNoImage(doc, title, subtitle, cx)
  }

  doc.setFont('EBGaramond', 'normal')
  doc.setFontSize(8)
  setTxt(doc, C_MUTED)
  doc.text('Tell Me Your Story · tellmeyourstory.uk', cx, PH - BLEED - 14, { align: 'center' })
}

function renderTitlePageNoImage(doc: jsPDF, title: string, subtitle: string, cx: number) {
  ornament(doc, cx, PH / 2 - 28)

  doc.setFont('EBGaramond', 'bold')
  doc.setFontSize(TITLE_SIZE)
  setTxt(doc, C_PRIMARY)
  doc.text(title, cx, PH / 2 - 14, { align: 'center', maxWidth: 120 })

  ornament(doc, cx, PH / 2 + 2)

  if (subtitle) {
    doc.setFont('EBGaramond', 'italic')
    doc.setFontSize(SUBTITLE_SIZE)
    setTxt(doc, C_SECONDARY)
    doc.text(subtitle, cx, PH / 2 + 16, { align: 'center', maxWidth: 110 })
  }
}

// ─── Front matter: copyright / dedication ─────────────────────────
function renderCopyrightPage(doc: jsPDF, title: string, pageNum: { n: number }, skipHeader: Set<number>) {
  doc.addPage()
  pageNum.n++
  skipHeader.add(pageNum.n)

  const cx = PW / 2
  const year = new Date().getFullYear()

  doc.setFont('EBGaramond', 'italic')
  doc.setFontSize(12)
  setTxt(doc, C_SECONDARY)
  doc.text('Every life holds a story worth telling.', cx, PH / 2 - 20, { align: 'center' })
  doc.text('This is yours.', cx, PH / 2 - 12, { align: 'center' })

  ornament(doc, cx, PH / 2)

  doc.setFont('EBGaramond', 'normal')
  doc.setFontSize(8)
  setTxt(doc, C_MUTED)
  doc.text(`${title}`, cx, PH / 2 + 14, { align: 'center' })
  doc.text(`Created with Tell Me Your Story · ${year}`, cx, PH / 2 + 20, { align: 'center' })
  doc.text('tellmeyourstory.uk', cx, PH / 2 + 26, { align: 'center' })
}

// ─── Front matter: table of contents ──────────────────────────────
function renderTableOfContents(
  doc: jsPDF,
  chapters: string[],
  chapterPages: Map<string, number>,
  _pageNum: { n: number },
  _skipHeader: Set<number>
) {
  const x = INNER_MARGIN
  const w = PW - INNER_MARGIN - RECTO_OUTER
  const cx = x + w / 2

  doc.setFont('EBGaramond', 'normal')
  doc.setFontSize(CHAPTER_NUM_SIZE)
  setTxt(doc, C_MUTED)
  doc.text('CONTENTS', cx, RECTO_TOP + 4, { align: 'center' })

  ornament(doc, cx, RECTO_TOP + 12)

  let y = RECTO_TOP + 24

  for (const chapter of chapters) {
    const pg = chapterPages.get(chapter)
    if (!pg) continue

    doc.setFont('EBGaramond', 'normal')
    doc.setFontSize(9.5)
    setTxt(doc, C_PRIMARY)
    doc.text(chapter, x, y)

    setTxt(doc, C_MUTED)
    doc.setFontSize(8)
    const chW = doc.getTextWidth(chapter)
    const pgStr = String(pg)
    const pgW = doc.getTextWidth(pgStr)
    const leaderStart = x + chW + 3
    const leaderEnd = x + w - pgW - 3
    let lx = leaderStart
    while (lx < leaderEnd) {
      doc.text('.', lx, y)
      lx += 2.2
    }

    doc.setFontSize(9)
    setTxt(doc, C_SECONDARY)
    doc.text(pgStr, x + w, y, { align: 'right' })

    y += 8
  }
}

// ─── Chapter heading page ─────────────────────────────────────────
function renderChapterPage(
  doc: jsPDF,
  chapter: string,
  chapterIndex: number,
  intro: string,
  pageNum: { n: number },
  skipHeader: Set<number>
) {
  skipHeader.add(pageNum.n)

  const cx = PW / 2
  const labels = [
    'Chapter One', 'Chapter Two', 'Chapter Three', 'Chapter Four', 'Chapter Five',
    'Chapter Six', 'Chapter Seven', 'Chapter Eight', 'Chapter Nine', 'Chapter Ten',
  ]
  const label = labels[chapterIndex] || `Chapter ${chapterIndex + 1}`

  doc.setFont('EBGaramond', 'normal')
  doc.setFontSize(CHAPTER_NUM_SIZE)
  setTxt(doc, C_MUTED)
  doc.text(label.toUpperCase(), cx, PH * 0.36, { align: 'center' })

  ornament(doc, cx, PH * 0.41)

  doc.setFont('EBGaramond', 'bold')
  doc.setFontSize(CHAPTER_SIZE)
  setTxt(doc, C_PRIMARY)
  doc.text(chapter, cx, PH * 0.50, { align: 'center', maxWidth: 110 })

  ornament(doc, cx, PH * 0.57)

  doc.setFont('EBGaramond', 'italic')
  doc.setFontSize(9)
  setTxt(doc, C_SECONDARY)
  const introLines = splitText(doc, intro, 110)
  introLines.forEach((ln, i) => {
    doc.text(ln, cx, PH * 0.63 + i * 5.5, { align: 'center' })
  })

  setDraw(doc, C_DIVIDER)
  doc.setLineWidth(0.2)
  line(doc, PW * 0.25, PH - BLEED - 20, PW * 0.75, PH - BLEED - 20)
}

// ─── Quote page ───────────────────────────────────────────────────
/**
 * The pull quote for an answer: whole sentences from the start, up to `max`
 * characters. Never cut mid-sentence; null if not even the first sentence
 * fits, or what fits is too short to stand on its own page.
 */
export function pullQuote(answer: string, max = 220): string | null {
  const text = answer.replace(/\s+/g, ' ').trim()
  const sentences = text.match(/[^.!?]+[.!?]+["'’”)\]]*\s*/g) || [text]
  let out = ''
  for (const sentence of sentences) {
    if ((out + sentence).trim().length > max) break
    out += sentence
  }
  out = out.trim()
  return out.length >= 40 ? out : null
}

/**
 * A page holding one pull quote. Uses the current page if nothing has been
 * drawn on it yet; otherwise starts one. Always leaves a fresh page ready for
 * the answer that follows, so there is never a blank page after it.
 */
function renderQuotePage(
  doc: jsPDF,
  quote: string,
  pageNum: { n: number },
  skipHeader: Set<number>,
  currentPageEmpty: boolean
) {
  if (!currentPageEmpty) {
    doc.addPage()
    pageNum.n++
  }
  skipHeader.add(pageNum.n)

  const cx = PW / 2
  const maxW = 110

  doc.setFont('EBGaramond', 'normal')
  doc.setFontSize(7.5)
  setTxt(doc, C_MUTED)
  doc.text('A MEMORY WORTH KEEPING', cx, PH * 0.34, { align: 'center' })

  ornament(doc, cx, PH * 0.40)

  doc.setFont('EBGaramond', 'italic')
  doc.setFontSize(11)
  setTxt(doc, C_SECONDARY)
  const qLines = splitText(doc, `"${quote}"`, maxW)
  const qStartY = PH * 0.50 - (qLines.length * 6.2) / 2
  qLines.forEach((ln, i) => {
    doc.text(ln, cx, qStartY + i * 6.2, { align: 'center' })
  })

  ornament(doc, cx, PH * 0.66)

  doc.setFont('EBGaramond', 'italic')
  doc.setFontSize(8)
  setTxt(doc, C_MUTED)
  doc.text('held onto with love', cx, PH * 0.72, { align: 'center' })

  doc.addPage()
  pageNum.n++
}

// ─── Closing page ─────────────────────────────────────────────────
/** Where the closing-page QR code sends a reader of the printed book. */
const CLOSING_QR_URL =
  'https://tellmeyourstory.uk/?utm_source=printed_book&utm_medium=qr&utm_campaign=closing_page'
const CLOSING_QR_SIZE = 16 // mm

/** Lulu's minimum interior page count. Short books are padded up to it. */
const LULU_MIN_PAGES = 32

/**
 * The closing page is always the book's final page, and always a verso (even
 * page): ensureRecto() leaves the last content page odd, so the closing page
 * follows on an even page and the book's page count is even.
 *
 * Short books are padded with blank pages BEFORE the closing page, so it lands
 * on page LULU_MIN_PAGES rather than mid-book followed by blanks.
 */
async function renderClosingPage(doc: jsPDF, pageNum: { n: number }, skipHeader: Set<number>) {
  ensureRecto(doc, pageNum, skipHeader)

  while (pageNum.n + 1 < LULU_MIN_PAGES) {
    doc.addPage()
    pageNum.n++
    skipHeader.add(pageNum.n)
  }
  // Keeps the closing page on an even page even if LULU_MIN_PAGES were odd.
  ensureRecto(doc, pageNum, skipHeader)

  doc.addPage()
  pageNum.n++
  skipHeader.add(pageNum.n)

  const cx = PW / 2

  ornament(doc, cx, PH * 0.40)

  doc.setFont('EBGaramond', 'italic')
  doc.setFontSize(14)
  setTxt(doc, C_SECONDARY)
  doc.text('A story worth keeping.', cx, PH * 0.48, { align: 'center' })

  ornament(doc, cx, PH * 0.55)

  doc.setFont('EBGaramond', 'normal')
  doc.setFontSize(8)
  setTxt(doc, C_MUTED)
  doc.text('Created with Tell Me Your Story', cx, PH * 0.63, { align: 'center' })
  doc.text('tellmeyourstory.uk', cx, PH * 0.68, { align: 'center' })

  // QR code inviting the reader to start a book for someone else. A failure
  // here must never stop the export: log it and finish the page without it.
  try {
    const qrDataUrl = await generateQRDataUrl(CLOSING_QR_URL)
    const qrTop = PH * 0.74 - CLOSING_QR_SIZE / 2
    doc.addImage(qrDataUrl, 'PNG', cx - CLOSING_QR_SIZE / 2, qrTop, CLOSING_QR_SIZE, CLOSING_QR_SIZE)

    const qrBottom = qrTop + CLOSING_QR_SIZE
    doc.setFont('EBGaramond', 'italic')
    doc.setFontSize(QR_CAPTION_SIZE)
    setTxt(doc, C_MUTED)
    doc.text('Someone else in your family with stories to tell?', cx, qrBottom + 4.5, { align: 'center' })
    doc.text('Scan to start their book.', cx, qrBottom + 8.3, { align: 'center' })
  } catch (err) {
    console.error('Closing page QR render error:', err)
  }
}

// ─── Section (question + answer + optional photo) renderer ────────
const QR_SIZE = 18          // mm — scans reliably; the listen URL is a 33-module code
const QR_GAP  = 5           // mm between the answer text and the code
const QR_CAPTION_LEAD = 3.4 // mm between the caption's two lines
/** Code plus its two-line caption, measured from the code's top. */
const QR_BLOCK_H = QR_SIZE + 3.6 + QR_CAPTION_LEAD + 1.5

/**
 * Wraps text to a width that can change line by line — narrower beside the
 * QR code, full width below it. Keeps the writer's own line breaks.
 */
function wrapLines(doc: jsPDF, text: string, widthFor: (lineIndex: number) => number): string[] {
  const out: string[] = []
  for (const para of text.split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean)
    if (!words.length) { out.push(''); continue }
    let line = ''
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (line && doc.getTextWidth(next) > widthFor(out.length)) {
        out.push(line)
        line = word
      } else {
        line = next
      }
    }
    out.push(line)
  }
  return out
}

async function renderSection(
  doc: jsPDF,
  section: StorySection,
  imageUrl: string | undefined,
  loadImageAsBase64: (url: string) => Promise<string>,
  pageNum: { n: number },
  y: { val: number },
  isFirstInChapter: boolean,
  qrUrl?: string
): Promise<void> {
  const maxY = PH - RECTO_BOTTOM - 10
  const top = () => (isRecto(pageNum.n) ? RECTO_TOP + 4 : VERSO_TOP + 4)
  const newPage = () => {
    doc.addPage()
    pageNum.n++
    y.val = top()
  }
  // Both sides have the same text width (inside and outside margins swap).
  const W = contentWidth(pageNum.n)

  // ── Photo: square corners, no frame, at most 70mm tall ────────────
  let imgData: string | null = null
  let imgW = 0
  let imgH = 0
  if (imageUrl) {
    try {
      const rawImgData = await loadImageAsBase64(imageUrl)
      const img = new Image()
      img.src = rawImgData
      await new Promise((resolve, reject) => {
        img.onload = resolve
        img.onerror = reject
      })

      // img.width/height are in px — convert to mm at 96dpi (1px = 0.2646mm)
      const PX_TO_MM = 0.2646
      const naturalW = img.width * PX_TO_MM
      const naturalH = img.height * PX_TO_MM
      const ratio = Math.min(W / naturalW, 70 / naturalH, 1)
      imgW = naturalW * ratio
      imgH = naturalH * ratio

      imgData = await compressImage(rawImgData, imgW, imgH)
    } catch {
      imgData = null
    }
  }

  let qrDataUrl: string | null = null
  if (qrUrl) {
    try {
      qrDataUrl = await generateQRDataUrl(qrUrl)
    } catch (err) {
      console.error('QR render error:', err)
    }
  }

  // ── Measure ───────────────────────────────────────────────────────
  doc.setFont('EBGaramond', 'bolditalic')
  doc.setFontSize(QUESTION_SIZE)
  const qLines = splitText(doc, section.question, W)
  const qH = textHeight(qLines)

  const answerText = (section.answer || '').trim()
  const dropCap = isFirstInChapter && answerText ? answerText.charAt(0) : ''
  const body = dropCap ? answerText.slice(1) : answerText

  let dcW = 0
  if (dropCap) {
    doc.setFont('EBGaramond', 'bold')
    doc.setFontSize(20)
    dcW = doc.getTextWidth(dropCap) + 1.5
  }

  // Lines that sit beside the QR code are narrower; the rest run full width.
  const besideQr = qrDataUrl ? Math.ceil(QR_BLOCK_H / LINE_HEIGHT) : 0
  doc.setFont('EBGaramond', 'normal')
  doc.setFontSize(ANSWER_SIZE)
  const aLines = body
    ? wrapLines(doc, body, (i) => W - dcW - (i < besideQr ? QR_SIZE + QR_GAP : 0))
    : []

  const answerH = Math.max(textHeight(aLines), qrDataUrl ? QR_BLOCK_H : 0)
  const imgBlockH = imgData ? imgH + 6 : 0
  const wholeH = qH + QUESTION_GAP + answerH + imgBlockH
  // The least that must start on this page: the question, the code beside the
  // answer and its first three lines.
  const startH = qH + QUESTION_GAP + Math.max(Math.min(aLines.length, 3) * LINE_HEIGHT, qrDataUrl ? QR_BLOCK_H : 0)

  // Keep the answer, its code and its photo together when they fit on one
  // page; otherwise start here as long as the opening fits.
  if (y.val > top() && y.val + wholeH > maxY && (wholeH <= maxY - top() || y.val + startH > maxY)) {
    newPage()
  }

  // ── Question ──────────────────────────────────────────────────────
  doc.setFont('EBGaramond', 'bolditalic')
  doc.setFontSize(QUESTION_SIZE)
  setTxt(doc, C_SECONDARY)
  qLines.forEach((ln, i) => {
    doc.text(ln, contentX(pageNum.n), y.val + i * LINE_HEIGHT)
  })
  y.val += qH + QUESTION_GAP

  // ── QR code, beside the start of the answer ───────────────────────
  let qrBottom = 0
  if (qrDataUrl) {
    const right = contentX(pageNum.n) + W
    const qrTop = y.val - 3.2 // level with the top of the first line's capitals
    doc.addImage(qrDataUrl, 'PNG', right - QR_SIZE, qrTop, QR_SIZE, QR_SIZE)

    doc.setFont('EBGaramond', 'italic')
    doc.setFontSize(QR_CAPTION_SIZE)
    setTxt(doc, C_MUTED)
    const capY = qrTop + QR_SIZE + 3.6
    doc.text('Scan to hear', right, capY, { align: 'right' })
    doc.text('this memory', right, capY + QR_CAPTION_LEAD, { align: 'right' })
    qrBottom = capY + QR_CAPTION_LEAD + 1.5
  }

  // ── Answer ────────────────────────────────────────────────────────
  if (dropCap) {
    doc.setFont('EBGaramond', 'bold')
    doc.setFontSize(20)
    setTxt(doc, C_ACCENT)
    doc.text(dropCap, contentX(pageNum.n), y.val + 2)
  }

  doc.setFont('EBGaramond', 'normal')
  doc.setFontSize(ANSWER_SIZE)
  setTxt(doc, C_PRIMARY)
  for (const ln of aLines) {
    if (y.val > maxY) {
      newPage()
      doc.setFont('EBGaramond', 'normal')
      doc.setFontSize(ANSWER_SIZE)
      setTxt(doc, C_PRIMARY)
    }
    // Margins are worked out per page: an answer that runs onto the facing
    // page takes that page's margins.
    doc.text(ln, contentX(pageNum.n) + dcW, y.val)
    y.val += LINE_HEIGHT
  }
  if (qrDataUrl) y.val = Math.max(y.val, qrBottom + LINE_HEIGHT - 1.5)

  // ── Photo — below the answer, centred ─────────────────────────────
  if (imgData) {
    y.val += 6 // gap between answer and image
    if (y.val + imgH > maxY) newPage()

    const imgX = contentX(pageNum.n) + (W - imgW) / 2
    doc.addImage(imgData, 'JPEG', imgX, y.val, imgW, imgH)
    y.val += imgH + 4
  }

  y.val += SECTION_GAP
}

// ─── Chapter intro map ────────────────────────────────────────────
const CHAPTER_INTROS: Record<string, string> = {
  Beginnings: 'Every story has a beginning. These are the earliest memories and moments that shaped everything that followed.',
  Childhood: 'The years of discovery, play, and the small moments that often stay with us the longest.',
  'Teenage Years': 'A chapter of growth, identity, and the experiences that begin to shape the person someone becomes.',
  'Early Adulthood': 'The season of first big decisions, independence, and finding direction.',
  'Relationships & Love': 'The people, connections, and moments of love that left a lasting mark.',
  'Family Life': 'A chapter shaped by home, family, care, and the memories made together.',
  'Work & Life Path': 'The path of work, purpose, resilience, and the choices that helped define a life.',
  'Memories & Milestones': 'The moments that changed everything, brought the most joy, or stayed unforgettable.',
  'Values & Lessons': 'The beliefs, lessons, and guiding values that remained important over time.',
  'Reflections & Legacy': 'A final chapter of gratitude, meaning, and what deserves to be remembered.',
}

const STORY_SUBTITLES: Record<string, string> = {
  mum:     'A life told through memories, moments, and love',
  dad:     'A life told through memories, lessons, and love',
  grandma: 'A collection of memories, traditions, and family stories',
  grandad: 'A collection of stories, life lessons, and legacy',
  life:    'A life remembered through stories, moments, and reflection',
  couple:  'A story of love, life, and the years built together',
}

/** The subtitle a story's book gets unless its owner changes it. */
export function defaultSubtitleFor(storyType: string | null | undefined): string {
  return STORY_SUBTITLES[storyType || ''] || 'A story told through memories, moments, and love'
}

export interface TrueBookOptions {
  /** Title page (and cover) subtitle. undefined = the story's default; '' or null = none. */
  subtitle?: string | null
  /** "A memory worth keeping" pull-quote pages. Off unless asked for. */
  quotePages?: boolean
}

// ─── Core PDF builder (shared by save and blob exports) ───────────
async function buildTrueBookDoc(
  project: StoryProject,
  sections: StorySection[],
  getAllImagesForExport: () => Promise<StoryImage[]>,
  loadImageAsBase64: (url: string) => Promise<string>,
  coverImageUrl: string,
  onProgress: (pct: number, label: string) => void,
  options: TrueBookOptions = {}
): Promise<jsPDF> {
  const doc = new jsPDF({ unit: 'mm', format: [PW, PH], orientation: 'portrait' })

  // PDF metadata — required by Blurb and good practice generally
  doc.setProperties({
    title: project.title || 'My Story',
    subject: 'Life Story Keepsake Book',
    author: 'Tell Me Your Story',
    creator: 'tellmeyourstory.uk',
    keywords: 'life story, keepsake, memoir, family history',
  })

  // Register embedded fonts
  doc.addFileToVFS('EBGaramond-Regular.ttf', EBGaramondRegular)
  doc.addFont('EBGaramond-Regular.ttf', 'EBGaramond', 'normal')

  doc.addFileToVFS('EBGaramond-Italic.ttf', EBGaramondItalic)
  doc.addFont('EBGaramond-Italic.ttf', 'EBGaramond', 'italic')

  doc.addFileToVFS('EBGaramond-Bold.ttf', EBGaramondBold)
  doc.addFont('EBGaramond-Bold.ttf', 'EBGaramond', 'bold')

  doc.addFileToVFS('EBGaramond-BoldItalic.ttf', EBGaramondBoldItalic)
  doc.addFont('EBGaramond-BoldItalic.ttf', 'EBGaramond', 'bolditalic')

  const answered = sections.filter((s) => s.answer?.trim())
  if (answered.length === 0) {
    throw new Error('Please answer at least one question before exporting.')
  }

  onProgress(5, 'Loading photos…')
const images = await getAllImagesForExport()
const imageMap = new Map(images.map((img) => [img.section_id, img.image_url]))

// Load voice recordings with QR enabled
const voiceMap = await fetchVoiceRecordings(project.id)

// Load the "About this person" profile, if filled in
const storyProfile = await fetchStoryProfile(project.id)

  const storyTitle    = project.title || 'My Story'
  const storySubtitle = options.subtitle === undefined
    ? defaultSubtitleFor(project.story_type)
    : (options.subtitle || '').trim()
  const quotePages = options.quotePages === true
  /** Nothing has been drawn on the current content page yet. */
  const pageIsEmpty = () => y.val === (isRecto(pageNum.n) ? RECTO_TOP + 4 : VERSO_TOP + 4)

  const answeredChapters = [...new Set(
    answered.filter((s) => s.chapter).map((s) => s.chapter as string)
  )]

  onProgress(10, 'Building front matter…')

  const skipHeader = new Set<number>()
  const pageNum = { n: 1 }

  // Page 1 — Half title (recto)
  await renderHalfTitle(doc, storyTitle, pageNum, skipHeader, coverImageUrl, loadImageAsBase64)

  // Page 2 — Blank verso (correct book convention)
  renderBlankVerso(doc, pageNum, skipHeader)

  // Page 3 — Full title page (recto)
  await renderTitlePage(doc, storyTitle, storySubtitle, coverImageUrl, loadImageAsBase64, pageNum, skipHeader)

  // Page 4 — Copyright/dedication (verso)
  renderCopyrightPage(doc, storyTitle, pageNum, skipHeader)

  // Page 5 — TOC placeholder (recto)
  doc.addPage()
  pageNum.n++
  skipHeader.add(pageNum.n)
  const tocPageNum = pageNum.n

  // Page 6 — blank verso after TOC
  doc.addPage()
  pageNum.n++
  skipHeader.add(pageNum.n)

  // Page 7 — "About this person" (recto), only if any profile data exists
  if (hasAnyProfileData(storyProfile)) {
    ensureRecto(doc, pageNum, skipHeader)
    doc.addPage()
    pageNum.n++
    renderProfilePage(doc, storyProfile!, pageNum, skipHeader)

    // Following blank verso so chapters still begin cleanly on recto
    doc.addPage()
    pageNum.n++
    skipHeader.add(pageNum.n)
  }

  // ── Chapter pages ──────────────────────────────────────────────────
  const chapterPages = new Map<string, number>()
  let currentChapter = ''
  let chapterIndex = -1
  let isFirstInChapter = false
  const usedQuotes = new Set<string>()

  const y = { val: RECTO_TOP + 4 }

  onProgress(20, 'Typesetting chapters…')

  for (let si = 0; si < answered.length; si++) {
    const section = answered[si]

    if (section.chapter && section.chapter !== currentChapter) {
      currentChapter = section.chapter
      chapterIndex++
      isFirstInChapter = true

      ensureRecto(doc, pageNum, skipHeader)
      doc.addPage()
      pageNum.n++

      chapterPages.set(currentChapter, pageNum.n)
      renderChapterPage(
        doc,
        currentChapter,
        chapterIndex,
        CHAPTER_INTROS[currentChapter] || 'A new chapter in this story.',
        pageNum,
        skipHeader
      )

      doc.addPage()
      pageNum.n++

      y.val = isRecto(pageNum.n) ? RECTO_TOP + 4 : VERSO_TOP + 4

    } else {
      isFirstInChapter = false
    }

    if (quotePages && si > 0 && si % 6 === 0 && answered[si - 1]?.answer) {
      const answer = answered[si - 1].answer!.trim()
      const quote = pullQuote(answer)
      if (quote && !usedQuotes.has(answer)) {
        usedQuotes.add(answer)
        renderQuotePage(doc, quote, pageNum, skipHeader, pageIsEmpty())
        y.val = isRecto(pageNum.n) ? RECTO_TOP + 4 : VERSO_TOP + 4
      }
    }

    if (
      quotePages &&
      section.is_highlighted &&
      section.answer &&
      !usedQuotes.has(section.answer.trim()) &&
      !voiceMap.has(section.id)   // ← don't pull into a quote page if it has a QR
    ) {
      const answer = section.answer.trim()
      const quote = pullQuote(answer)
      if (quote) {
        usedQuotes.add(answer)
        // renderQuotePage leaves a fresh page ready for this answer.
        renderQuotePage(doc, quote, pageNum, skipHeader, pageIsEmpty())
        y.val = isRecto(pageNum.n) ? RECTO_TOP + 4 : VERSO_TOP + 4
      }
    }

    await renderSection(
  doc,
  section,
  imageMap.get(section.id),
  loadImageAsBase64,
  pageNum,
  y,
  isFirstInChapter,
  voiceMap.get(section.id)
)

    onProgress(20 + Math.round((si / answered.length) * 65), `Typesetting page ${pageNum.n}…`)
  }

  // ── Closing page ───────────────────────────────────────────────────
  onProgress(87, 'Adding closing pages…')
  await renderClosingPage(doc, pageNum, skipHeader)

  // ── Running headers ────────────────────────────────────────────────
  onProgress(88, 'Adding running headers…')

  const pageChapterMap = new Map<number, string>()
  let lastChapter = storyTitle
  for (let pg = 1; pg <= pageNum.n; pg++) {
    for (const [ch, chPg] of chapterPages.entries()) {
      if (chPg <= pg) lastChapter = ch
    }
    pageChapterMap.set(pg, lastChapter)
  }

  const totalPages = doc.getNumberOfPages()
  for (let pg = 1; pg <= totalPages; pg++) {
    doc.setPage(pg)
    const chName = pageChapterMap.get(pg) || storyTitle
    drawRunningHeader(doc, pg, storyTitle, chName, skipHeader)
  }

  // ── TOC ────────────────────────────────────────────────────────────
  onProgress(93, 'Building table of contents…')
  doc.setPage(tocPageNum)
  const tocPageRef = { n: tocPageNum }
  renderTableOfContents(doc, answeredChapters, chapterPages, tocPageRef, skipHeader)


  return doc
}

// ─── Build with the right gutter ──────────────────────────────────
// Builds run one after another: INNER_MARGIN is shared by the whole module.
let buildQueue: Promise<unknown> = Promise.resolve()

/**
 * Builds the book, then checks the inside margin against the finished page
 * count. If the book is long enough to need a wider one (over 150 pages), it
 * is built again with it. Photos are loaded once and reused.
 */
function buildWithGutter(
  project: StoryProject,
  sections: StorySection[],
  getAllImagesForExport: () => Promise<StoryImage[]>,
  loadImageAsBase64: (url: string) => Promise<string>,
  coverImageUrl: string,
  onProgress: (pct: number, label: string) => void,
  options: TrueBookOptions
): Promise<jsPDF> {
  const run = async () => {
    const cache = new Map<string, Promise<string>>()
    const load = (url: string) => {
      if (!cache.has(url)) cache.set(url, loadImageAsBase64(url))
      return cache.get(url)!
    }
    let gutter = gutterFor(0)
    for (let pass = 0; ; pass++) {
      INNER_MARGIN = gutter
      const doc = await buildTrueBookDoc(project, sections, getAllImagesForExport, load, coverImageUrl, onProgress, options)
      const needed = gutterFor(doc.getNumberOfPages())
      // A wider gutter only adds pages, so one rebuild settles it.
      if (needed <= gutter || pass > 0) return doc
      gutter = needed
      onProgress(20, 'Widening the inside margin for a thicker book…')
    }
  }
  const result = buildQueue.then(run, run)
  buildQueue = result.catch(() => undefined)
  return result
}

// ─── Main export composable ───────────────────────────────────────
export function useStoryTrueBookExport() {
  const isExporting   = ref(false)
  const progress      = ref(0)
  const progressLabel = ref('')
  const error         = ref('')

  // ── Save to browser download ───────────────────────────────────
  async function exportTrueBook(
    project: StoryProject,
    sections: StorySection[],
    getAllImagesForExport: () => Promise<StoryImage[]>,
    loadImageAsBase64: (url: string) => Promise<string>,
    coverImageUrl: string,
    options: TrueBookOptions = {}
  ): Promise<void> {
    isExporting.value   = true
    progress.value      = 0
    progressLabel.value = 'Preparing your book…'
    error.value         = ''

    try {
      const doc = await buildWithGutter(
        project, sections, getAllImagesForExport, loadImageAsBase64, coverImageUrl,
        (pct, label) => {
          progress.value = pct
          progressLabel.value = label
        },
        options
      )

      progressLabel.value = 'Saving your book…'
      progress.value = 97

      const filename = `${(project.title || 'my-story').toLowerCase().replace(/[^a-z0-9]/g, '-')}-true-book.pdf`
      doc.save(filename)

      progress.value = 100
      progressLabel.value = 'Your book is downloading!'

      setTimeout(() => {
        if (progress.value === 100) {
          progress.value = 0
          progressLabel.value = ''
        }
      }, 4000)

    } catch (err) {
      console.error('True book export error:', err)
      error.value = err instanceof Error
        ? err.message
        : 'Something went wrong generating your book. Please try again.'
    } finally {
      isExporting.value = false
    }
  }

  // ── Export as Blob — for Blurb/Lulu print API integration ─────
  async function exportTrueBookAsBlob(
    project: StoryProject,
    sections: StorySection[],
    getAllImagesForExport: () => Promise<StoryImage[]>,
    loadImageAsBase64: (url: string) => Promise<string>,
    coverImageUrl: string,
    options: TrueBookOptions = {}
  ): Promise<{blob:Blob; pageCount: number}>{
    isExporting.value   = true
    progress.value      = 0
    progressLabel.value = 'Preparing your book for print…'
    error.value         = ''

    try {
      const doc = await buildWithGutter(
        project, sections, getAllImagesForExport, loadImageAsBase64, coverImageUrl,
        (pct, label) => {
          progress.value = pct
          progressLabel.value = label
        },
        options
      )

      progressLabel.value = 'Preparing for print…'
      progress.value = 98

     const blob = doc.output('blob')
const pageCount = doc.getNumberOfPages()

progress.value = 100
progressLabel.value = 'Ready for print!'

return { blob, pageCount }

    } catch (err) {
      console.error('True book blob export error:', err)
      error.value = err instanceof Error
        ? err.message
        : 'Something went wrong preparing your book for print. Please try again.'
      throw err
    } finally {
      isExporting.value = false
    }
  }

  return {
    isExporting,
    progress,
    progressLabel,
    error,
    exportTrueBook,
    exportTrueBookAsBlob,
  }
}