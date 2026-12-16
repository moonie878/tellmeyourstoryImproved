// ─── Cover photos: crop, black and white, gradient ───────────────────────────
//
// The gradient behind a Photo-style title is drawn INTO the photo here, not
// as see-through strips in the PDF (those band visibly when printed).
//
// The generator only talks to the CoverImageTools interface, so the test
// script can hand it a stand-in that needs no canvas.

import type { RGB } from './coverColours'
import type { Crop } from './coverDesign'

export interface PhotoSource {
  width: number
  height: number
}

export interface PhotoGradient {
  /** The shade starts at the top edge (title at the top) or the bottom. */
  fromTop: boolean
  tone: RGB
  maxOpacity: number
  curve: number
  /** Where the shade is at full strength across (px from the left of the output). */
  x0: number
  /** Px before x0 over which it fades in (0: a hard start at x0). A photo
   *  wrapped round the spine uses this so there's no seam on the fold. */
  feather?: number
  /** How far it reaches up or down (px). */
  height: number
}

export interface PhotoRender {
  /** Source pixels to use. */
  crop: Crop
  /** Output size in pixels. */
  outW: number
  outH: number
  bw: boolean
  gradient?: PhotoGradient
}

export interface Luminance {
  /** Relative luminance (0–1) of the darkest 10% and brightest 10% of a region. */
  lo: number
  hi: number
}

export interface CoverImageTools {
  load(url: string): Promise<PhotoSource>
  /** JPEG data URL. */
  render(src: PhotoSource, r: PhotoRender): Promise<string>
  /** Brightness of a region (output pixels) of what render() would draw. */
  luminance(src: PhotoSource, r: PhotoRender, region: Crop): Promise<Luminance>
}

/** Browsers cap a canvas at about 16.7 million pixels (iOS Safari). */
export const MAX_CANVAS_PIXELS = 16_000_000
const JPEG_QUALITY = 0.9

interface CanvasSource extends PhotoSource { img: HTMLImageElement }

/** Turns a URL into something a canvas can read without being tainted. */
export type UrlLoader = (url: string) => Promise<string>

async function defaultLoader(url: string): Promise<string> {
  if (url.startsWith('data:') || url.startsWith('blob:')) return url
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Photo could not be loaded (${res.status})`)
  return URL.createObjectURL(await res.blob())
}

const lin = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }

/** The canvas implementation, for the browser. Decoded photos are kept for reuse. */
export function canvasImageTools(loader: UrlLoader = defaultLoader): CoverImageTools {
  const cache = new Map<string, Promise<CanvasSource>>()

  function load(url: string): Promise<PhotoSource> {
    let p = cache.get(url)
    if (!p) {
      p = (async () => {
        const src = await loader(url)
        const img = new Image()
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('Photo could not be read'))
          img.src = src
        })
        return { img, width: img.width, height: img.height }
      })()
      p.catch(() => cache.delete(url))
      cache.set(url, p)
      if (cache.size > 6) cache.delete(cache.keys().next().value as string)
    }
    return p
  }

  function draw(src: PhotoSource, r: PhotoRender) {
    const { img } = src as CanvasSource
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(r.outW))
    canvas.height = Math.max(1, Math.round(r.outH))
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, r.crop.x, r.crop.y, r.crop.w, r.crop.h, 0, 0, canvas.width, canvas.height)

    if (r.bw) {
      // By hand: canvas filters aren't in older Safari.
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const p = data.data
      for (let i = 0; i < p.length; i += 4) {
        const y = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]
        p[i] = p[i + 1] = p[i + 2] = y
      }
      ctx.putImageData(data, 0, 0)
    }

    const g = r.gradient
    if (g && g.height > 0) {
      const [tr, tg, tb] = g.tone
      const y0 = g.fromTop ? 0 : canvas.height
      const y1 = g.fromTop ? g.height : canvas.height - g.height
      const grad = ctx.createLinearGradient(0, y0, 0, y1)
      for (let i = 0; i <= 10; i++) {
        const t = i / 10
        grad.addColorStop(t, `rgba(${tr},${tg},${tb},${(g.maxOpacity * Math.pow(1 - t, g.curve)).toFixed(4)})`)
      }
      const top = g.fromTop ? 0 : canvas.height - g.height
      const feather = Math.max(0, Math.min(g.feather ?? 0, g.x0))
      if (!feather) {
        ctx.fillStyle = grad
        ctx.fillRect(g.x0, top, canvas.width - g.x0, g.height)
      } else {
        // Shade on its own layer, faded in from the left, then laid on the photo.
        const layer = document.createElement('canvas')
        layer.width = canvas.width
        layer.height = canvas.height
        const lc = layer.getContext('2d')!
        lc.fillStyle = grad
        lc.fillRect(g.x0 - feather, top, canvas.width - g.x0 + feather, g.height)
        lc.globalCompositeOperation = 'destination-in'
        const fade = lc.createLinearGradient(g.x0 - feather, 0, g.x0, 0)
        fade.addColorStop(0, 'rgba(0,0,0,0)')
        fade.addColorStop(1, 'rgba(0,0,0,1)')
        lc.fillStyle = fade
        lc.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(layer, 0, 0)
      }
    }
    return { canvas, ctx }
  }

  return {
    load,
    async render(src, r) {
      return draw(src, r).canvas.toDataURL('image/jpeg', JPEG_QUALITY)
    },
    async luminance(src, r, region) {
      const { ctx } = draw(src, r)
      const x = Math.max(0, Math.floor(region.x)), y = Math.max(0, Math.floor(region.y))
      const w = Math.max(1, Math.min(Math.ceil(region.w), Math.round(r.outW) - x))
      const h = Math.max(1, Math.min(Math.ceil(region.h), Math.round(r.outH) - y))
      const p = ctx.getImageData(x, y, w, h).data
      const L: number[] = []
      for (let i = 0; i < p.length; i += 4) L.push(0.2126 * lin(p[i]) + 0.7152 * lin(p[i + 1]) + 0.0722 * lin(p[i + 2]))
      L.sort((a, b) => a - b)
      return { lo: L[Math.floor(L.length * 0.1)] ?? 0, hi: L[Math.floor(L.length * 0.9)] ?? 1 }
    },
  }
}

/**
 * Output size for printing `crop` across `mm` at up to `dpi`: never more
 * pixels than the photo has (upscaling adds nothing) and never more than a
 * canvas can hold.
 */
export function outputSize(crop: Crop, wMm: number, hMm: number, dpi: number): { outW: number; outH: number } {
  let outW = Math.min(crop.w, (wMm / 25.4) * dpi)
  let outH = outW * (hMm / wMm)
  if (outW * outH > MAX_CANVAS_PIXELS) {
    const k = Math.sqrt(MAX_CANVAS_PIXELS / (outW * outH))
    outW *= k; outH *= k
  }
  return { outW: Math.max(1, Math.round(outW)), outH: Math.max(1, Math.round(outH)) }
}
