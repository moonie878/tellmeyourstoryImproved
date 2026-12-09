<template>
  <div class="chart" @mouseleave="hover = -1">
    <!-- Two panels on one time axis (never two y-scales on one chart):
         revenue bars on top, orders line underneath. -->
    <svg :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" class="svg" role="img" :aria-label="summary">
      <!-- grid -->
      <line v-for="g in revTicks" :key="'g' + g" :x1="PADL" :x2="W - PADR" :y1="yRev(g)" :y2="yRev(g)" class="grid" />
      <!-- revenue bars -->
      <rect
        v-for="(p, i) in points" :key="'b' + i"
        :x="x(i) + gap / 2" :width="bw - gap" :y="yRev(p.gross)" :height="Math.max(0, yRev(0) - yRev(p.gross))"
        :rx="Math.min(4, (bw - gap) / 2)" class="bar" :class="{ dim: hover >= 0 && hover !== i }"
      />
      <!-- orders panel -->
      <line :x1="PADL" :x2="W - PADR" :y1="ORD_BOTTOM" :y2="ORD_BOTTOM" class="grid" />
      <polyline :points="linePoints" class="line" />
      <circle v-if="hover >= 0" :cx="x(hover) + bw / 2" :cy="yOrd(points[hover].orders)" r="4" class="dot" />
      <!-- hit targets, the full column height -->
      <rect
        v-for="(_, i) in points" :key="'h' + i"
        :x="x(i)" :width="bw" :y="0" :height="H" class="hit"
        @mouseenter="hover = i" @touchstart.passive="hover = i"
      />
    </svg>
    <div class="axis">
      <span>{{ points.length ? fmtKey(points[0].key) : '' }}</span>
      <span>{{ points.length ? fmtKey(points[points.length - 1].key) : '' }}</span>
    </div>
    <div class="legend">
      <span class="rev-key">Revenue (bars, top £{{ revMax.toLocaleString('en-GB') }})</span>
      <span class="ord-key">Orders (line, top {{ ordMax }})</span>
    </div>
    <p class="readout" aria-live="polite">
      <template v-if="hover >= 0">{{ fmtKey(points[hover].key, true) }} · £{{ fmtMoney(points[hover].gross) }} · {{ points[hover].orders }} {{ points[hover].orders === 1 ? 'order' : 'orders' }}</template>
      <template v-else>Total £{{ fmtMoney(total.gross) }} · {{ total.orders }} orders. Hover for a day.</template>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

type Point = { key: string; gross: number; orders: number }
const props = defineProps<{ points: Point[]; monthly: boolean }>()

const W = 600; const H = 220; const PADL = 4; const PADR = 4
const REV_TOP = 8; const REV_BOTTOM = 150; const ORD_TOP = 168; const ORD_BOTTOM = 214
const hover = ref(-1)

const n = computed(() => Math.max(1, props.points.length))
const bw = computed(() => (W - PADL - PADR) / n.value)
const gap = computed(() => Math.min(6, bw.value * 0.25))
const x = (i: number) => PADL + i * bw.value

function niceMax(v: number) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p
  return 10 * p
}
const revMax = computed(() => niceMax(Math.max(0, ...props.points.map((p) => p.gross))))
const ordMax = computed(() => Math.max(1, Math.ceil(niceMax(Math.max(0, ...props.points.map((p) => p.orders))))))
const revTicks = computed(() => [0, revMax.value / 2, revMax.value])
const yRev = (v: number) => REV_BOTTOM - (v / revMax.value) * (REV_BOTTOM - REV_TOP)
const yOrd = (v: number) => ORD_BOTTOM - (v / ordMax.value) * (ORD_BOTTOM - ORD_TOP)
const linePoints = computed(() => props.points.map((p, i) => `${x(i) + bw.value / 2},${yOrd(p.orders)}`).join(' '))

const total = computed(() => props.points.reduce((s, p) => ({ gross: s.gross + p.gross, orders: s.orders + p.orders }), { gross: 0, orders: 0 }))
const fmtMoney = (v: number) => v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
function fmtKey(key: string, long = false) {
  if (props.monthly) {
    const [y, m] = key.split('-').map(Number)
    return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-GB', { timeZone: 'UTC', month: long ? 'long' : 'short', year: 'numeric' })
  }
  return new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: long ? 'short' : undefined, day: 'numeric', month: 'short' })
}
const summary = computed(() => `${props.monthly ? '12 months' : '30 days'}: £${fmtMoney(total.value.gross)} from ${total.value.orders} orders`)
</script>

<style scoped>
.chart { position: relative; }
.svg { width: 100%; height: 180px; display: block; }
.grid { stroke: var(--line); stroke-width: 1; vector-effect: non-scaling-stroke; }
.bar { fill: var(--accent); transition: opacity 0.15s; }
.bar.dim { opacity: 0.45; }
.line { fill: none; stroke: var(--ink); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.dot { fill: var(--ink); stroke: var(--card); stroke-width: 2; vector-effect: non-scaling-stroke; }
.hit { fill: transparent; cursor: crosshair; }
.axis, .legend { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; color: var(--muted); margin-top: 4px; }
.legend { justify-content: flex-start; flex-wrap: wrap; }
.rev-key::before, .ord-key::before { content: ''; display: inline-block; width: 10px; height: 10px; margin-right: 6px; vertical-align: -1px; }
.rev-key::before { background: var(--accent); border-radius: 2px; }
.ord-key::before { height: 2px; vertical-align: 3px; background: var(--ink); }
.readout { font-size: 15px; margin-top: 6px; font-variant-numeric: tabular-nums; }
</style>
