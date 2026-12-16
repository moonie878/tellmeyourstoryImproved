<template>
  <section aria-labelledby="cover-heading" class="space-y-4">
    <h3 id="cover-heading" class="font-display text-base font-bold text-stone-900">Your cover</h3>

    <!-- Styles -->
    <div class="flex flex-wrap gap-2" role="radiogroup" aria-label="Cover style">
      <button
        v-for="s in COVER_STYLES"
        :key="s.id"
        type="button"
        role="radio"
        :aria-checked="design.style === s.id"
        class="min-h-[44px] shrink-0 rounded-full border px-4 text-sm font-semibold transition"
        :class="design.style === s.id ? 'border-[#7C5C3B] bg-[#7C5C3B] text-white' : 'border-stone-300 bg-white text-stone-700'"
        @click="setStyle(s.id)"
      >{{ s.label }}</button>
    </div>

    <!-- Live preview: the real cover PDF -->
    <div class="rounded-xl bg-stone-100 p-3">
      <div ref="previewBox" class="relative flex min-h-[200px] items-center justify-center">
        <canvas ref="canvasEl" class="block shadow-md" :aria-label="`Preview of your ${styleInfo(design.style).label} cover`" role="img" />
        <div v-if="busy" class="absolute right-1 top-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-medium text-stone-600 shadow">Updating…</div>
        <p v-if="previewError" class="absolute inset-x-2 bottom-2 rounded bg-white/90 p-2 text-center text-xs text-red-700">{{ previewError }}</p>
      </div>
      <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
        <label class="flex min-h-[44px] items-center gap-2 text-sm text-stone-700">
          <input v-model="showWhole" type="checkbox" class="h-5 w-5 accent-[#7C5C3B]" />
          See the whole cover
        </label>
        <button
          v-if="design.style === 'photo' && design.photo && natural"
          type="button"
          class="min-h-[44px] rounded-full border border-[#7C5C3B] bg-white px-4 text-sm font-semibold text-[#7C5C3B]"
          @click="positioning = true"
        >Position photo</button>
      </div>
    </div>

    <!-- Words -->
    <div class="space-y-4">
      <div>
        <label for="cover-title" class="text-xs font-semibold uppercase tracking-wide text-stone-500">Title</label>
        <input id="cover-title" :value="titleDraft" type="text" :maxlength="LIMITS.title"
          class="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-base text-stone-900"
          @input="titleDraft = ($event.target as HTMLInputElement).value"
          @change="commitTitle" />
        <ApostropheHint :title="titleDraft" @accept="(t: string) => { titleDraft = t; commitTitle() }" />
        <p class="mt-1 text-xs text-stone-500">Also printed on the title page inside.</p>
      </div>

      <div>
        <label for="cover-subtitle" class="text-xs font-semibold uppercase tracking-wide text-stone-500">Subtitle</label>
        <input id="cover-subtitle" :value="subtitleDraft" type="text" :maxlength="LIMITS.subtitle" :disabled="design.subtitle === null"
          class="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-base text-stone-900 disabled:bg-stone-50 disabled:text-stone-400"
          @input="subtitleDraft = ($event.target as HTMLInputElement).value"
          @change="update({ subtitle: subtitleDraft.trim() || null })" />
        <label class="mt-1 flex min-h-[44px] items-center gap-3 text-sm text-stone-700">
          <input type="checkbox" class="h-5 w-5 accent-[#7C5C3B]" :checked="design.subtitle === null"
            @change="update({ subtitle: ($event.target as HTMLInputElement).checked ? null : (subtitleDraft.trim() || defaultSubtitle) })" />
          No subtitle
        </label>
      </div>

      <template v-if="design.style === 'modern'">
        <div>
          <label for="cover-name" class="text-xs font-semibold uppercase tracking-wide text-stone-500">Name on the cover</label>
          <input id="cover-name" :value="design.name ?? ''" type="text" :maxlength="LIMITS.name" :placeholder="nameFromTitle(titleDraft)"
            class="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-base text-stone-900"
            @change="update({ name: ($event.target as HTMLInputElement).value.trim() || null })" />
        </div>
        <div>
          <label for="cover-years" class="text-xs font-semibold uppercase tracking-wide text-stone-500">Years (optional)</label>
          <input id="cover-years" :value="design.years ?? ''" type="text" :maxlength="LIMITS.years" placeholder="e.g. 1931–2024 or 1952–"
            class="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-base text-stone-900"
            @change="update({ years: ($event.target as HTMLInputElement).value.trim() || null })" />
        </div>
      </template>

      <div>
        <p class="text-xs font-semibold uppercase tracking-wide text-stone-500">Spine</p>
        <template v-if="spineLettered">
          <label for="cover-spine" class="sr-only">Spine text</label>
          <input id="cover-spine" :value="design.spineText ?? ''" type="text" :maxlength="LIMITS.spineText" :placeholder="titleDraft || 'The title'"
            class="mt-1 min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-base text-stone-900"
            @change="update({ spineText: ($event.target as HTMLInputElement).value.trim() || null })" />
          <p class="mt-1 text-xs text-stone-500">Printed down the spine. Leave blank to use the title.</p>
        </template>
        <p v-else class="mt-1 text-sm text-stone-600">{{ spineNote }}</p>
      </div>
    </div>

    <!-- Cover colour -->
    <fieldset>
      <legend class="text-xs font-semibold uppercase tracking-wide text-stone-500">Cover colour</legend>
      <div class="mt-2 flex flex-wrap gap-3">
        <button v-for="c in COLOUR_ORDER" :key="c" type="button" class="flex w-14 flex-col items-center gap-1 text-[11px] text-stone-700"
          :aria-pressed="design.colour === c" @click="update({ colour: c })">
          <span class="h-11 w-11 rounded-full border-2"
            :class="design.colour === c ? 'border-[#7C5C3B] ring-2 ring-[#7C5C3B]/30' : 'border-stone-200'"
            :style="{ background: css(COVER_COLOURS[c].bg) }" />
          {{ COVER_COLOURS[c].label }}
        </button>
      </div>
    </fieldset>

    <!-- Text colour -->
    <fieldset>
      <legend class="text-xs font-semibold uppercase tracking-wide text-stone-500">Title colour</legend>
      <div class="mt-2 flex flex-wrap gap-3">
        <button type="button" class="flex w-14 flex-col items-center gap-1 text-[11px] text-stone-700"
          :aria-pressed="design.textColour === null" @click="update({ textColour: null })">
          <span class="flex h-11 w-11 items-center justify-center rounded-full border-2 font-display text-base font-bold"
            :class="design.textColour === null ? 'border-[#7C5C3B] ring-2 ring-[#7C5C3B]/30' : 'border-stone-200'"
            :style="{ background: css(suggestedBg), color: css(suggestedRgb) }">Aa</span>
          Suggested
        </button>
        <button v-for="t in textColours" :key="t" type="button" class="flex w-14 flex-col items-center gap-1 text-[11px] text-stone-700"
          :aria-pressed="design.textColour === t" @click="update({ textColour: t })">
          <span class="h-11 w-11 rounded-full border-2"
            :class="design.textColour === t ? 'border-[#7C5C3B] ring-2 ring-[#7C5C3B]/30' : 'border-stone-200'"
            :style="{ background: css(TEXT_COLOURS[t].rgb) }" />
          {{ TEXT_COLOURS[t].label }}
        </button>
      </div>
      <p v-if="design.textColour === 'gold'" class="mt-2 text-xs text-stone-500">Gold is printed ink, not foil.</p>
      <div v-if="textInfo" class="mt-2 text-sm">
        <template v-if="textInfo.warn">
          <p class="text-red-700">This may be hard to read.</p>
          <button type="button" class="mt-1 min-h-[44px] rounded-full border border-[#7C5C3B] bg-white px-4 text-sm font-semibold text-[#7C5C3B]"
            @click="update({ textColour: null })">Use suggested colour</button>
        </template>
        <p v-else :class="textInfo.ratio >= READ_EASY ? 'text-[#3B6D11]' : 'text-stone-700'">
          {{ textInfo.ratio >= READ_EASY ? 'Easy to read' : 'Readable' }}
        </p>
      </div>
    </fieldset>

    <!-- Photo -->
    <fieldset v-if="styleInfo(design.style).photo !== 'none'">
      <legend class="text-xs font-semibold uppercase tracking-wide text-stone-500">Photo</legend>
      <div class="mt-2 grid grid-cols-4 gap-2">
        <button v-if="styleInfo(design.style).photo === 'optional'" type="button"
          class="flex aspect-square items-center justify-center rounded-lg border-2 bg-stone-50 text-xs text-stone-600"
          :class="!design.photo ? 'border-[#7C5C3B]' : 'border-stone-200'" :aria-pressed="!design.photo"
          @click="update({ photo: null })">No photo</button>
        <button v-for="p in photos" :key="p.path" type="button" class="aspect-square overflow-hidden rounded-lg border-2"
          :class="design.photo?.path === p.path ? 'border-[#7C5C3B] ring-2 ring-[#7C5C3B]/30' : 'border-stone-200'"
          :aria-pressed="design.photo?.path === p.path" :aria-label="p.source === 'cover' ? 'Your cover photo' : 'A photo from your story'"
          @click="choosePhoto(p.path)">
          <img :src="p.url" alt="" class="h-full w-full object-cover" loading="lazy" />
        </button>
        <label v-if="uploadPhoto" class="flex aspect-square cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-stone-300 text-center text-xs text-stone-600">
          <span class="text-xl leading-none">+</span>
          {{ uploading === 'converting' ? 'Preparing…' : uploading ? 'Uploading…' : 'Upload' }}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" class="sr-only" :disabled="!!uploading" @change="onUpload" />
        </label>
      </div>
      <p v-if="!photos.length && !uploadPhoto" class="mt-2 text-sm text-stone-600">Add a photo to your story to use it here.</p>
      <p v-if="uploadError" class="mt-2 text-sm text-red-700">{{ uploadError }}</p>

      <template v-if="design.photo">
        <p v-if="photoDpi !== null" class="mt-2 text-sm" :class="dpiClass">{{ dpiText }}</p>
        <label class="mt-1 flex min-h-[44px] items-center gap-3 text-sm text-stone-700">
          <input type="checkbox" class="h-5 w-5 accent-[#7C5C3B]" :checked="design.photo.bw"
            @change="update({ photo: { ...design.photo!, bw: ($event.target as HTMLInputElement).checked } })" />
          Black and white
        </label>
      </template>

      <template v-if="design.style === 'photo'">
        <p class="mt-2 text-xs font-semibold uppercase tracking-wide text-stone-500">Title position</p>
        <div class="mt-1 inline-flex rounded-full border border-stone-300 p-1" role="radiogroup" aria-label="Title position">
          <button v-for="pos in (['top', 'bottom'] as const)" :key="pos" type="button" role="radio" :aria-checked="design.textPos === pos"
            class="min-h-[40px] rounded-full px-5 text-sm font-semibold"
            :class="design.textPos === pos ? 'bg-[#7C5C3B] text-white' : 'text-stone-700'"
            @click="update({ textPos: pos })">{{ pos === 'top' ? 'Top' : 'Bottom' }}</button>
        </div>
        <label class="mt-2 flex min-h-[44px] items-start gap-3 text-sm text-stone-700">
          <input type="checkbox" class="mt-0.5 h-5 w-5 accent-[#7C5C3B]" :checked="design.wrapPhoto"
            @change="update({ wrapPhoto: ($event.target as HTMLInputElement).checked })" />
          <span>Continue the photo round the spine and back
            <span class="block text-xs text-stone-500">Otherwise the spine and back are plain, in the cover colour.</span></span>
        </label>
      </template>
    </fieldset>

    <p v-if="status.message" class="rounded-lg px-3 py-2 text-sm" :class="status.blocked ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800'">
      {{ status.message }}
    </p>

    <CoverPhotoPositioner
      v-if="positioning && design.photo && natural && currentPhotoUrl"
      :model-value="design.photo"
      :photo-url="currentPhotoUrl"
      :natural="natural"
      :frame="photoFrame"
      :guides="guideLines"
      :area="titleArea"
      :hardback="binding === 'hardcover'"
      @close="positioning = false"
      @done="(p) => { update({ photo: p }); positioning = false }"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ApostropheHint from '../story/ApostropheHint.vue'
