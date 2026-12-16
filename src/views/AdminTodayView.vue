<template>
  <div class="today" :class="[`theme-${theme}`, `bp-${bp}`, { editing }]" :style="{ transform: `translate(${shift[0]}px, ${shift[1]}px)` }">
    <div class="wrap">
      <header class="top">
        <div>
          <h1 class="date">{{ dateLabel }}</h1>
          <p class="updated" :class="{ stale: isStale }">
            <template v-if="todayData && todayAt">Updated {{ timeLabel(todayAt) }}</template>
            <template v-else-if="!fatal">Loading…</template>
            <span v-if="offline" class="offline"> · offline, showing the last numbers</span>
          </p>
        </div>
        <div v-if="!fatal" class="controls">
          <template v-if="editing">
            <button type="button" class="btn" @click="addOpen = !addOpen">+ Add widget</button>
            <button type="button" class="btn" @click="resetLayout">Reset layout</button>
            <button type="button" class="btn primary" @click="finishEditing">Done</button>
          </template>
          <template v-else>
            <button v-if="bp !== 'phone'" type="button" class="btn" :aria-label="`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`" @click="toggleTheme">
              {{ theme === 'dark' ? 'Light' : 'Dark' }}
            </button>
            <button type="button" class="btn" @click="startEditing">Edit layout</button>
          </template>
        </div>
      </header>

      <p v-if="layoutNote" class="note amber">{{ layoutNote }}</p>

      <div v-if="editing && addOpen" class="add-panel">
        <p class="label">Hidden widgets</p>
        <div class="add-list">
          <button v-for="w in hiddenWidgets" :key="w.id" type="button" class="btn" @click="addWidget(w.id)">{{ w.title }}</button>
          <p v-if="!hiddenWidgets.length" class="body muted">Everything is on the dashboard.</p>
        </div>
      </div>

      <div v-if="fatal" class="card solo">
        <p class="label">Can't show the dashboard</p>
        <p class="body">{{ fatal }}</p>
      </div>

      <GridLayout
        v-else
        v-model:layout="layout"
        :col-num="COLS[bp]"
        :row-height="40"
        :margin="[12, 12]"
        :is-draggable="editing"
        :is-resizable="editing && bp !== 'phone'"
        :vertical-compact="true"
        :use-css-transforms="true"
      >
        <GridItem
          v-for="item in layout" :key="item.i"
          :i="item.i" :x="item.x" :y="item.y" :w="item.w" :h="item.h"
          :min-w="Math.min(WIDGET_BY_ID[item.i].minW, COLS[bp])" :min-h="WIDGET_BY_ID[item.i].minH"
          :is-draggable="editing"
          :is-resizable="editing && bp !== 'phone'"
          drag-ignore-from="a, button, input, textarea, select, .no-drag"
        >
          <section
            class="card"
            :class="{
              flash: item.i === 'today' && flash,
              alert: (item.i === 'gifts' && todayData?.gifts.needsAction > 0) || (item.i === 'cron' && cronRed),
            }"
          >
            <div class="card-head">
              <p class="label">{{ titleFor(item.i) }}</p>
              <button v-if="editing" type="button" class="hide-btn" :aria-label="`Hide ${WIDGET_BY_ID[item.i].title}`" @click="hideWidget(item.i)">×</button>
            </div>

            <div class="card-body">
              <!-- shared states -->
              <p v-if="srcOf(item.i)?.error && !dataOf(item.i)" class="body amber">{{ srcOf(item.i)?.error }}</p>
              <p v-else-if="WIDGET_BY_ID[item.i].endpoint && !dataOf(item.i)" class="body muted">Loading…</p>
              <p v-else-if="dataOf(item.i)?.connected === false" class="body muted">{{ dataOf(item.i).message }}</p>

              <!-- 1. Today -->
              <template v-else-if="item.i === 'today'">
                <div class="pair">
                  <div>
                    <p class="big">{{ gbp(todayData.revenue.today.gross) }}</p>
                    <p class="sub">{{ plural(todayData.revenue.today.orders, 'order') }}</p>
                  </div>
                  <div>
                    <p class="big">{{ todayData.signups.today }}</p>
                    <p class="sub">{{ todayData.signups.today === 1 ? 'sign-up' : 'sign-ups' }}</p>
                  </div>
                </div>
                <p class="foot">This week {{ gbp(todayData.revenue.week.gross) }} · {{ plural(todayData.revenue.week.orders, 'order') }} · {{ todayData.signups.last7 }} sign-ups in 7 days</p>
              </template>

              <!-- 2. Month -->
              <template v-else-if="item.i === 'month'">
                <p class="big">
                  {{ gbp(todayData.revenue.month.gross) }}
                  <span v-if="monthChange" class="change" :class="monthChange.up ? 'up' : 'down'">
                    {{ monthChange.up ? '▲' : '▼' }} {{ monthChange.percent }}%
                  </span>
                </p>
                <p v-if="monthChange" class="change-label">vs same days last month</p>
                <p class="sub">{{ plural(todayData.revenue.month.orders, 'order') }} · {{ todayData.signups.month }} sign-ups</p>
                <p class="foot">Same days last month {{ gbp(todayData.revenue.lastMonthToDate.gross) }} · {{ plural(todayData.revenue.lastMonthToDate.orders, 'order') }}</p>
                <p class="foot tight">All of last month {{ gbp(todayData.revenue.lastMonth.gross) }} · {{ plural(todayData.revenue.lastMonth.orders, 'order') }}</p>
              </template>

              <!-- 3. Conversion -->
              <template v-else-if="item.i === 'conversion'">
                <p class="big">{{ todayData.conversion.percent }}%</p>
                <p class="sub">{{ todayData.conversion.paid }} of {{ todayData.conversion.signups }} sign-ups paid</p>
              </template>

              <!-- 22. Lifetime conversion -->
              <template v-else-if="item.i === 'lifetime'">
                <p class="mid">{{ d('lifetime').paying }} of {{ d('lifetime').signups }} · {{ d('lifetime').percent }}%</p>
                <p class="sub">sign-ups have paid</p>
                <p class="foot">{{ d('lifetime').orders }} orders · {{ gbp(d('lifetime').revenue) }} lifetime</p>
                <p class="foot tight">{{ d('lifetime').ordersPerPaying }} orders per paying customer</p>
                <p v-if="d('lifetime').sharedOrders > 0" class="foot tight small">{{ d('lifetime').sharedOrders }} {{ d('lifetime').sharedOrders === 1 ? 'order' : 'orders' }} shared by 2 accounts</p>
                <p class="foot tight">Buyers without an account: {{ d('lifetime').noAccount.buyers }} ({{ d('lifetime').noAccount.gifts }} gifts)</p>
              </template>

              <!-- 4. Gifts -->
              <template v-else-if="item.i === 'gifts'">
                <div class="trio">
                  <div><p class="mid">{{ todayData.gifts.waiting }}</p><p class="sub">waiting</p></div>
                  <div><p class="mid">{{ todayData.gifts.delivered7 }}</p><p class="sub">delivered, 7 days</p></div>
                  <div :class="{ red: todayData.gifts.needsAction > 0 }">
                    <p class="mid">{{ todayData.gifts.needsAction }}</p>
                    <p class="sub">{{ todayData.gifts.needsAction > 0 ? 'NEEDS ACTION' : 'needs action' }}</p>
                  </div>
                </div>
                <p v-if="todayData.gifts.retrying > 0" class="foot amber">{{ todayData.gifts.retrying }} still retrying</p>
              </template>

              <!-- 5. Stories -->
              <template v-else-if="item.i === 'stories'">
                <div class="pair bottom">
                  <div><p class="sub">Today</p><p class="big">{{ todayData.stories.today }}</p></div>
                  <div><p class="sub">This week</p><p class="big">{{ todayData.stories.week }}</p></div>
                </div>
                <p class="foot">{{ todayData.stories.voicePercent }}% of this week's answers have a voice recording</p>
              </template>

              <!-- 6. Tasks -->
              <template v-else-if="item.i === 'tasks'">
                <ul class="tasks no-drag">
                  <li v-for="t in shownTasks" :key="t.id" class="task" :class="{ done: doneIds.has(t.id) }">
                    <button
                      type="button" class="tick"
                      :aria-label="doneIds.has(t.id) ? `Put back: ${t.title}` : `Done: ${t.title}`"
                      :disabled="busyIds.has(t.id)"
                      @click="doneIds.has(t.id) ? undo(t) : tick(t)"
                    >{{ doneIds.has(t.id) ? '↺' : '' }}</button>
                    <div class="task-text">
                      <p class="task-title">{{ t.title }}</p>
                      <p v-if="doneIds.has(t.id)" class="task-due">Done · tap to undo</p>
                      <p v-else-if="t.due" class="task-due" :class="{ amber: t.due < d('tasks').today }">{{ dueLabel(t.due) }}</p>
                    </div>
                    <button v-if="!doneIds.has(t.id)" type="button" class="del" :aria-label="`Delete: ${t.title}`" :disabled="busyIds.has(t.id)" @click="remove(t)">×</button>
                  </li>
                </ul>
                <p v-if="!shownTasks.length" class="body muted">Nothing open.</p>
                <form class="add no-drag" @submit.prevent="add">
                  <input v-model="newTitle" class="field" type="text" maxlength="200" placeholder="Add task" aria-label="New task" />
                  <input v-model="newDue" class="field date-field" type="date" aria-label="Due date (optional)" />
                  <button type="submit" class="add-btn" :disabled="adding || !newTitle.trim()">Add</button>
                </form>
                <p v-if="taskError" class="foot amber">{{ taskError }}</p>
              </template>

              <!-- 7. Recent orders -->
              <template v-else-if="item.i === 'recent'">
                <ul class="rows">
                  <li v-for="(o, i) in todayData.recent" :key="i" class="row3">
                    <span class="muted nowrap">{{ whenLabel(o.when) }}</span>
                    <span class="ellipsis">{{ o.product }}</span>
                    <span class="num">{{ gbp(o.amount) }}</span>
                  </li>
                </ul>
                <p v-if="!todayData.recent.length" class="body muted">No orders yet.</p>
              </template>

              <!-- 8. Revenue chart -->
              <template v-else-if="item.i === 'revenue'">
                <div class="toggle no-drag" role="group" aria-label="Revenue period">
                  <button type="button" :class="{ on: !revenueMonthly }" @click="revenueMonthly = false">30 days</button>
                  <button type="button" :class="{ on: revenueMonthly }" @click="revenueMonthly = true">12 months</button>
                </div>
                <RevenueChart :points="revenueMonthly ? d('revenue').monthly : d('revenue').daily" :monthly="revenueMonthly" />
              </template>

              <!-- 9. Product mix -->
              <template v-else-if="item.i === 'product-mix'">
                <ul class="bars">
                  <li v-for="p in d('product-mix').items" :key="p.product">
                    <div class="bar-line"><span class="ellipsis">{{ p.product }}</span><span class="num">{{ gbp(p.gross) }} · {{ p.orders }}</span></div>
                    <div class="bar-track"><div class="bar-fill" :style="{ width: barWidth(p.gross, d('product-mix').items[0].gross) }" /></div>
                  </li>
                </ul>
                <p v-if="!d('product-mix').items.length" class="body muted">No orders this month yet.</p>
                <p v-else class="foot">Total {{ gbp(d('product-mix').total) }}</p>
              </template>

              <!-- 10. Funnel -->
              <template v-else-if="item.i === 'funnel'">
                <ul class="bars">
                  <li v-for="(s, i) in d('funnel').steps" :key="s.label">
                    <div class="bar-line">
                      <span>{{ s.label }}</span>
                      <span class="num">{{ s.count }}<span v-if="s.ofPrevious !== null" class="muted"> · {{ s.ofPrevious }}% of previous</span><span v-else-if="i" class="muted"> · {{ s.ofSignups }}% of sign-ups</span></span>
                    </div>
                    <div class="bar-track"><div class="bar-fill" :style="{ width: barWidth(s.count, d('funnel').steps[0].count) }" /></div>
                  </li>
                </ul>
                <p class="foot">Paid includes people who paid without answering, such as gift buyers.</p>
              </template>

              <!-- 11. Story health -->
              <template v-else-if="item.i === 'story-health'">
                <div class="trio">
                  <div><p class="mid">{{ d('story-health').active }}</p><p class="sub">active</p></div>
                  <div><p class="mid">{{ d('story-health').quiet }}</p><p class="sub">gone quiet</p></div>
                  <div><p class="mid">{{ d('story-health').total }}</p><p class="sub">stories</p></div>
                </div>
                <p class="foot">Active: an answer in the last 14 days. Gone quiet: last answer 14–60 days ago.</p>
              </template>

              <!-- 12. Next gifts -->
              <template v-else-if="item.i === 'next-gifts'">
                <p class="sub"><strong class="num">{{ d('next-gifts').due24h }}</strong> due in the next 24 hours · {{ d('next-gifts').total }} waiting</p>
                <ul class="rows">
                  <li v-for="(g, i) in d('next-gifts').next" :key="i" class="row2">
                    <span class="nowrap">{{ whenLabel(g.when) }}</span>
                    <span class="ellipsis muted">{{ g.tier }}</span>
                  </li>
                </ul>
                <p v-if="!d('next-gifts').next.length" class="body muted">None scheduled.</p>
              </template>

              <!-- 13. Cron health -->
              <template v-else-if="item.i === 'cron'">
                <ul class="rows">
                  <li v-for="j in d('cron').jobs" :key="j.job" class="row2">
                    <span><span class="status" :class="j.status">{{ statusWord(j.status) }}</span> {{ j.label }}</span>
                    <span class="muted nowrap">{{ j.lastOk ? `ran ${ago(j.lastOk)}` : 'no run recorded' }}</span>
                  </li>
                </ul>
                <p v-if="d('cron').jobs.some((j: any) => j.lastRunFailed)" class="foot amber">The last run failed — check Render logs.</p>
              </template>

              <!-- 14. Discounts & refunds -->
              <template v-else-if="item.i === 'discounts'">
                <p class="mid">{{ gbp(d('discounts').given) }}</p>
                <p class="sub">discount given · {{ plural(d('discounts').orders, 'order') }}</p>
                <p v-if="d('discounts').refunds.connected" class="foot">Refunds {{ d('discounts').refunds.count }} · {{ gbp(d('discounts').refunds.amount) }}</p>
                <p v-else class="foot amber">Refunds: Stripe didn't answer</p>
              </template>

              <!-- 15. Christmas countdown -->
              <template v-else-if="item.i === 'countdown'">
                <div class="pair">
                  <div v-if="printDays > 0"><p class="mid">{{ printDays }}</p><p class="sub">{{ printDays === 1 ? 'day' : 'days' }} to the last print date ({{ PRINT_CUTOFF_SHORT_LABEL }})</p></div>
                  <div v-else><p class="mid muted">Passed</p><p class="sub">last print date was {{ PRINT_CUTOFF_SHORT_LABEL }} · digital gifts only</p></div>
                  <div><p class="mid">{{ xmasDays }}</p><p class="sub">{{ xmasDays === 1 ? 'day' : 'days' }} to Christmas</p></div>
                </div>
              </template>

              <!-- 16. Quick links -->
              <template v-else-if="item.i === 'links'">
                <div v-if="!editing" class="links">
                  <a v-for="l in links" :key="l.url" :href="l.url" target="_blank" rel="noopener" class="link">{{ l.label }}</a>
                </div>
                <div v-else class="no-drag">
                  <textarea v-model="linksText" class="field area" rows="5" aria-label="Quick links, one per line: Label | https://…" />
                  <p class="foot tight">One per line: <code>Label | https://…</code></p>
                </div>
              </template>

              <!-- 17. Traffic -->
              <template v-else-if="item.i === 'traffic'">
                <div class="pair">
                  <div><p class="mid">{{ d('traffic').visitorsToday }}</p><p class="sub">visitors today</p></div>
                  <div><p class="mid">{{ d('traffic').visitors7 }}</p><p class="sub">in 7 days</p></div>
                </div>
                <template v-if="d('traffic').google !== undefined">
                  <!-- The part to watch: above the fold, the card scrolls inside. -->
                  <p class="label mt">Google AI vs search · 30 days</p>
                  <p v-if="!d('traffic').google" class="foot tight">Couldn’t load these just now.</p>
                  <table v-else class="gtable">
                    <thead><tr><th scope="col"><span class="sr-only">Source</span></th><th scope="col">Visits</th><th scope="col">Sign-ups</th><th scope="col">Orders</th></tr></thead>
                    <tbody>
                      <tr v-for="g in d('traffic').google" :key="g.source">
                        <th scope="row">{{ g.label }}</th>
                        <td class="num">{{ g.visits }}</td><td class="num">{{ g.signups }}</td><td class="num">{{ g.orders }}</td>
                      </tr>
                    </tbody>
                  </table>
                  <p v-if="d('traffic').google" class="foot small tight">Visitors who accepted cookies only. Sign-ups and orders: people who first came from it in the 30 days.</p>
                </template>
                <p class="label mt">Top pages · 7 days</p>
                <ul class="rows">
                  <li v-for="p in d('traffic').topPages" :key="p.path" class="row2"><span class="ellipsis">{{ p.path }}</span><span class="num">{{ p.views }}</span></li>
                </ul>
                <p class="label mt">Top sources · 7 days</p>
                <ul class="rows">
                  <li v-for="s in d('traffic').topSources" :key="s.source" class="row2"><span class="ellipsis">{{ s.source }}</span><span class="num">{{ s.visitors }}</span></li>
                </ul>
              </template>

              <!-- 18. Email -->
              <template v-else-if="item.i === 'email'">
                <div class="pair">
                  <div><p class="mid">{{ d('email').sent }}</p><p class="sub">sent</p></div>
                  <div><p class="mid">{{ d('email').delivered }}</p><p class="sub">delivered</p></div>
                </div>
                <p class="foot" :class="{ amber: d('email').bounced + d('email').complained > 0 }">{{ d('email').bounced }} bounced · {{ d('email').complained }} complaints</p>
              </template>

              <!-- 19. Print -->
              <template v-else-if="item.i === 'print'">
                <div class="trio">
                  <div><p class="mid">{{ d('print').inProduction }}</p><p class="sub">in production</p></div>
                  <div><p class="mid">{{ d('print').shipped }}</p><p class="sub">shipped</p></div>
                  <div :class="{ red: d('print').problems > 0 }"><p class="mid">{{ d('print').problems }}</p><p class="sub">problems</p></div>
                </div>
                <p v-if="d('print').environment === 'sandbox'" class="foot amber">Lulu sandbox — test orders only</p>
              </template>

              <!-- 21. Inbox (admins only) -->
              <InboxWidget v-else-if="item.i === 'inbox' && isAdmin" :send="send" :theme="theme" />

              <!-- 20. Google search -->
              <template v-else-if="item.i === 'search'">
                <p v-if="d('search').empty" class="body muted">{{ d('search').message }}</p>
                <template v-else>
                  <div class="quad">
                    <div v-for="m in searchMetrics" :key="m.key">
                      <p class="mid">{{ m.value }}</p>
                      <p class="sub">{{ m.label }}</p>
                      <p class="sub change">{{ m.change }}</p>
                    </div>
                  </div>
                  <SearchClicksChart :points="d('search').daily" />
                  <div class="split mt">
                    <div>
                      <p class="label">Top searches</p>
                      <ul class="rows">
                        <li v-for="q in d('search').topQueries" :key="q.query" class="row2"><span class="ellipsis">{{ q.query }}</span><span class="num">{{ q.clicks }}</span></li>
                        <li v-if="!d('search').topQueries.length" class="row2 muted">None yet</li>
                      </ul>
                    </div>
                    <div>
                      <p class="label">Top pages</p>
                      <ul class="rows">
                        <li v-for="p in d('search').topPages" :key="p.path" class="row2"><span class="ellipsis">{{ p.path }}</span><span class="num">{{ p.clicks }}</span></li>
                        <li v-if="!d('search').topPages.length" class="row2 muted">None yet</li>
                      </ul>
                    </div>
                  </div>
                  <p class="foot tight">Data up to {{ longDay(d('search').dataUpTo) }} · Google lags 2–3 days · vs the 28 days before</p>
                </template>
              </template>
            </div>
            <p v-if="srcOf(item.i)?.error && dataOf(item.i)" class="foot amber tight">Couldn't refresh — showing the last numbers</p>
          </section>
        </GridItem>
      </GridLayout>

      <footer v-if="!fatal" class="notes">
        <label class="chime">
          <input v-model="chime" type="checkbox" />
          Soft chime for new orders
        </label>
        <p v-for="n in todayData?.notes || []" :key="n">{{ n }}</p>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { GridLayout, GridItem } from 'grid-layout-plus'
