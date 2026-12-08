<template>
  <div class="today" :style="{ transform: `translate(${shift[0]}px, ${shift[1]}px)` }">
    <div class="wrap">
      <!-- Top line -->
      <header class="top">
        <h1 class="date">{{ dateLabel }}</h1>
        <p class="updated" :class="{ stale: isStale }">
          <template v-if="data">Updated {{ timeLabel(data.generatedAt) }}</template>
          <template v-else-if="!fatal">Loading…</template>
          <span v-if="offline" class="offline"> · offline, showing the last numbers</span>
        </p>
      </header>

      <div v-if="fatal" class="card">
        <p class="label">Can't show the dashboard</p>
        <p class="body">{{ fatal }}</p>
      </div>

      <template v-if="data">
        <!-- 1. Today -->
        <section class="card" :class="{ flash }">
          <p class="label">Today</p>
          <div class="pair">
            <div>
              <p class="big">{{ gbp(data.revenue.today.gross) }}</p>
              <p class="sub">{{ plural(data.revenue.today.orders, 'order') }}</p>
            </div>
            <div>
              <p class="big">{{ data.signups.today }}</p>
              <p class="sub">{{ data.signups.today === 1 ? 'sign-up' : 'sign-ups' }}</p>
            </div>
          </div>
          <p class="foot">This week {{ gbp(data.revenue.week.gross) }} · {{ plural(data.revenue.week.orders, 'order') }} · {{ data.signups.last7 }} sign-ups in 7 days</p>
        </section>

        <!-- 2. This month vs last month -->
        <section class="card">
          <p class="label">This month</p>
          <p class="big">
            {{ gbp(data.revenue.month.gross) }}
            <span v-if="monthChange" class="change" :class="monthChange.up ? 'up' : 'down'">
              {{ monthChange.up ? '▲' : '▼' }} {{ monthChange.percent }}%
            </span>
          </p>
          <p v-if="monthChange" class="change-label">vs same days last month</p>
          <p class="sub">{{ plural(data.revenue.month.orders, 'order') }} · {{ data.signups.month }} sign-ups</p>
          <p class="foot">Same days last month {{ gbp(data.revenue.lastMonthToDate.gross) }} · {{ plural(data.revenue.lastMonthToDate.orders, 'order') }}</p>
          <p class="foot tight">All of last month {{ gbp(data.revenue.lastMonth.gross) }} · {{ plural(data.revenue.lastMonth.orders, 'order') }}</p>
        </section>

        <!-- 3. Conversion -->
        <section class="card">
          <p class="label">Conversion · last {{ data.conversion.days }} days</p>
          <p class="big">{{ data.conversion.percent }}%</p>
          <p class="sub">{{ data.conversion.paid }} of {{ data.conversion.signups }} sign-ups paid</p>
        </section>

        <!-- 4. Gifts -->
        <section class="card" :class="{ alert: data.gifts.needsAction > 0 }">
          <p class="label">Scheduled gifts</p>
          <div class="trio">
            <div>
              <p class="mid">{{ data.gifts.waiting }}</p>
              <p class="sub">waiting</p>
            </div>
            <div>
              <p class="mid">{{ data.gifts.delivered7 }}</p>
              <p class="sub">delivered, 7 days</p>
            </div>
            <div :class="{ red: data.gifts.needsAction > 0 }">
              <p class="mid">{{ data.gifts.needsAction }}</p>
              <p class="sub">{{ data.gifts.needsAction > 0 ? 'NEEDS ACTION' : 'needs action' }}</p>
            </div>
          </div>
          <p v-if="data.gifts.retrying > 0" class="foot amber">{{ data.gifts.retrying }} still retrying</p>
        </section>

        <!-- 5. Stories -->
        <section class="card">
          <div class="pair bottom">
            <div>
              <p class="label">Answers saved today</p>
              <p class="big">{{ data.stories.today }}</p>
            </div>
            <div>
              <p class="label">This week</p>
              <p class="big">{{ data.stories.week }}</p>
            </div>
          </div>
          <p class="foot">{{ data.stories.voicePercent }}% of this week's answers have a voice recording</p>
        </section>

        <!-- 6. Tasks -->
        <section class="card">
          <p class="label">Tasks</p>
          <p v-if="data.tasksError" class="body amber">{{ data.tasksError }}</p>
          <ul class="tasks">
            <li v-for="t in shownTasks" :key="t.id" class="task" :class="{ done: doneIds.has(t.id) }">
              <button
                type="button"
                class="tick"
                :aria-label="doneIds.has(t.id) ? `Put back: ${t.title}` : `Done: ${t.title}`"
                :disabled="busyIds.has(t.id)"
                @click="doneIds.has(t.id) ? undo(t) : tick(t)"
              >{{ doneIds.has(t.id) ? '↺' : '' }}</button>
              <div class="task-text">
                <p class="task-title">{{ t.title }}</p>
                <p v-if="doneIds.has(t.id)" class="task-due">Done · tap to undo</p>
                <p v-else-if="t.due" class="task-due" :class="{ amber: t.due < data.today }">{{ dueLabel(t.due) }}</p>
              </div>
              <button
                v-if="!doneIds.has(t.id)"
                type="button"
                class="del"
                :aria-label="`Delete: ${t.title}`"
                :disabled="busyIds.has(t.id)"
                @click="remove(t)"
              >×</button>
            </li>
          </ul>
          <p v-if="!shownTasks.length && !data.tasksError" class="body muted">Nothing open.</p>
          <form class="add" @submit.prevent="add">
            <input v-model="newTitle" class="field" type="text" maxlength="200" placeholder="Add task" aria-label="New task" />
            <input v-model="newDue" class="field date-field" type="date" aria-label="Due date (optional)" />
            <button type="submit" class="add-btn" :disabled="adding || !newTitle.trim()">Add</button>
          </form>
          <p v-if="taskError" class="foot amber">{{ taskError }}</p>
        </section>

        <!-- 7. Recent orders -->
        <section class="card">
          <p class="label">Recent orders</p>
          <ul class="orders">
            <li v-for="(o, i) in data.recent" :key="i">
              <span class="o-when">{{ whenLabel(o.when) }}</span>
              <span class="o-what">{{ o.product }}</span>
              <span class="o-amt">{{ gbp(o.amount) }}</span>
            </li>
          </ul>
          <p v-if="!data.recent.length" class="body muted">No orders yet.</p>
        </section>

        <footer class="notes">
          <label class="chime">
            <input v-model="chime" type="checkbox" />
            Soft chime for new orders
          </label>
          <p v-for="n in data.notes" :key="n">{{ n }}</p>
        </footer>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { supabase } from '../lib/supabase'