import CoverPhotoPositioner, { type GuideLine } from './CoverPhotoPositioner.vue'
import { COVER_COLOURS, GUIDE_COLOURS, PHOTO_GRADIENT, TEXT_COLOURS, css } from '../../lib/coverColours'
import {
  COLOUR_ORDER, COVER_STYLES, DPI_BLOCK, LIMITS, PHOTO_ONTO_SPINE_MM, READ_EASY, isLightText, nameFromTitle, photoQuality, spineTextSize,
  styleInfo, textColoursFor, type CoverDesign, type CoverStyle, type TextColourInfo,
} from '../../lib/coverDesign'
import { SPINE_TEXT_MIN_PAGES, coverGeometry, type BindingType } from '../../lib/coverSpec'
import { generateCoverPDF, getCoverDimensions } from '../../lib/generateCoverPDF'
import { canvasImageTools } from '../../lib/coverPhoto'
import { renderCoverPreview } from '../../lib/coverPreview'
import { isHeicFile, toJpegIfHeic } from '../../lib/heicToJpeg'
import type { CoverPhotoOption } from '../../composables/useCoverDesign'

export interface CoverStatus {
  /** The order can't go ahead with this cover (Photo style: no photo, or too small). */
  blocked: boolean
  message: string | null
  dpi: number | null
}