import { supabase } from '../lib/supabase'
import RevenueChart from '../components/dashboard/RevenueChart.vue'
import SearchClicksChart from '../components/dashboard/SearchClicksChart.vue'
import InboxWidget from '../components/dashboard/InboxWidget.vue'
import {
  COLS, WIDGETS, WIDGET_BY_ID, DEFAULT_LAYOUTS, DEFAULT_LINKS,
  type Breakpoint, type Item, type Link,
} from '../components/dashboard/widgets'
import { daysUntilChristmas, daysUntilPrintCutoff, isChristmasDayUK, PRINT_CUTOFF_SHORT_LABEL } from '../lib/christmas'

/*
 * Dashboard for the desktop and the always-on desk phone. Widgets can be
 * moved, resized, hidden and added in edit mode; each screen size keeps its
 * own layout, saved per user on the server. Counts and amounts only: the
 * server never sends customer names or emails.
 */

type Task = { id: string; title: string; due: string | null }
type Source = { data: any; error: string; at: number }

const API_BASE = import.meta.env.VITE_API_BASE_URL as string
const STALE_MS = 6 * 60 * 1000 // the server refreshes every 2 minutes
const SHIFT_MS = 10 * 60 * 1000
const SHIFTS: [number, number][] = [[0, 0], [3, 2], [-2, 3], [2, -3], [-3, -2]]
const TZ = 'Europe/London'
const CHIME_KEY = 'tmys-today-chime'

