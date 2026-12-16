<template>
  <div class="fixed inset-0 z-[60] flex flex-col bg-stone-900" role="dialog" aria-modal="true" aria-labelledby="pos-title">
    <div class="flex items-center justify-between px-4 pb-2 pt-4 text-white">
      <h2 id="pos-title" class="font-display text-lg font-bold">Position your photo</h2>
      <button type="button" class="min-h-[44px] rounded-full px-4 text-sm font-semibold text-white/80 hover:text-white" @click="$emit('close')">Cancel</button>
    </div>
    <p class="px-4 text-xs text-white/70">Drag to move it. Pinch, or use the slider, to zoom.</p>

    <div ref="stageEl" class="flex flex-1 items-center justify-center overflow-hidden px-4 py-3">
      <div
        class="relative touch-none select-none overflow-hidden bg-stone-700 shadow-2xl"
        :style="{ width: `${box.w}px`, height: `${box.h}px` }"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
      >
        <img
          v-if="photoUrl"
          :src="photoUrl"
          alt=""
          draggable="false"
          class="pointer-events-none absolute max-w-none"
          :class="{ grayscale: modelValue.bw }"
          :style="imgStyle"
        />
        <svg class="pointer-events-none absolute inset-0 h-full w-full" :viewBox="`0 0 ${frame.w} ${frame.h}`" preserveAspectRatio="none" aria-hidden="true">
          <rect v-if="area" :x="area.x" :y="area.y" :width="area.w" :height="area.h" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.8)" stroke-width="0.4" stroke-dasharray="2 1.5" />
          <text v-if="area" :x="area.x + area.w / 2" :y="area.y + area.h / 2 + 1.6" text-anchor="middle" font-size="5" fill="white" font-family="Georgia, serif">Title</text>
          <line v-for="(l, i) in guides" :key="i" :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2"
            :stroke="l.colour" stroke-width="0.6" :stroke-dasharray="l.dashed ? '2.5 1.8' : undefined" vector-effect="non-scaling-stroke" />
        </svg>
      </div>
    </div>

    <div class="space-y-3 bg-white px-4 pb-6 pt-4">
      <label class="block text-sm font-semibold text-stone-800" for="pos-zoom">Zoom</label>
      <input id="pos-zoom" type="range" min="1" :max="MAX_ZOOM" step="0.01" :value="modelValue.zoom" class="h-11 w-full accent-[#7C5C3B]"
        @input="setZoom(+($event.target as HTMLInputElement).value)" />
      <p class="text-sm" :class="quality === 'good' ? 'text-[#3B6D11]' : quality === 'soft' ? 'text-amber-700' : 'text-red-700'">
        {{ qualityText }}
      </p>
      <ul class="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-stone-600">
        <li class="flex items-center gap-2"><span class="inline-block h-0.5 w-4" :style="{ background: GUIDE_COLOURS.trim }" />Edge of the cover</li>
        <li class="flex items-center gap-2"><span class="inline-block h-0.5 w-4 border-t-2 border-dashed" :style="{ borderColor: GUIDE_COLOURS.safe }" />Keep faces and words inside</li>
        <li class="flex items-center gap-2"><span class="inline-block h-0.5 w-4" :style="{ background: GUIDE_COLOURS.spine }" />Spine fold</li>
        <li v-if="hardback" class="flex items-center gap-2"><span class="inline-block h-0.5 w-4" :style="{ background: GUIDE_COLOURS.hinge }" />Hinge (hardback)</li>
      </ul>
      <div class="flex gap-3 pt-1">
        <button type="button" class="min-h-[44px] flex-1 rounded-full border border-stone-300 text-sm font-medium text-stone-700" @click="reset">Reset</button>
        <button type="button" class="min-h-[44px] flex-1 rounded-full bg-[#7C5C3B] text-sm font-semibold text-white" @click="$emit('done', current)">Done</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { GUIDE_COLOURS } from '../../lib/coverColours'