const props = defineProps<{
  design: CoverDesign
  title: string
  defaultSubtitle: string | null
  /** null until the interior is laid out. */
  pageCount: number | null
  binding: BindingType
  /** Lulu's sheet for this book, when known. */
  sheet: { w: number; h: number; spine: number } | null
  photos: CoverPhotoOption[]
  loadImage: (url: string) => Promise<string>
  uploadPhoto?: (file: File) => Promise<CoverPhotoOption>
}>()
const emit = defineEmits<{
  'update:design': [design: CoverDesign]
  'update:title': [title: string]
  status: [status: CoverStatus]
  'photo-added': [photo: CoverPhotoOption]
}>()

const design = computed(() => props.design)
function update(patch: Partial<CoverDesign>) {
  emit('update:design', { ...props.design, ...patch })
}

// ── Words ────────────────────────────────────────────────────────────────────
const titleDraft = ref(props.title)
watch(() => props.title, (t) => { titleDraft.value = t })
function commitTitle() {
  const t = titleDraft.value.replace(/\s+/g, ' ').trim()
  if (!t) { titleDraft.value = props.title; return }
  if (t !== props.title) emit('update:title', t)
}
const subtitleDraft = ref(props.design.subtitle ?? props.defaultSubtitle ?? '')
watch(() => props.design.subtitle, (s) => { if (s !== null) subtitleDraft.value = s })

