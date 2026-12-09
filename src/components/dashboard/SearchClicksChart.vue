<template>
  <div class="chart" @mouseleave="hover = -1">
    <!-- One series, one axis: daily clicks from Google search. -->
    <svg :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" class="svg" role="img" :aria-label="summary">
      <line v-for="g in ticks" :key="'g' + g" :x1="PAD" :x2="W - PAD" :y1="y(g)" :y2="y(g)" class="grid" />
      <polyline :points="line" class="line" />
      <template v-if="hover >= 0">
        <line :x1="cx(hover)" :x2="cx(hover)" :y1="TOP" :y2="BOTTOM" class="cross" />
        <circle :cx="cx(hover)" :cy="y(points[hover].clicks)" r="4" class="dot" />
      </template>
      <rect
        v-for="(_, i) in points" :key="'h' + i"
        :x="PAD + i * step - step / 2" :width="step" :y="0" :height="H" class="hit"
        @mouseenter="hover = i" @touchstart.passive="hover = i"
      />
    </svg>
    <div class="axis">
      <span>{{ points.length ? fmt(points[0].day) : '' }}</span>
      <span>scale 0–{{ max }} clicks a day</span>
      <span>{{ points.length ? fmt(points[points.length - 1].day) : '' }}</span>
    </div>
    <p class="readout" aria-live="polite">
      <template v-if="hover >= 0">{{ fmt(points[hover].day, true) }} · {{ points[hover].clicks }} {{ points[hover].clicks === 1 ? 'click' : 'clicks' }}</template>
      <template v-else>Clicks per day. Hover for a day.</template>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

type Point = { day: string; clicks: number }
const props = defineProps<{ points: Point[] }>()

const W = 600; const H = 120; const PAD = 6; const TOP = 8; const BOTTOM = 112
const hover = ref(-1)

function niceMax(v: number) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p
  return 10 * p
}
const max = computed(() => Math.max(1, Math.ceil(niceMax(Math.max(0, ...props.points.map((p) => p.clicks))))))
const ticks = computed(() => [0, max.value / 2, max.value])
const step = computed(() => (W - PAD * 2) / Math.max(1, props.points.length - 1))
const cx = (i: number) => PAD + i * step.value
const y = (v: number) => BOTTOM - (v / max.value) * (BOTTOM - TOP)
const line = computed(() => props.points.map((p, i) => `${cx(i)},${y(p.clicks)}`).join(' '))
const fmt = (day: string, long = false) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: long ? 'short' : undefined, day: 'numeric', month: 'short' })
const summary = computed(() => `Daily clicks over ${props.points.length} days, ${props.points.reduce((s, p) => s + p.clicks, 0)} in total`)
</script>

<style scoped>
.svg { width: 100%; height: 110px; display: block; }
.grid { stroke: var(--line); stroke-width: 1; vector-effect: non-scaling-stroke; }
.line { fill: none; stroke: var(--accent); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.cross { stroke: var(--muted); stroke-width: 1; vector-effect: non-scaling-stroke; }
.dot { fill: var(--accent); stroke: var(--card); stroke-width: 2; vector-effect: non-scaling-stroke; }
.hit { fill: transparent; cursor: crosshair; }
.axis { display: flex; justify-content: space-between; font-size: 13px; color: var(--muted); margin-top: 4px; }
.readout { font-size: 15px; margin-top: 4px; font-variant-numeric: tabular-nums; }
</style>