import { DPI_BLOCK, MAX_ZOOM, dpiAt, photoCrop, photoQuality, type CoverPhotoChoice, type Crop } from '../../lib/coverDesign'

export interface GuideLine { x1: number; y1: number; x2: number; y2: number; colour: string; dashed?: boolean }

const props = defineProps<{
  modelValue: CoverPhotoChoice
  photoUrl: string
  /** The photo's size in pixels. */
  natural: { w: number; h: number }
  /** The printed frame the photo fills, mm. */
  frame: { w: number; h: number }
  /** Guide lines in frame mm. */
  guides: GuideLine[]
  /** Where the title sits, frame mm. */
  area?: Crop | null
  hardback: boolean
}>()
const emit = defineEmits<{ close: []; done: [photo: CoverPhotoChoice] }>()

const current = reactive<CoverPhotoChoice>({ ...props.modelValue })
const stageEl = ref<HTMLElement | null>(null)
const stage = reactive({ w: 340, h: 480 })

function measure() {
  const el = stageEl.value
  if (!el) return
  stage.w = el.clientWidth - 32
  stage.h = el.clientHeight - 24
}
onMounted(() => { measure(); window.addEventListener('resize', measure) })
onBeforeUnmount(() => window.removeEventListener('resize', measure))

/** The frame drawn as large as fits the screen. */
const box = computed(() => {
  const ar = props.frame.w / props.frame.h
  const w = Math.max(120, Math.min(stage.w, stage.h * ar))
  return { w, h: w / ar }
})
const crop = computed(() => photoCrop(props.natural.w, props.natural.h, props.frame.w, props.frame.h, current.zoom, current.x, current.y))
const scale = computed(() => box.value.w / crop.value.w)
const imgStyle = computed(() => ({
  width: `${props.natural.w * scale.value}px`,
  height: `${props.natural.h * scale.value}px`,
  left: `${-crop.value.x * scale.value}px`,
  top: `${-crop.value.y * scale.value}px`,
}))

const dpi = computed(() => Math.round(dpiAt(crop.value.w, props.frame.w)))
const quality = computed(() => photoQuality(dpi.value))
const qualityText = computed(() =>
  quality.value === 'good'
    ? `Sharp enough to print (${dpi.value} dpi).`
    : quality.value === 'soft'
      ? `May print slightly soft (${dpi.value} dpi). Zoom out, or use a larger copy of the photo.`
      : `Too small to print well at this size (${dpi.value} dpi, at least ${DPI_BLOCK} needed). Zoom out, or use the original photo rather than a screenshot or a WhatsApp copy.`,
)

/** Keeps the stored centre where the crop actually is (the crop is clamped to the photo). */
function settle() {
  const c = crop.value
  current.x = (c.x + c.w / 2) / props.natural.w
  current.y = (c.y + c.h / 2) / props.natural.h
}
function setZoom(z: number) {
  current.zoom = Math.min(MAX_ZOOM, Math.max(1, z))
  settle()
}
function reset() {
  current.zoom = 1; current.x = 0.5; current.y = 0.5
}

const pointers = new Map<number, { x: number; y: number }>()
let pinchFrom = 0
function onDown(e: PointerEvent) {
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size === 2) pinchFrom = spread()
}
function spread() {
  const [a, b] = [...pointers.values()]
  return Math.hypot(a.x - b.x, a.y - b.y)
}
function onMove(e: PointerEvent) {
  const last = pointers.get(e.pointerId)
  if (!last) return
  const dx = e.clientX - last.x, dy = e.clientY - last.y
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size >= 2) {
    const now = spread()
    if (pinchFrom > 0) setZoom(current.zoom * (now / pinchFrom))
    pinchFrom = now
    return
  }
  // Moving the finger right shows more of the left of the photo.
  current.x -= dx / scale.value / props.natural.w
  current.y -= dy / scale.value / props.natural.h
  settle()
}
function onUp(e: PointerEvent) {
  pointers.delete(e.pointerId)
  if (pointers.size < 2) pinchFrom = 0
}
</script>