// ── Style, colours ───────────────────────────────────────────────────────────
const textColours = computed(() => textColoursFor(props.design.style))
function setStyle(style: CoverStyle) {
  const next: Partial<CoverDesign> = { style }
  // Gold isn't offered on every style.
  if (props.design.textColour && !textColoursFor(style).includes(props.design.textColour)) next.textColour = null
  // Photo and Framed need a photo: use the first one there is.
  if (styleInfo(style).photo === 'required' && !props.design.photo && props.photos[0]) {
    next.photo = { path: props.photos[0].path, zoom: 1, x: 0.5, y: 0.5, bw: false }
  }
  update(next)
}
function choosePhoto(path: string) {
  if (props.design.photo?.path === path) return
  update({ photo: { path, zoom: 1, x: 0.5, y: 0.5, bw: props.design.photo?.bw ?? false } })
}

/** false, or what the upload is doing: converting an iPhone photo, then uploading. */
const uploading = ref<false | 'converting' | 'uploading'>(false)
const uploadError = ref('')
async function onUpload(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !props.uploadPhoto) return
  uploadError.value = ''
  let upload: File
  try {
    // iPhone photos (HEIC) become JPEGs first: most browsers can't show a HEIC.
    if (await isHeicFile(file)) {
      uploading.value = 'converting'
      upload = await toJpegIfHeic(file)
    } else {
      upload = file
    }
  } catch (err) {
    console.error('HEIC conversion failed:', err)
    uploading.value = false
    uploadError.value = "That iPhone photo couldn't be opened here. Try choosing it again, or share it to yourself as a JPEG first."
    return
  }
  uploading.value = 'uploading'
  try {
    const p = await props.uploadPhoto(upload)
    emit('photo-added', p)
    update({ photo: { path: p.path, zoom: 1, x: 0.5, y: 0.5, bw: false } })
  } catch (err: any) {
    uploadError.value = `That photo couldn't be uploaded: ${err?.message || 'please try again.'}`
  } finally {
    uploading.value = false
  }
}