const fatal = ref('')
const now = ref(Date.now())
const flash = ref(false)
const shift = ref<[number, number]>([0, 0])
const chime = ref(localStorage.getItem(CHIME_KEY) === '1')
const revenueMonthly = ref(false)
watch(chime, (on) => localStorage.setItem(CHIME_KEY, on ? '1' : '0'))

// ─── Screen size and layout ───────────────────────────────────────────────────

const widthBp = (): Breakpoint => (window.innerWidth >= 1024 ? 'desktop' : window.innerWidth >= 768 ? 'tablet' : 'phone')
const bp = ref<Breakpoint>(widthBp())
const saved = reactive<Partial<Record<Breakpoint, Item[]>>>({})
const layout = ref<Item[]>([])
const editing = ref(false)
const addOpen = ref(false)
const layoutNote = ref('')
const theme = ref<'dark' | 'light'>('dark')
const links = ref<Link[]>(DEFAULT_LINKS)
const linksText = ref('')
const isAdmin = ref(false) // from the layout reply; dashboard-only users never get the inbox

const christmasOver = () => daysUntilChristmas() === 0 && !isChristmasDayUK()
const copy = (items: Item[]) => items.map((x) => ({ ...x }))

function layoutFor(b: Breakpoint) {
  const items = copy(saved[b] || DEFAULT_LAYOUTS[b]).filter((x) => WIDGET_BY_ID[x.i] && (isAdmin.value || !WIDGET_BY_ID[x.i].adminOnly))
  // The countdown hides itself after Christmas Day.
  return christmasOver() ? items.filter((x) => x.i !== 'countdown') : items
}