/*
 * Phone dashboard for the always-on desk phone (and Mark's own phone).
 * Dark, big numbers, read from about a metre away. Counts and amounts only:
 * the server never sends customer names or emails.
 */

type Money = { gross: number; orders: number }
type Task = { id: string; title: string; due: string | null }
type Today = {
  generatedAt: string
  today: string
  revenue: { today: Money; week: Money; month: Money; lastMonth: Money; lastMonthToDate: Money }
  signups: { today: number; last7: number; month: number }
  conversion: { days: number; signups: number; paid: number; percent: number }
  stories: { today: number; week: number; voicePercent: number }
  gifts: { waiting: number; retrying: number; needsAction: number; delivered7: number }
  recent: { when: string; product: string; amount: number }[]
  tasks: Task[]
  tasksError: string | null
  notes: string[]
}

const API_BASE = import.meta.env.VITE_API_BASE_URL as string
const REFRESH_MS = 60 * 1000
const STALE_MS = 5 * 60 * 1000
const SHIFT_MS = 10 * 60 * 1000
const SHIFTS: [number, number][] = [[0, 0], [3, 2], [-2, 3], [2, -3], [-3, -2]]
const TZ = 'Europe/London'
const CHIME_KEY = 'tmys-today-chime'

const data = ref<Today | null>(null)
const fatal = ref('')
const offline = ref(false)
const now = ref(Date.now())
const flash = ref(false)
const shift = ref<[number, number]>([0, 0])
const chime = ref(localStorage.getItem(CHIME_KEY) === '1')

// Tasks ticked in this session stay visible for a few seconds so they can be undone.
const doneIds = ref(new Set<string>())
const doneTasks = new Map<string, Task>()
const busyIds = ref(new Set<string>())
const newTitle = ref('')
const newDue = ref('')
const adding = ref(false)
const taskError = ref('')

watch(chime, (on) => localStorage.setItem(CHIME_KEY, on ? '1' : '0'))

// ─── Formatting (UK time) ─────────────────────────────────────────────────────