// ── Geometry ─────────────────────────────────────────────────────────────────
const pages = computed(() => props.pageCount ?? 120)
const sheet = computed(() => {
  if (props.sheet) return props.sheet
  const est = getCoverDimensions(pages.value, props.binding)
  return { w: est.width_mm, h: est.height_mm, spine: est.spine_mm }
})
const geom = computed(() => coverGeometry(sheet.value.w, sheet.value.h, sheet.value.spine, props.binding))
const spineLettered = computed(() => props.pageCount !== null && spineTextSize(props.pageCount, geom.value.spine) !== null)
const spineNote = computed(() =>
  props.pageCount === null
    ? 'Working out your page count…'
    : props.pageCount < SPINE_TEXT_MIN_PAGES
      ? 'Books of 80 pages or fewer have a plain spine: the printer can’t put words on one that thin.'
      : 'The spine is too narrow for words at this page count, so it stays plain.',
)

/** The frame the Photo style's photo fills, in sheet mm. */
const frameRect = computed(() => {
  const g = geom.value
  return props.design.wrapPhoto
    ? { x: 0, y: 0, w: g.totalW, h: g.totalH }
    : { x: g.spineRight - PHOTO_ONTO_SPINE_MM, y: 0, w: g.totalW - g.spineRight + PHOTO_ONTO_SPINE_MM, h: g.totalH }
})
const photoFrame = computed(() => ({ w: frameRect.value.w, h: frameRect.value.h }))
const guideLines = computed<GuideLine[]>(() => {
  const g = geom.value, f = frameRect.value
  const X = (x: number) => x - f.x
  const out: GuideLine[] = []
  const rect = (x0: number, y0: number, x1: number, y1: number, colour: string, dashed = false) => {
    out.push({ x1: X(x0), y1: y0, x2: X(x1), y2: y0, colour, dashed }, { x1: X(x0), y1: y1, x2: X(x1), y2: y1, colour, dashed },
      { x1: X(x0), y1: y0, x2: X(x0), y2: y1, colour, dashed }, { x1: X(x1), y1: y0, x2: X(x1), y2: y1, colour, dashed })
  }
  // Edge of the finished cover (bleed trimmed / wrap folded under).
  rect(props.design.wrapPhoto ? g.edge : g.spineRight, g.edge, g.totalW - g.edge, g.totalH - g.edge, GUIDE_COLOURS.trim)
  rect(g.frontLeft + g.safe, g.contentTop, g.frontRight - g.safe, g.contentBot, GUIDE_COLOURS.safe, true)
  if (props.design.wrapPhoto) rect(g.backLeft + g.safe, g.contentTop, g.backRight - g.safe, g.contentBot, GUIDE_COLOURS.safe, true)
  for (const x of props.design.wrapPhoto ? [g.spineLeft, g.spineRight] : [g.spineRight]) {
    out.push({ x1: X(x), y1: 0, x2: X(x), y2: g.totalH, colour: GUIDE_COLOURS.spine })
  }
  if (props.binding === 'hardcover') {
    const HINGE = 6.35
    for (const x of props.design.wrapPhoto ? [g.spineLeft - HINGE, g.spineRight + HINGE] : [g.spineRight + HINGE]) {
      out.push({ x1: X(x), y1: g.edge, x2: X(x), y2: g.totalH - g.edge, colour: GUIDE_COLOURS.hinge })
    }
  }
  return out
})
const titleArea = computed(() => {
  const a = textInfo.value?.area
  return a ? { x: a.x - frameRect.value.x, y: a.y, w: a.w, h: a.h } : null
})

// ── Photo ────────────────────────────────────────────────────────────────────
const tools = canvasImageTools((url) => props.loadImage(url))
const currentPhotoUrl = computed(() => props.photos.find((p) => p.path === props.design.photo?.path)?.url ?? null)
const natural = ref<{ w: number; h: number } | null>(null)
watch(currentPhotoUrl, async (url) => {
  natural.value = null
  if (!url) return
  try {
    const src = await tools.load(url)
    if (url === currentPhotoUrl.value) natural.value = { w: src.width, h: src.height }
  } catch { /* the preview shows the error */ }
}, { immediate: true })
const positioning = ref(false)