const hiddenWidgets = computed(() => WIDGETS.filter((w) =>
  !layout.value.some((x) => x.i === w.id) && !(w.id === 'countdown' && christmasOver()) && (isAdmin.value || !w.adminOnly)))

function onResize() {
  const next = widthBp()
  if (next === bp.value) return
  if (editing.value) finishEditing()
  bp.value = next
  layout.value = layoutFor(next)
}

const clean = (items: Item[]) => items.map(({ i, x, y, w, h }) => ({ i, x, y, w, h }))

async function api(method: string, path: string, body?: unknown) {
  const res = await send(method, path, body)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(json.error || `Failed (${res.status})`), { status: res.status })
  return json
}

async function loadLayouts() {
  try {
    const json = await api('GET', '/admin/api/dashboard/layout')
    Object.assign(saved, json.layouts || {})
    isAdmin.value = json.admin === true
    if (json.settings) {
      theme.value = json.settings.theme === 'light' ? 'light' : 'dark'
      if (Array.isArray(json.settings.links)) links.value = json.settings.links
    }
    if (json.store === 'missing') layoutNote.value = 'Layouts can’t be saved yet — run server/sql/admin_dashboard_layouts.sql in Supabase.'
  } catch { /* defaults are fine */ }
  layout.value = layoutFor(bp.value)
}