const dateLabel = computed(() =>
  new Date(now.value).toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }))

const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })

const ukDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ }) // YYYY-MM-DD

function whenLabel(iso: string) {
  const d = new Date(iso)
  const day = ukDay(d)
  const time = timeLabel(iso)
  if (data.value && day === data.value.today) return `Today ${time}`
  return `${d.toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })} ${time}`
}

function dueLabel(due: string) {
  const today = data.value?.today
  const label = new Date(`${due}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
  if (due === today) return 'Due today'
  if (today && due < today) return `Overdue · ${label}`
  return label
}

function gbp(n: number) {
  const whole = Number.isInteger(n) || n >= 1000
  return '£' + n.toLocaleString('en-GB', whole
    ? { maximumFractionDigits: 0 }
    : { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const isStale = computed(() => !!data.value && now.value - new Date(data.value.generatedAt).getTime() > STALE_MS)

const monthChange = computed(() => {
  if (!data.value) return null
  const a = data.value.revenue.month.gross
  const b = data.value.revenue.lastMonthToDate.gross
  if (!b) return null
  return { up: a >= b, percent: Math.round(Math.abs((a - b) / b) * 100) }
})

const shownTasks = computed(() => {
  const open = data.value?.tasks || []
  const extra = [...doneTasks.values()].filter((t) => doneIds.value.has(t.id) && !open.some((o) => o.id === t.id))
  return [...open, ...extra].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
})

// ─── Loading ──────────────────────────────────────────────────────────────────

async function headers() {
  const { data: { session } } = await supabase.auth.getSession()
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }
}

async function load() {
  try {
    const res = await fetch(`${API_BASE}/admin/api/today`, { headers: await headers(), cache: 'no-store' })
    const json = await res.json().catch(() => ({}))
    if (res.status === 401 || res.status === 403) {
      fatal.value = res.status === 401 ? 'Please sign in again.' : 'This account isn’t allowed to see the dashboard.'
      data.value = null
      return
    }
    if (!res.ok) throw new Error(json.error || `Failed (${res.status})`)
    const before = data.value?.revenue.today.orders
    const sameDay = data.value?.today === json.today
    data.value = json as Today
    fatal.value = ''
    offline.value = false
    if (before !== undefined && sameDay && json.revenue.today.orders > before) newOrder()
  } catch {
    // Keep the last numbers on screen; just say we're offline.
    offline.value = true
  }
}

function newOrder() {
  flash.value = false
  requestAnimationFrame(() => { flash.value = true })
  setTimeout(() => { flash.value = false }, 2600)
  if (chime.value) playChime()
}

let audio: AudioContext | null = null
function playChime() {
  try {
    audio ??= new AudioContext()
    const t = audio.currentTime
    for (const [i, freq] of [660, 880].entries()) {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, t + i * 0.18)
      gain.gain.exponentialRampToValueAtTime(0.12, t + i * 0.18 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.6)
      osc.connect(gain).connect(audio.destination)
      osc.start(t + i * 0.18)
      osc.stop(t + i * 0.18 + 0.65)
    }
  } catch { /* no sound is fine */ }
}

// ─── Tasks ────────────────────────────────────────────────────────────────────

function setBusy(id: string, on: boolean) {
  const s = new Set(busyIds.value)
  on ? s.add(id) : s.delete(id)
  busyIds.value = s
}

async function taskCall(method: string, path: string, body?: unknown) {
  taskError.value = ''
  const res = await fetch(`${API_BASE}/admin/api/tasks${path}`, {
    method, headers: await headers(), body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || `Failed (${res.status})`)
  return json
}

const undoTimers = new Map<string, number>()

async function tick(t: Task) {
  setBusy(t.id, true)
  try {
    await taskCall('PATCH', `/${t.id}`, { done: true })
    doneTasks.set(t.id, t)
    doneIds.value = new Set(doneIds.value).add(t.id)
    if (data.value) data.value.tasks = data.value.tasks.filter((x) => x.id !== t.id)
    undoTimers.set(t.id, window.setTimeout(() => forget(t.id), 6000))
  } catch (err: any) {
    taskError.value = err.message || 'Could not tick it off'
  } finally { setBusy(t.id, false) }
}

async function undo(t: Task) {
  setBusy(t.id, true)
  try {
    await taskCall('PATCH', `/${t.id}`, { done: false })
    forget(t.id)
    await load()
  } catch (err: any) {
    taskError.value = err.message || 'Could not put it back'
  } finally { setBusy(t.id, false) }
}

function forget(id: string) {
  clearTimeout(undoTimers.get(id))
  undoTimers.delete(id)
  doneTasks.delete(id)
  const s = new Set(doneIds.value)
  s.delete(id)
  doneIds.value = s
}

async function remove(t: Task) {
  if (!window.confirm(`Delete "${t.title}"?`)) return
  setBusy(t.id, true)
  try {
    await taskCall('DELETE', `/${t.id}`)
    if (data.value) data.value.tasks = data.value.tasks.filter((x) => x.id !== t.id)
  } catch (err: any) {
    taskError.value = err.message || 'Could not delete it'
  } finally { setBusy(t.id, false) }
}

async function add() {
  const title = newTitle.value.trim()
  if (!title) return
  adding.value = true
  try {
    const { task } = await taskCall('POST', '', { title, due: newDue.value || null })
    if (data.value) data.value.tasks = [...data.value.tasks, task]
    newTitle.value = ''
    newDue.value = ''
  } catch (err: any) {
    taskError.value = err.message || 'Could not add it'
  } finally { adding.value = false }
}

// ─── Always-on phone: refresh, wake lock, burn-in shift, home-screen app ─────

let refreshTimer: number | undefined
let clockTimer: number | undefined
let shiftTimer: number | undefined
let shiftIndex = 0
let wakeLock: { release: () => Promise<void> } | null = null

async function keepAwake() {
  try {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<any> } }
    if (nav.wakeLock && !wakeLock) {
      wakeLock = await nav.wakeLock.request('screen')
      ;(wakeLock as any).addEventListener?.('release', () => { wakeLock = null })
    }
  } catch { /* not supported, or refused: ignore */ }
}

function startRefresh() {
  clearInterval(refreshTimer)
  refreshTimer = window.setInterval(load, REFRESH_MS)
}

function onVisibility() {
  if (document.hidden) {
    clearInterval(refreshTimer)
    refreshTimer = undefined
  } else {
    now.value = Date.now()
    load()
    startRefresh()
    keepAwake()
  }
}

// Home-screen install: the page adds its own manifest and dark theme colour
// while it's open, and puts things back when you leave. The customer site has
// no manifest and keeps its own theme colour.
const added: Element[] = []
let oldTheme: string | null = null
let oldTitle = ''

function addHead(tag: string, attrs: Record<string, string>) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.head.appendChild(el)
  added.push(el)
}

onMounted(() => {
  oldTitle = document.title
  document.title = 'Today · Tell Me Your Story'
  const theme = document.querySelector('meta[name="theme-color"]')
  oldTheme = theme?.getAttribute('content') ?? null
  theme?.setAttribute('content', '#141210')
  addHead('link', { rel: 'manifest', href: '/admin-today.webmanifest' })
  addHead('meta', { name: 'mobile-web-app-capable', content: 'yes' })
  addHead('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' })
  addHead('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' })
  document.documentElement.classList.add('today-dark')

  load()
  startRefresh()
  keepAwake()
  clockTimer = window.setInterval(() => { now.value = Date.now() }, 15 * 1000)
  shiftTimer = window.setInterval(() => {
    shiftIndex = (shiftIndex + 1) % SHIFTS.length
    shift.value = SHIFTS[shiftIndex]
  }, SHIFT_MS)
  document.addEventListener('visibilitychange', onVisibility)
})

onUnmounted(() => {
  clearInterval(refreshTimer)
  clearInterval(clockTimer)
  clearInterval(shiftTimer)
  undoTimers.forEach((id) => clearTimeout(id))
  document.removeEventListener('visibilitychange', onVisibility)
  wakeLock?.release().catch(() => {})
  wakeLock = null
  audio?.close().catch(() => {})
  added.splice(0).forEach((el) => el.remove())
  if (oldTheme !== null) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oldTheme)
  document.title = oldTitle
  document.documentElement.classList.remove('today-dark')
})
</script>

<style scoped>
.today {
  --bg: #141210;
  --card: #1f1b18;
  --line: #2e2823;
  --cream: #f5efe6;
  --muted: #a89c8d;
  --amber: #f2b33d;
  --red: #ff6b5e;
  --green: #8fcf9b;
  min-height: 100vh;
  background: var(--bg);
  color: var(--cream);
  font-family: 'DM Sans', system-ui, sans-serif;
  transition: transform 2s ease;
  overflow-x: hidden;
}
.wrap { max-width: 560px; margin: 0 auto; padding: 18px 14px 40px; }
.top { margin-bottom: 12px; }
.date { font-size: 24px; font-weight: 700; line-height: 1.2; }
.updated { margin-top: 2px; font-size: 16px; color: var(--muted); }
.updated.stale { color: var(--amber); }
.offline { color: var(--amber); }

.card {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 16px 18px;
  margin-bottom: 12px;
}
.card.flash { animation: flash 2.4s ease-out 1; }
@keyframes flash {
  0%, 30% { background: #3b3020; border-color: var(--amber); }
  100% { background: var(--card); border-color: var(--line); }
}
.card.alert { border-color: var(--red); }

.label { font-size: 16px; font-weight: 500; color: var(--muted); letter-spacing: 0.01em; }
.big { font-size: 56px; font-weight: 700; line-height: 1.05; margin-top: 4px; font-variant-numeric: tabular-nums; }
.mid { font-size: 48px; font-weight: 700; line-height: 1.05; font-variant-numeric: tabular-nums; }
.sub { font-size: 17px; color: var(--cream); opacity: 0.85; margin-top: 2px; }
.foot { font-size: 16px; color: var(--muted); margin-top: 10px; }
.body { font-size: 17px; margin-top: 6px; }
.muted { color: var(--muted); }
.amber { color: var(--amber) !important; }
.red, .red .sub { color: var(--red); opacity: 1; font-weight: 700; }

.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pair.bottom { align-items: end; }
.trio { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 6px; }
.trio .sub { font-size: 16px; }

.change { font-size: 22px; font-weight: 700; vertical-align: middle; margin-left: 6px; }
.change.up { color: var(--green); }
.change.down { color: var(--amber); }
.change-label { font-size: 16px; color: var(--muted); margin-top: 2px; }
.foot.tight { margin-top: 2px; }

.tasks { margin-top: 6px; }
.task { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 1px solid var(--line); }
.task:first-child { border-top: 0; }
.task.done .task-title { text-decoration: line-through; color: var(--muted); }
.tick {
  flex: none; width: 48px; height: 48px; border-radius: 999px;
  border: 2px solid var(--muted); background: transparent; color: var(--cream); font-size: 22px;
}
.task.done .tick { border-color: var(--green); color: var(--green); }
.task-text { flex: 1; min-width: 0; }
.task-title { font-size: 18px; line-height: 1.3; overflow-wrap: anywhere; }
.task-due { font-size: 16px; color: var(--muted); margin-top: 2px; }
.del {
  flex: none; width: 48px; height: 48px; border-radius: 12px;
  background: transparent; border: 0; color: var(--muted); font-size: 28px; line-height: 1;
}

.add { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.field {
  flex: 1 1 100%; min-width: 0; height: 48px; padding: 0 14px; border-radius: 12px;
  background: var(--bg); border: 1px solid var(--line); color: var(--cream); font-size: 17px;
}
.field::placeholder { color: var(--muted); }
.date-field { flex: 1 1 0; color-scheme: dark; }
.add-btn {
  flex: none; height: 48px; padding: 0 22px; border-radius: 12px; border: 0;
  background: var(--cream); color: var(--bg); font-size: 17px; font-weight: 700;
}
.add-btn:disabled { opacity: 0.4; }

.orders li {
  display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: baseline;
  padding: 8px 0; border-top: 1px solid var(--line); font-size: 17px;
}
.orders li:first-child { border-top: 0; }
.o-when { color: var(--muted); white-space: nowrap; }
.o-what { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.o-amt { font-weight: 700; font-variant-numeric: tabular-nums; }

.notes { font-size: 15px; color: var(--muted); margin-top: 18px; }
.notes p { margin-top: 8px; }
.chime { display: flex; align-items: center; gap: 10px; min-height: 48px; font-size: 16px; }
.chime input { width: 22px; height: 22px; accent-color: var(--amber); }

button:focus-visible, input:focus-visible { outline: 3px solid var(--amber); outline-offset: 2px; }
</style>

<style>
/* Page background behind the shifted layout, while the dashboard is open. */
html.today-dark, html.today-dark body { background: #141210; }
</style>
