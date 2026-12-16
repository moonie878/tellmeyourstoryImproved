// ─── Live cover preview ──────────────────────────────────────────────────────
//
// The picker shows the real cover PDF (the same file that goes to Lulu, with
// the photo at a lower resolution), drawn by pdf.js. Loaded only when the
// picker opens. The legacy build also runs on older iPhones.

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs')

let pdfjsPromise: Promise<PdfJs> | null = null

function pdfjs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [lib, worker] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      ])
      lib.GlobalWorkerOptions.workerSrc = worker.default
      return lib
    })()
    pdfjsPromise.catch(() => { pdfjsPromise = null })
  }
  return pdfjsPromise
}

export interface PreviewRegion {
  /** mm from the sheet's top-left corner. */
  x: number
  y: number
  w: number
  h: number
}

/**
 * Draws `region` of the cover PDF's first page into `canvas`, `cssWidth`
 * pixels wide (sharp on high-density screens).
 */
export async function renderCoverPreview(
  pdf: Blob, canvas: HTMLCanvasElement, region: PreviewRegion, cssWidth: number,
): Promise<void> {
  const lib = await pdfjs()
  const doc = await lib.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) }).promise
  try {
    const page = await doc.getPage(1)
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    const pxPerMm = (cssWidth * dpr) / region.w
    const viewport = page.getViewport({ scale: (pxPerMm * 25.4) / 72 })

    // Draw the whole sheet, then copy the part we want to show.
    const full = document.createElement('canvas')
    full.width = Math.ceil(viewport.width)
    full.height = Math.ceil(viewport.height)
    await page.render({ canvas: full, canvasContext: full.getContext('2d')!, viewport }).promise

    canvas.width = Math.round(region.w * pxPerMm)
    canvas.height = Math.round(region.h * pxPerMm)
    canvas.style.width = `${cssWidth}px`
    canvas.style.height = `${Math.round((cssWidth * region.h) / region.w)}px`
    canvas.getContext('2d')!.drawImage(
      full,
      region.x * pxPerMm, region.y * pxPerMm, region.w * pxPerMm, region.h * pxPerMm,
      0, 0, canvas.width, canvas.height,
    )
  } finally {
    await doc.destroy()
  }
}