function startEditing() {
  editing.value = true
  addOpen.value = false
  linksText.value = links.value.map((l) => `${l.label} | ${l.url}`).join('\n')
}

async function finishEditing() {
  editing.value = false
  addOpen.value = false
  const b = bp.value
  saved[b] = clean(layout.value)
  try {
    await api('PUT', '/admin/api/dashboard/layout', { breakpoint: b, layout: saved[b] })
    const parsed = parseLinks(linksText.value)
    if (parsed && JSON.stringify(parsed) !== JSON.stringify(links.value)) {
      links.value = parsed
      await saveSettings()
    } else if (!parsed) layoutNote.value = 'Quick links not changed: each line needs a label, a | and an https:// address.'
    if (parsed) layoutNote.value = ''
  } catch (err: any) {
    layoutNote.value = err.message || 'Layout not saved'
  }
}

function parseLinks(text: string): Link[] | null {
  const out: Link[] = []
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const [label, url] = line.split('|').map((s) => s.trim())
    if (!label || !/^https:\/\/\S+$/.test(url || '')) return null
    out.push({ label: label.slice(0, 40), url })
  }
  return out.length <= 20 ? out : null
}

async function saveSettings() {
  await api('PUT', '/admin/api/dashboard/layout', { breakpoint: 'settings', layout: { theme: theme.value, links: links.value } })
}

async function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
  try { await saveSettings() } catch (err: any) { layoutNote.value = err.message || 'Theme not saved' }
}

function hideWidget(id: string) {
  layout.value = layout.value.filter((x) => x.i !== id)
}

function addWidget(id: string) {
  const def = WIDGET_BY_ID[id]
  const cols = COLS[bp.value]
  const preset = DEFAULT_LAYOUTS.desktop.find((x) => x.i === id)
  const w = Math.min(cols, Math.max(def.minW, bp.value === 'desktop' ? preset?.w || 4 : Math.ceil(cols / 2)))
  const h = Math.max(def.minH, preset?.h || 4)
  const y = layout.value.reduce((m, x) => Math.max(m, x.y + x.h), 0)
  layout.value = [...layout.value, { i: id, x: 0, y, w, h }]
}

async function resetLayout() {
  const b = bp.value
  if (!window.confirm('Put this screen size back to the default layout?')) return
  try {
    await api('DELETE', `/admin/api/dashboard/layout?breakpoint=${b}`)
    delete saved[b]
    layout.value = layoutFor(b)
    links.value = DEFAULT_LINKS
    linksText.value = links.value.map((l) => `${l.label} | ${l.url}`).join('\n')
    await saveSettings()
    layoutNote.value = ''
  } catch (err: any) {
    layoutNote.value = err.message || 'Layout not reset'
  }
}

// Phone is always dark (the desk phone); desktop and tablet use the saved theme.
const effectiveTheme = computed(() => (bp.value === 'phone' ? 'dark' : theme.value))

// ─── Data: one summary request at a time, with backoff ──────────────────────
//
// The server builds every widget in shared layers (fast: 2 min, slow: 15 min)
// and never hits the database more often than that, however many tabs are
// open. This page asks for the whole summary once every 2 minutes. After a
// failure it waits longer each time (2, 4, 8, then 15 minutes, plus a little
// random spread) and honours Retry-After. Only one request runs at a time.
// Hidden tabs ask for nothing; coming back asks once, if the last answer is
// more than a minute old. A 401 is retried once with a refreshed sign-in.

const POLL_MS = 2 * 60 * 1000
const MIN_GAP_MS = 60 * 1000
const MAX_WAIT_MS = 15 * 60 * 1000

const sources = reactive<Record<string, Source>>({})
const offline = ref(false)
let pollTimer = 0
let inFlight = false
let failures = 0
let lastAskedAt = 0

// A session check that never hangs: after sleep or a hidden tab the auth lock
// can stall, and a stalled check would silently stop every refresh.
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error('Offline')), ms))])
}

async function headers(fresh = false) {
  const check: Promise<{ data: { session: { access_token: string } | null } }> = fresh ? supabase.auth.refreshSession() : supabase.auth.getSession()
  const { data: { session } } = await withTimeout(check, 10_000)
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }
}

async function send(method: string, path: string, body?: unknown) {
  const once = async (fresh: boolean) => fetch(`${API_BASE}${path}`, {
    method, headers: await headers(fresh), cache: 'no-store', body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  })
  const res = await once(false)
  return res.status === 401 ? once(true) : res
}

function plan(ms: number) {
  clearTimeout(pollTimer)
  if (fatal.value || document.hidden) return
  pollTimer = window.setTimeout(() => refresh(), Math.max(MIN_GAP_MS, ms))
}

function backoffMs(retryAfterS: number) {
  const step = Math.min(MAX_WAIT_MS, POLL_MS * 2 ** Math.max(0, failures - 1))
  const jitter = step * 0.15 * Math.random()
  return Math.min(MAX_WAIT_MS, Math.max(step + jitter, retryAfterS * 1000))
}