// ── Preview ──────────────────────────────────────────────────────────────────
const canvasEl = ref<HTMLCanvasElement | null>(null)
const previewBox = ref<HTMLElement | null>(null)
const showWhole = ref(false)
const busy = ref(false)
const previewError = ref('')
const textInfo = ref<TextColourInfo | null>(null)
const photoDpi = ref<number | null>(null)
let token = 0
let timer: ReturnType<typeof setTimeout> | null = null

const suggestedRgb = computed(() => {
  const s = textInfo.value?.suggested
  return s ? TEXT_COLOURS[s].rgb : COVER_COLOURS[props.design.colour].ink
})
/** What the suggested colour sits on: the cover colour, or on Photo the shade the photo is toned to behind the words. */
const suggestedBg = computed(() => {
  const s = textInfo.value?.suggested
  if (props.design.style !== 'photo' || !s) return COVER_COLOURS[props.design.colour].bg
  return isLightText(s) ? PHOTO_GRADIENT.dark : PHOTO_GRADIENT.light
})

async function redraw() {
  const my = ++token
  busy.value = true
  previewError.value = ''
  let info: TextColourInfo | null = null
  let dpi: number | null = null
  try {
    const s = sheet.value
    const usesPhoto = styleInfo(props.design.style).photo !== 'none'
    const blob = await generateCoverPDF({
      title: titleDraft.value.trim() || props.title || 'My Story',
      subtitle: props.design.subtitle,
      pageCount: pages.value,
      luluWidth: s.w, luluHeight: s.h, luluSpine: s.spine,
      bindingType: props.binding,
      design: props.design,
      photoUrl: usesPhoto ? currentPhotoUrl.value : null,
      imageTools: tools,
      photoDpi: 110,
      quiet: true,
      onText: (i) => { info = i },
      onPhoto: (p) => { dpi = p.dpi },
    })
    if (my !== token || !canvasEl.value) return
    const g = geom.value
    const region = showWhole.value
      ? { x: g.edge, y: g.edge, w: g.totalW - 2 * g.edge, h: g.totalH - 2 * g.edge }
      : { x: g.frontLeft, y: g.boardTop, w: g.frontRight - g.frontLeft, h: g.boardBot - g.boardTop }
    const boxW = (previewBox.value?.clientWidth ?? 320)
    const cssW = Math.min(boxW, showWhole.value ? boxW : 260)
    await renderCoverPreview(blob, canvasEl.value, region, cssW)
    if (my !== token) return
    textInfo.value = info
    photoDpi.value = usesPhoto && props.design.photo ? dpi : null
  } catch (err) {
    if (my !== token) return
    console.error('Cover preview failed:', err)
    previewError.value = 'The preview could not be drawn. Your choices are still saved.'
  } finally {
    if (my === token) busy.value = false
  }
}
function schedule(ms = 250) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(redraw, ms)
}
watch(() => [props.design, props.binding, sheet.value, pages.value, currentPhotoUrl.value, showWhole.value], () => schedule(), { deep: true })
onMounted(() => schedule(0))
onBeforeUnmount(() => { token++; if (timer) clearTimeout(timer) })

// ── Photo quality and whether the order can go ahead ─────────────────────────
const dpiText = computed(() => {
  const d = photoDpi.value!
  const q = photoQuality(d)
  if (q === 'good') return `Sharp enough to print (${d} dpi).`
  if (q === 'soft') return `May print slightly soft (${d} dpi). A larger copy of the photo will look sharper.`
  return `This photo is too small to print well at this size (${d} dpi). Try the original photo, not a screenshot or a WhatsApp copy.`
})
const dpiClass = computed(() => {
  const q = photoQuality(photoDpi.value ?? 0)
  return q === 'good' ? 'text-[#3B6D11]' : q === 'soft' ? 'text-amber-700' : 'text-red-700'
})

const status = computed<CoverStatus>(() => {
  const d = props.design
  const needs = styleInfo(d.style).photo === 'required'
  if (needs && !d.photo) {
    return { blocked: true, message: `Choose a photo for the ${styleInfo(d.style).label} style, or pick another style.`, dpi: null }
  }
  if (d.style === 'photo' && photoDpi.value !== null && photoDpi.value < DPI_BLOCK) {
    return { blocked: true, message: 'This photo is too small to fill the cover. Zoom out, choose another photo, or pick another style.', dpi: photoDpi.value }
  }
  return { blocked: false, message: null, dpi: photoDpi.value }
})
watch(status, (s) => emit('status', s), { immediate: true, deep: true })

</script>