async function refresh() {
  if (inFlight || fatal.value || document.hidden) return
  inFlight = true
  lastAskedAt = Date.now()
  let retryAfter = 0
  try {
    const res = await send('GET', '/admin/api/dashboard/summary')
    retryAfter = Number(res.headers.get('Retry-After')) || 0
    const json = await res.json().catch(() => ({}))
    if (res.status === 401 || res.status === 403) {
      fatal.value = res.status === 401 ? 'Please sign in again.' : 'This account isn’t allowed to see the dashboard.'
      clearTimeout(pollTimer)
      return
    }
    if (!res.ok) throw new Error(json.error || `Failed (${res.status})`)
    const before = sources.today?.data
    for (const [name, w] of Object.entries<any>(json.widgets || {})) {
      if (!sources[name]) sources[name] = { data: null, error: '', at: 0 }
      const src = sources[name]
      if (w.data) src.data = w.data
      src.at = w.at ? new Date(w.at).getTime() : src.at
      src.error = w.error || (!w.data ? 'Not loaded yet' : '')
    }
    const after = sources.today?.data
    if (before && after && before.today === after.today && after.revenue.today.orders > before.revenue.today.orders) newOrder()
    offline.value = !!json.degraded
    failures = json.degraded ? failures + 1 : 0
  } catch (err: any) {
    failures++
    offline.value = true
    const msg = err?.message || ''
    const shown = (msg === 'Failed to fetch' || err?.name === 'TimeoutError' || err?.name === 'AbortError' || msg === 'Offline') ? 'Offline' : (msg || 'Could not load')
    for (const src of Object.values(sources)) src.error = shown
  } finally {
    inFlight = false
    plan(failures ? backoffMs(retryAfter) : POLL_MS)
  }
}

function stopAll() {
  clearTimeout(pollTimer)
}

const srcOf = (id: string) => { const e = WIDGET_BY_ID[id]?.endpoint; return e ? sources[e] : undefined }
const dataOf = (id: string) => srcOf(id)?.data
const d = (endpoint: string) => sources[endpoint]?.data
const todayData = computed(() => sources.today?.data)
const todayAt = computed(() => (sources.today?.at ? new Date(sources.today.at).toISOString() : undefined))

function titleFor(id: string) {
  if (id === 'conversion' && todayData.value) return `Conversion · last ${todayData.value.conversion.days} days`
  return WIDGET_BY_ID[id].title
}

// ─── Formatting (UK time) ─────────────────────────────────────────────────────

const dateLabel = computed(() =>
  new Date(now.value).toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }))
const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
const ukDay = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ })

function whenLabel(iso: string) {
  const dt = new Date(iso)
  const time = timeLabel(iso)
  const today = ukDay(new Date(now.value))
  if (ukDay(dt) === today) return `Today ${time}`
  const tomorrow = ukDay(new Date(now.value + 864e5))
  if (ukDay(dt) === tomorrow) return `Tomorrow ${time}`
  return `${dt.toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })} ${time}`
}

function dueLabel(due: string) {
  const today = sources.tasks?.data?.today
  const label = new Date(`${due}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
  if (due === today) return 'Due today'
  if (today && due < today) return `Overdue · ${label}`
  return label
}

function ago(iso: string) {
  const m = Math.round((now.value - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'just now'
  if (m < 90) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 36) return `${h} hours ago`
  return `${Math.round(h / 24)} days ago`
}

const statusWord = (s: string) => ({ ok: 'OK', amber: 'LATE', red: 'NOT RUNNING', unknown: '—' } as Record<string, string>)[s] || s

function gbp(n: number) {
  const whole = Number.isInteger(n) || n >= 1000
  return '£' + n.toLocaleString('en-GB', whole ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const barWidth = (v: number, max: number) => `${max > 0 ? Math.max(2, (v / max) * 100) : 0}%`

const isStale = computed(() => !!todayAt.value && now.value - new Date(todayAt.value).getTime() > STALE_MS)
// Google search: four figures with their change on the previous 28 days.
// Position is "lower is better", so its arrow reads the other way round.
const searchMetrics = computed(() => {
  const s = d('search')
  if (!s?.current) return []
  const ch = (v: number | null, lowerIsBetter = false) => {
    if (v === null || v === undefined) return 'new'
    if (v === 0) return 'no change'
    const better = lowerIsBetter ? v < 0 : v > 0
    return `${v > 0 ? '▲' : '▼'} ${Math.abs(v)}% ${better ? 'better' : 'worse'}`
  }
  return [
    { key: 'clicks', label: 'clicks', value: s.current.clicks.toLocaleString('en-GB'), change: ch(s.change.clicks) },
    { key: 'impr', label: 'impressions', value: s.current.impressions.toLocaleString('en-GB'), change: ch(s.change.impressions) },
    { key: 'ctr', label: 'click rate', value: `${s.current.ctr}%`, change: ch(s.change.ctr) },
    { key: 'pos', label: 'avg position', value: String(s.current.position), change: ch(s.change.position, true) },
  ]
})
const longDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long' })

const cronRed = computed(() => !!d('cron')?.jobs?.some((j: any) => j.status === 'red'))

const monthChange = computed(() => {
  const t = todayData.value
  if (!t) return null
  const a = t.revenue.month.gross
  const b = t.revenue.lastMonthToDate.gross
  if (!b) return null
  return { up: a >= b, percent: Math.round(Math.abs((a - b) / b) * 100) }
})

const printDays = computed(() => { void now.value; return daysUntilPrintCutoff() })
const xmasDays = computed(() => { void now.value; return daysUntilChristmas() })

// ─── New-order flash and chime ────────────────────────────────────────────────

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

const doneIds = ref(new Set<string>())
const doneTasks = new Map<string, Task>()
const busyIds = ref(new Set<string>())
const newTitle = ref('')
const newDue = ref('')
const adding = ref(false)
const taskError = ref('')
const undoTimers = new Map<string, number>()

const openTasks = (): Task[] => sources.tasks?.data?.tasks || []
const setOpenTasks = (list: Task[]) => { if (sources.tasks?.data) sources.tasks.data = { ...sources.tasks.data, tasks: list } }

const shownTasks = computed(() => {
  const open = openTasks()
  const extra = [...doneTasks.values()].filter((t) => doneIds.value.has(t.id) && !open.some((o) => o.id === t.id))
  return [...open, ...extra].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
})

function setBusy(id: string, on: boolean) {
  const s = new Set(busyIds.value)
  on ? s.add(id) : s.delete(id)
  busyIds.value = s
}

async function taskCall(method: string, path: string, body?: unknown) {
  taskError.value = ''
  return api(method, `/admin/api/tasks${path}`, body)
}

async function tick(t: Task) {
  setBusy(t.id, true)
  try {
    await taskCall('PATCH', `/${t.id}`, { done: true })
    doneTasks.set(t.id, t)
    doneIds.value = new Set(doneIds.value).add(t.id)
    setOpenTasks(openTasks().filter((x) => x.id !== t.id))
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
    await refresh()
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
    setOpenTasks(openTasks().filter((x) => x.id !== t.id))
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
    setOpenTasks([...openTasks(), task])
    newTitle.value = ''
    newDue.value = ''
  } catch (err: any) {
    taskError.value = err.message || 'Could not add it'
  } finally { adding.value = false }
}

// ─── Always-on screen: pause when hidden, wake lock, burn-in shift, install ──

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
  } catch { /* not supported, or refused */ }
}

function onVisibility() {
  if (document.hidden) {
    stopAll()
  } else {
    now.value = Date.now()
    // Back on screen: ask once if the last answer is over a minute old.
    if (Date.now() - lastAskedAt > MIN_GAP_MS) refresh()
    else plan(POLL_MS - (Date.now() - lastAskedAt))
    keepAwake()
  }
}

const added: Element[] = []
let oldTheme: string | null = null
let oldTitle = ''

function addHead(tag: string, attrs: Record<string, string>) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  document.head.appendChild(el)
  added.push(el)
}

watch(effectiveTheme, (t) => {
  document.documentElement.classList.toggle('today-light', t === 'light')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#faf7f4' : '#141210')
})

onMounted(async () => {
  oldTitle = document.title
  document.title = 'Today · Tell Me Your Story'
  oldTheme = document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? null
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#141210')
  addHead('link', { rel: 'manifest', href: '/admin-today.webmanifest' })
  addHead('meta', { name: 'mobile-web-app-capable', content: 'yes' })
  addHead('meta', { name: 'apple-mobile-web-app-capable', content: 'yes' })
  addHead('meta', { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' })
  document.documentElement.classList.add('today-dark')

  window.addEventListener('resize', onResize)
  document.addEventListener('visibilitychange', onVisibility)
  keepAwake()
  clockTimer = window.setInterval(() => { now.value = Date.now() }, 15 * 1000)
  shiftTimer = window.setInterval(() => {
    shiftIndex = (shiftIndex + 1) % SHIFTS.length
    shift.value = SHIFTS[shiftIndex]
  }, SHIFT_MS)

  await loadLayouts()
  refresh()
})

onUnmounted(() => {
  stopAll()
  clearInterval(clockTimer)
  clearInterval(shiftTimer)
  undoTimers.forEach((id) => clearTimeout(id))
  window.removeEventListener('resize', onResize)
  document.removeEventListener('visibilitychange', onVisibility)
  wakeLock?.release().catch(() => {})
  wakeLock = null
  audio?.close().catch(() => {})
  added.splice(0).forEach((el) => el.remove())
  if (oldTheme !== null) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oldTheme)
  document.title = oldTitle
  document.documentElement.classList.remove('today-dark', 'today-light')
})
</script>

<style scoped>
.today {
  --bg: #141210;
  --card: #1f1b18;
  --line: #2e2823;
  --ink: #f5efe6;
  --muted: #a89c8d;
  --accent: #c4a882;
  --amber: #f2b33d;
  --red: #ff6b5e;
  --green: #8fcf9b;
  min-height: 100vh;
  background: var(--bg);
  color: var(--ink);
  font-family: 'DM Sans', system-ui, sans-serif;
  transition: transform 2s ease;
  overflow-x: hidden;
}
.today.theme-light:not(.bp-phone) {
  --bg: #faf7f4;
  --card: #ffffff;
  --line: #e8e0d6;
  --ink: #2a211a;
  --muted: #76695c;
  --accent: #7c5c3b;
  --amber: #a86400;
  --red: #c4302b;
  --green: #2f7a45;
}
.wrap { max-width: 1600px; margin: 0 auto; padding: 18px 14px 40px; }
.bp-phone .wrap { max-width: 560px; }

.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; margin-bottom: 8px; }
.date { font-size: 24px; font-weight: 700; line-height: 1.2; }
.updated { margin-top: 2px; font-size: 16px; color: var(--muted); }
.updated.stale, .offline { color: var(--amber); }
.controls { display: flex; gap: 8px; flex-wrap: wrap; }
.btn {
  min-height: 44px; padding: 0 16px; border-radius: 12px; font-size: 15px; font-weight: 600;
  background: transparent; color: var(--ink); border: 1px solid var(--line);
}
.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--bg); }
.note { font-size: 15px; margin: 4px 0 8px; }
.add-panel { background: var(--card); border: 1px dashed var(--accent); border-radius: 14px; padding: 12px 14px; margin-bottom: 8px; }
.add-list { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }

.card {
  height: 100%; display: flex; flex-direction: column;
  background: var(--card); border: 1px solid var(--line); border-radius: 18px;
  padding: 14px 18px; overflow: hidden;
}
.card.solo { height: auto; margin-top: 8px; }
.editing .card { border-style: dashed; cursor: move; }
.card-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.card-body { flex: 1; min-height: 0; overflow: auto; }
.card.flash { animation: flash 2.4s ease-out 1; }
@keyframes flash {
  0%, 30% { background: color-mix(in srgb, var(--amber) 22%, var(--card)); border-color: var(--amber); }
  100% { background: var(--card); border-color: var(--line); }
}
.card.alert { border-color: var(--red); border-style: solid; }
.hide-btn { width: 36px; height: 36px; border-radius: 10px; border: 1px solid var(--line); background: transparent; color: var(--ink); font-size: 22px; line-height: 1; }

.label { font-size: 15px; font-weight: 500; color: var(--muted); letter-spacing: 0.01em; }
.label.mt { margin-top: 12px; }
.big { font-size: 52px; font-weight: 700; line-height: 1.05; margin-top: 4px; font-variant-numeric: tabular-nums; }
.mid { font-size: 38px; font-weight: 700; line-height: 1.1; margin-top: 4px; font-variant-numeric: tabular-nums; }
.sub { font-size: 16px; opacity: 0.85; margin-top: 2px; }
.foot { font-size: 15px; color: var(--muted); margin-top: 10px; }
.foot.tight { margin-top: 2px; }
.foot.small { font-size: 13px; }
.body { font-size: 16px; margin-top: 6px; }
.muted { color: var(--muted); }
.amber { color: var(--amber) !important; }
.red, .red .sub { color: var(--red); opacity: 1; font-weight: 700; }
.num { font-variant-numeric: tabular-nums; font-weight: 700; }
.nowrap { white-space: nowrap; }
.ellipsis { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pair.bottom { align-items: end; }
.trio { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 4px; }
.quad { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 8px; }
.sub.change { font-size: 13px; font-weight: 400; margin-top: 2px; }
.split { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.trio .sub { font-size: 15px; }

.change { font-size: 20px; font-weight: 700; vertical-align: middle; margin-left: 6px; }
.change.up { color: var(--green); }
.change.down { color: var(--amber); }
.change-label { font-size: 15px; color: var(--muted); margin-top: 2px; }

.rows li { display: grid; gap: 10px; align-items: baseline; padding: 7px 0; border-top: 1px solid var(--line); font-size: 16px; }
.rows li:first-child { border-top: 0; }
.row2 { grid-template-columns: 1fr auto; }
.row3 { grid-template-columns: auto 1fr auto; }

.gtable { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 16px; }
.gtable th, .gtable td { padding: 7px 0 7px 8px; text-align: right; border-top: 1px solid var(--line); }
.gtable thead th { border-top: 0; font-size: 13px; font-weight: 500; color: var(--muted); }
.gtable th[scope='row'], .gtable thead th:first-child { padding-left: 0; text-align: left; font-weight: 400; white-space: nowrap; }

.bars { margin-top: 6px; }
.bars li { margin-top: 10px; }
.bar-line { display: flex; justify-content: space-between; gap: 10px; font-size: 15px; }
.bar-track { height: 10px; margin-top: 4px; border-radius: 4px; background: color-mix(in srgb, var(--line) 70%, transparent); }
.bar-fill { height: 100%; border-radius: 4px; background: var(--accent); }

.status { display: inline-block; min-width: 3.2em; font-size: 12px; font-weight: 700; padding: 2px 6px; border-radius: 6px; margin-right: 6px; border: 1px solid currentColor; text-align: center; }
.status.ok { color: var(--green); }
.status.amber { color: var(--amber); }
.status.red { color: var(--red); }
.status.unknown { color: var(--muted); }

.toggle { display: inline-flex; border: 1px solid var(--line); border-radius: 10px; overflow: hidden; margin: 6px 0 8px; }
.toggle button { min-height: 36px; padding: 0 12px; background: transparent; border: 0; color: var(--muted); font-size: 14px; font-weight: 600; }
.toggle button.on { background: var(--accent); color: var(--bg); }

.links { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.link { padding: 8px 12px; border-radius: 10px; border: 1px solid var(--line); color: var(--ink); text-decoration: none; font-size: 15px; font-weight: 600; }
.link:hover { border-color: var(--accent); }

.tasks { margin-top: 4px; }
.task { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-top: 1px solid var(--line); }
.task:first-child { border-top: 0; }
.task.done .task-title { text-decoration: line-through; color: var(--muted); }
.tick { flex: none; width: 48px; height: 48px; border-radius: 999px; border: 2px solid var(--muted); background: transparent; color: var(--ink); font-size: 22px; }
.task.done .tick { border-color: var(--green); color: var(--green); }
.task-text { flex: 1; min-width: 0; }
.task-title { font-size: 17px; line-height: 1.3; overflow-wrap: anywhere; }
.task-due { font-size: 15px; color: var(--muted); margin-top: 2px; }
.del { flex: none; width: 48px; height: 48px; border-radius: 12px; background: transparent; border: 0; color: var(--muted); font-size: 28px; line-height: 1; }

.add { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.field {
  flex: 1 1 100%; min-width: 0; height: 48px; padding: 0 14px; border-radius: 12px;
  background: var(--bg); border: 1px solid var(--line); color: var(--ink); font-size: 16px;
}
.field.area { height: auto; padding: 10px 14px; width: 100%; font-family: inherit; resize: vertical; margin-top: 6px; }
.field::placeholder { color: var(--muted); }
.date-field { flex: 1 1 0; color-scheme: dark; }
.theme-light:not(.bp-phone) .date-field { color-scheme: light; }
.add-btn { flex: none; height: 48px; padding: 0 22px; border-radius: 12px; border: 0; background: var(--ink); color: var(--bg); font-size: 16px; font-weight: 700; }
.add-btn:disabled { opacity: 0.4; }

.notes { font-size: 15px; color: var(--muted); margin-top: 18px; }
.notes p { margin-top: 8px; }
.chime { display: flex; align-items: center; gap: 10px; min-height: 48px; font-size: 16px; }
.chime input { width: 22px; height: 22px; accent-color: var(--accent); }

button:focus-visible, input:focus-visible, a:focus-visible, textarea:focus-visible { outline: 3px solid var(--amber); outline-offset: 2px; }

/* Grid library: placeholder and resize handle in our colours. */
.today :deep(.vgl-layout) { --vgl-placeholder-bg: var(--accent); --vgl-placeholder-opacity: 25%; --vgl-resizer-border-color: var(--accent); --vgl-resizer-size: 18px; }
</style>

<style>
/* Page background behind the shifted layout, while the dashboard is open. */
html.today-dark, html.today-dark body { background: #141210; }
html.today-dark.today-light, html.today-dark.today-light body { background: #faf7f4; }
</style>
