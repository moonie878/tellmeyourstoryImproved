/*
 * widgets.js — data for the widget dashboard (/admin/today).
 *
 * One route per widget under /admin/api/widgets/<name>, each with its own
 * server-side cache, plus the saved layouts (/admin/api/dashboard/layout).
 * Access is the same as the phone dashboard: ADMIN_USER_IDS or
 * DASHBOARD_USER_IDS (requireDashboard in today.js). The original
 * /admin/api/today route stays as it is.
 *
 * Privacy: counts, amounts, times and product labels only. Emails are used
 * on the server to match buyers to accounts and are never returned. Paths
 * from PostHog have tokens and ids replaced with ":id".
 *
 * External keys are read from Render env vars and never sent to the browser.
 * A missing or refused key makes the widget say "Not connected" instead of
 * failing.
 *
 * Tables: server/sql/admin_dashboard_layouts.sql, server/sql/admin_cron_runs.sql
 */

const {
  requireDashboard, ukWindows, buildToday, ukDate, ukMidnight, ymd,
  selectAll, selectIn, pounds, pct, listOpenTasks, PRODUCT_LABELS,
} = require('./today')
const { MAX_ATTEMPTS } = require('./giftDelivery')

const MIN = 60 * 1000

// ─── Small helpers ────────────────────────────────────────────────────────────

/** Caches a loader's result for `ms`. A failure is not cached. */
function cacheFor(ms, load) {
  let hit = null
  let pending = null
  return async (...args) => {
    if (hit && Date.now() - hit.at < ms) return hit.data
    if (!pending) {
      pending = load(...args)
        .then((data) => { hit = { at: Date.now(), data }; return data })
        .finally(() => { pending = null })
    }
    return pending
  }
}

const notConnected = (message) => ({ connected: false, message })

/** Replaces token-like or id-like path segments, so no link token is ever shown. */
function cleanPath(path) {
  const p = String(path || '/').split(/[?#]/)[0] || '/'
  return p.split('/').map((seg) =>
    /^[0-9a-f-]{16,}$/i.test(seg) || /^[A-Za-z0-9_-]{20,}$/.test(seg) || /\d{5,}/.test(seg) ? ':id' : seg,
  ).join('/') || '/'
}

const lower = (e) => (e || '').trim().toLowerCase()

// ─── Shared data (cached, so several widgets can use one read) ───────────────

function makeData({ supabaseAdmin, listAllUsers, testEmails }) {
  const tests = new Set([...testEmails].map(lower))
  const isTest = (email) => !!email && tests.has(lower(email))

  const purchases = cacheFor(MIN, () => selectAll(() => supabaseAdmin.from('purchases')
    .select('paid_at, product, product_key, amount_minor, discount_minor, user_id, email, stripe_session_id, discount_pct:raw->>discountPercent')
    .eq('status', 'paid').eq('is_test', false)
    .order('paid_at', { ascending: false })))

  const users = cacheFor(MIN, async () => (await listAllUsers()).filter((u) => !isTest(u.email)))

  const gifts = cacheFor(MIN, () => selectAll(() => supabaseAdmin.from('gift_purchases')
    .select('stripe_session_id, product_key, buyer_email, deliver_at, delivered_at, delivery_attempts')
    .order('stripe_session_id')))

  /**
   * Paid orders with every identity that can tie them to a person: the account
   * id, the checkout email and, for a gift, the buyer email on the gift. Test
   * gifts have no paid row, so they never count. Same rule as Conversion.
   */
  async function paidOrders() {
    const [p, g] = await Promise.all([purchases(), gifts()])
    const giftBuyer = new Map(g.map((r) => [r.stripe_session_id, lower(r.buyer_email)]))
    return p.map((r) => ({
      ...r,
      emails: [lower(r.email), giftBuyer.get(r.stripe_session_id) || ''].filter(Boolean),
    }))
  }

  async function payers() {
    const orders = await paidOrders()
    return {
      ids: new Set(orders.map((r) => r.user_id).filter(Boolean)),
      emails: new Set(orders.flatMap((r) => r.emails)),
    }
  }
  const hasPaid = (u, who) => who.ids.has(u.id) || who.emails.has(lower(u.email))

  return { purchases, users, gifts, paidOrders, payers, hasPaid, isTest }
}

// ─── Widgets ──────────────────────────────────────────────────────────────────

function makeWidgets(ctx) {
  const { supabaseAdmin, listAllUsers, testEmails, stripe, giftProducts, data, env } = ctx

  // 1–5, 7: the existing numbers, unchanged.
  const today = cacheFor(MIN, () => buildToday({ supabaseAdmin, listAllUsers, testEmails: new Set([...testEmails].map(lower)) }))

  // 8: revenue by UK day (30 days) and by month (12 months).
  const revenue = cacheFor(10 * MIN, async () => {
    const rows = await data.purchases()
    const t = ukDate(new Date())
    const daily = []
    for (let i = 29; i >= 0; i--) {
      const from = ukMidnight(t.y, t.m, t.d - i)
      const to = ukMidnight(t.y, t.m, t.d - i + 1)
      const list = rows.filter((r) => { const at = new Date(r.paid_at); return at >= from && at < to })
      daily.push({ key: ymd(ukDate(from)), gross: pounds(list.reduce((s, r) => s + r.amount_minor, 0)), orders: list.length })
    }
    const monthly = []
    for (let i = 11; i >= 0; i--) {
      const from = ukMidnight(t.y, t.m - i, 1)
      const to = ukMidnight(t.y, t.m - i + 1, 1)
      const list = rows.filter((r) => { const at = new Date(r.paid_at); return at >= from && at < to })
      const d = ukDate(from)
      monthly.push({ key: `${d.y}-${String(d.m).padStart(2, '0')}`, gross: pounds(list.reduce((s, r) => s + r.amount_minor, 0)), orders: list.length })
    }
    return { daily, monthly }
  })

  // 9: this month's revenue by product.
  const productMix = cacheFor(10 * MIN, async () => {
    const w = ukWindows(new Date())
    const by = new Map()
    for (const r of await data.purchases()) {
      if (new Date(r.paid_at) < w.month) continue
      const label = PRODUCT_LABELS[r.product] || 'Other'
      const e = by.get(label) || { product: label, gross_minor: 0, orders: 0 }
      e.gross_minor += r.amount_minor; e.orders += 1
      by.set(label, e)
    }
    const items = [...by.values()].sort((a, b) => b.gross_minor - a.gross_minor)
      .map((e) => ({ product: e.product, gross: pounds(e.gross_minor), orders: e.orders }))
    return { items, total: pounds(items.reduce((s, e) => s + Math.round(e.gross * 100), 0)) }
  })

  /** Non-empty answers per project, for a set of projects. */
  async function answerCounts(projectIds) {
    const rows = await selectIn(supabaseAdmin, 'story_answers', 'project_id, answer', 'project_id', projectIds)
    const n = new Map()
    for (const a of rows) if (a.answer && a.answer.trim()) n.set(a.project_id, (n.get(a.project_id) || 0) + 1)
    return n
  }

  // 10: 30-day funnel.
  const funnel = cacheFor(30 * MIN, async () => {
    const since = new Date(Date.now() - 30 * 864e5)
    const cohort = (await data.users()).filter((u) => new Date(u.created_at) >= since)
    const projects = await selectIn(supabaseAdmin, 'story_projects', 'id, user_id', 'user_id', cohort.map((u) => u.id))
    const perProject = await answerCounts(projects.map((p) => p.id))
    const perUser = new Map()
    for (const p of projects) perUser.set(p.user_id, (perUser.get(p.user_id) || 0) + (perProject.get(p.id) || 0))
    const who = await data.payers()
    const steps = [
      { label: 'Signed up', count: cohort.length },
      { label: 'First answer', count: cohort.filter((u) => (perUser.get(u.id) || 0) >= 1).length },
      { label: '5+ answers', count: cohort.filter((u) => (perUser.get(u.id) || 0) >= 5).length },
      { label: 'Paid', count: cohort.filter((u) => data.hasPaid(u, who)).length },
    ]
    // The answer steps are nested; "Paid" is not (gift buyers often pay
    // without answering), so it is shown against sign-ups instead.
    return {
      days: 30,
      steps: steps.map((s, i) => ({
        ...s,
        ofPrevious: i === 1 || i === 2 ? pct(s.count, steps[i - 1].count) : null,
        ofSignups: pct(s.count, steps[0].count),
      })),
    }
  })

  // 11: story health.
  const storyHealth = cacheFor(30 * MIN, async () => {
    const users = await data.users()
    const real = new Set(users.map((u) => u.id))
    const projects = (await selectAll(() => supabaseAdmin.from('story_projects').select('id, user_id').order('id')))
      .filter((p) => real.has(p.user_id))
    const ids = new Set(projects.map((p) => p.id))
    const since = new Date(Date.now() - 60 * 864e5).toISOString()
    const recent = await selectAll(() => supabaseAdmin.from('story_answers')
      .select('project_id, section_id, answer, updated_at').gte('updated_at', since)
      .order('project_id').order('section_id'))
    const latest = new Map()
    for (const a of recent) {
      if (!ids.has(a.project_id) || !a.answer || !a.answer.trim()) continue
      if (!latest.has(a.project_id) || a.updated_at > latest.get(a.project_id)) latest.set(a.project_id, a.updated_at)
    }
    const cut = Date.now() - 14 * 864e5
    let active = 0; let quiet = 0
    for (const at of latest.values()) new Date(at).getTime() >= cut ? active++ : quiet++
    return { active, quiet, total: projects.length }
  })

  // 12: the next scheduled gifts (time and tier only).
  const nextGifts = cacheFor(5 * MIN, async () => {
    const now = Date.now()
    const waiting = (await data.gifts())
      .filter((g) => g.deliver_at && !g.delivered_at && (g.delivery_attempts || 0) < MAX_ATTEMPTS && new Date(g.deliver_at).getTime() > now)
      .sort((a, b) => a.deliver_at.localeCompare(b.deliver_at))
    return {
      next: waiting.slice(0, 5).map((g) => ({ when: g.deliver_at, tier: giftProducts[g.product_key]?.label || 'Gift' })),
      due24h: waiting.filter((g) => new Date(g.deliver_at).getTime() <= now + 24 * 3600 * 1000).length,
      total: waiting.length,
    }
  })

  // 13: cron health, from the heartbeats the two jobs write.
  const cronHealth = cacheFor(MIN, async () => {
    const { data: rows, error } = await supabaseAdmin.from('admin_cron_runs').select('job, last_ok_at, last_run_at, last_error')
    if (error) return notConnected('Run server/sql/admin_cron_runs.sql in Supabase')
    const now = Date.now()
    const jobs = [
      { job: 'gift-deliveries', label: 'Gift delivery', every: 'every 10 minutes', redAfterMin: 30 },
      { job: 'storyteller-prompts', label: 'Storyteller prompts', every: 'daily', amberAfterMin: 26 * 60 },
    ].map((j) => {
      const r = (rows || []).find((x) => x.job === j.job)
      const okAge = r?.last_ok_at ? (now - new Date(r.last_ok_at).getTime()) / MIN : null
      let status = 'ok'
      if (okAge === null) status = 'unknown'
      else if (j.redAfterMin && okAge > j.redAfterMin) status = 'red'
      else if (j.amberAfterMin && okAge > j.amberAfterMin) status = 'amber'
      const lastRunFailed = !!(r?.last_run_at && (!r.last_ok_at || r.last_run_at > r.last_ok_at) && r.last_error)
      if (lastRunFailed && status === 'ok') status = 'amber'
      return { job: j.job, label: j.label, every: j.every, lastOk: r?.last_ok_at || null, lastRun: r?.last_run_at || null, lastRunFailed, status }
    })
    return { connected: true, jobs }
  })

  // 14: discounts and refunds this month.
  const discounts = cacheFor(30 * MIN, async () => {
    const w = ukWindows(new Date())
    let orders = 0; let given = 0
    for (const r of await data.purchases()) {
      if (new Date(r.paid_at) < w.month) continue
      // Gift discounts come off the price before checkout, so Stripe records £0
      // discount: work it out from the gift's list price instead.
      const listPrice = r.product === 'gift' ? giftProducts[r.product_key]?.amount : null
      const giftOff = listPrice && Number(r.discount_pct) > 0 ? Math.max(0, listPrice - r.amount_minor) : 0
      const off = (r.discount_minor || 0) + giftOff
      if (off > 0) { orders++; given += off }
    }
    let refunds = { count: 0, amount: 0, connected: true }
    try {
      let count = 0; let amount = 0
      for await (const rf of stripe.refunds.list({ created: { gte: Math.floor(w.month.getTime() / 1000) }, limit: 100 })) {
        if (rf.status === 'succeeded' || rf.status === 'pending') { count++; amount += rf.amount }
      }
      refunds = { count, amount: pounds(amount), connected: true }
    } catch (err) {
      console.error('[widgets] Stripe refunds:', err.message)
      refunds = { count: 0, amount: 0, connected: false }
    }
    return { orders, given: pounds(given), refunds }
  })

  // 22: lifetime conversion.
  const lifetime = cacheFor(10 * MIN, async () => {
    const [orders, users, who, everyone] = await Promise.all([data.paidOrders(), data.users(), data.payers(), listAllUsers()])
    const paying = users.filter((u) => data.hasPaid(u, who))
    const payingIds = new Set(paying.map((u) => u.id))
    const payingEmails = new Set(paying.map((u) => lower(u.email)).filter(Boolean))
    const ordersByPaying = orders.filter((r) => payingIds.has(r.user_id) || r.emails.some((e) => payingEmails.has(e))).length
    // Orders tied to more than one paying account (signed in as one, paid with
    // another account's email). They make "orders per customer" dip below 1.
    const idByEmail = new Map(paying.map((u) => [lower(u.email), u.id]))
    const sharedOrders = orders.filter((r) => {
      const ids = new Set()
      if (payingIds.has(r.user_id)) ids.add(r.user_id)
      for (const e of r.emails) if (idByEmail.has(e)) ids.add(idByEmail.get(e))
      return ids.size > 1
    }).length
    // People who paid with no account at all (excluded test accounts count as
    // accounts here), counted once each by their checkout email.
    const allIds = new Set(everyone.map((u) => u.id))
    const allEmails = new Set(everyone.map((u) => lower(u.email)).filter(Boolean))
    const noAccount = new Map() // email -> bought a gift
    for (const r of orders) {
      if ((r.user_id && allIds.has(r.user_id)) || r.emails.some((e) => allEmails.has(e)) || !r.emails.length) continue
      const e = r.emails[r.emails.length - 1]
      noAccount.set(e, noAccount.get(e) || r.product === 'gift')
    }
    const p = orders
    return {
      signups: users.length,
      paying: paying.length,
      percent: pct(paying.length, users.length),
      orders: p.length,
      revenue: pounds(p.reduce((s, r) => s + r.amount_minor, 0)),
      ordersPerPaying: paying.length ? Math.round((ordersByPaying / paying.length) * 10) / 10 : 0,
      sharedOrders,
      noAccount: { buyers: noAccount.size, gifts: [...noAccount.values()].filter(Boolean).length },
    }
  })

  // 17: website traffic from PostHog.
  const traffic = cacheFor(10 * MIN, async () => {
    const key = env.POSTHOG_PERSONAL_API_KEY
    const project = env.POSTHOG_PROJECT_ID
    const missing = [!key && 'POSTHOG_PERSONAL_API_KEY', !project && 'POSTHOG_PROJECT_ID', !(env.POSTHOG_API_HOST || env.POSTHOG_HOST) && 'POSTHOG_HOST'].filter(Boolean)
    if (missing.length) return notConnected(`Not connected — add ${missing.join(' and ')} on Render`)
    // The capture host (eu.i.posthog.com) is not the API host (eu.posthog.com).
    const host = (env.POSTHOG_API_HOST || env.POSTHOG_HOST).replace(/\/+$/, '').replace('://eu.i.posthog.com', '://eu.posthog.com').replace('://us.i.posthog.com', '://us.posthog.com')
    const query = async (sql) => {
      const r = await fetch(`${host}/api/projects/${encodeURIComponent(project)}/query/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: { kind: 'HogQLQuery', query: sql } }),
      })
      if (r.status === 401 || r.status === 403) { const e = new Error('refused'); e.refused = true; throw e }
      if (!r.ok) throw new Error(`PostHog ${r.status}`)
      return (await r.json()).results || []
    }
    const w = ukWindows(new Date())
    const todayS = Math.floor(w.today.getTime() / 1000)
    const weekS = Math.floor((Date.now() - 7 * 864e5) / 1000)
    try {
      const [counts, pages, sources] = await Promise.all([
        query(`select count(distinct if(timestamp >= fromUnixTimestamp(${todayS}), person_id, null)), count(distinct person_id)
               from events where event = '$pageview' and timestamp >= fromUnixTimestamp(${weekS})`),
        query(`select properties.$pathname as path, count() as views from events
               where event = '$pageview' and timestamp >= fromUnixTimestamp(${weekS})
               group by path order by views desc limit 60`),
        query(`select coalesce(nullIf(toString(properties.utm_source), ''), nullIf(toString(properties.$referring_domain), ''), '$direct') as source,
               count(distinct person_id) as visitors from events
               where event = '$pageview' and timestamp >= fromUnixTimestamp(${weekS})
               group by source order by visitors desc limit 5`),
      ])
      // Group after cleaning paths, so /tell/<token> pages become one /tell/:id row.
      const byPath = new Map()
      for (const [path, views] of pages) { const p = cleanPath(path); byPath.set(p, (byPath.get(p) || 0) + Number(views)) }
      return {
        connected: true,
        visitorsToday: Number(counts[0]?.[0] || 0),
        visitors7: Number(counts[0]?.[1] || 0),
        topPages: [...byPath].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([path, views]) => ({ path, views })),
        topSources: sources.map(([source, visitors]) => ({ source: source === '$direct' ? 'Direct' : String(source), visitors: Number(visitors) })),
      }
    } catch (err) {
      if (err.refused) return notConnected('PostHog refused the key — it needs the “Query: read” permission')
      throw err
    }
  })

  // 18: email health from Resend (needs a full-access key; a send-only key is "Not connected").
  const email = cacheFor(30 * MIN, async () => {
    if (!env.RESEND_API_KEY) return notConnected('Not connected — add RESEND_API_KEY on Render')
    const since = Date.now() - 7 * 864e5
    const counts = { sent: 0, delivered: 0, bounced: 0, complained: 0 }
    let after = null
    for (let page = 0; page < 20; page++) {
      const url = new URL('https://api.resend.com/emails')
      url.searchParams.set('limit', '100')
      if (after) url.searchParams.set('after', after)
      const r = await fetch(url, { headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` } })
      if (r.status === 401 || r.status === 403) return notConnected('Not connected — the Resend key can only send')
      if (!r.ok) throw new Error(`Resend ${r.status}`)
      const body = await r.json()
      const list = body.data || []
      let older = false
      for (const e of list) {
        if (new Date(e.created_at).getTime() < since) { older = true; continue }
        counts.sent++
        const ev = String(e.last_event || '')
        if (ev === 'delivered' || ev === 'opened' || ev === 'clicked') counts.delivered++
        else if (ev === 'bounced') counts.bounced++
        else if (ev === 'complained') counts.complained++
      }
      if (older || !body.has_more || !list.length) break
      after = list[list.length - 1].id
    }
    return { connected: true, days: 7, ...counts }
  })

  // 19: print orders from Lulu.
  const print = cacheFor(30 * MIN, async () => {
    const base = env.LULU_API_URL || 'https://api.lulu.com'
    const environment = /sandbox/i.test(base) ? 'sandbox' : 'production'
    if (!env.LULU_CLIENT_KEY || !env.LULU_CLIENT_SECRET) return { ...notConnected('Not connected — add LULU_CLIENT_KEY and LULU_CLIENT_SECRET on Render'), environment }
    let token
    try { token = await ctx.getLuluAccessToken() } catch {
      return { ...notConnected('Lulu refused the credentials'), environment }
    }
    const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)
    const counts = { inProduction: 0, shipped: 0, problems: 0 }
    let url = `${base}/print-jobs/?created_after=${since}&page_size=100`
    for (let page = 0; url && page < 10; page++) {
      const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
      if (r.status === 401 || r.status === 403) return { ...notConnected('Lulu refused the credentials'), environment }
      if (!r.ok) throw new Error(`Lulu ${r.status}`)
      const body = await r.json()
      for (const job of body.results || []) {
        const s = String(job.status?.name || job.status || '').toUpperCase()
        if (s === 'SHIPPED') counts.shipped++
        else if (['REJECTED', 'CANCELED', 'CANCELLED', 'ERROR', 'PRODUCTION_DELAYED'].includes(s)) counts.problems++
        else counts.inProduction++
      }
      url = body.next || null
    }
    return { connected: true, environment, days: 60, ...counts }
  })

  const tasks = async () => ({ tasks: await listOpenTasks(supabaseAdmin), today: ukWindows(new Date()).todayYmd })

  return {
    today, tasks, revenue, 'product-mix': productMix, funnel, 'story-health': storyHealth,
    'next-gifts': nextGifts, cron: cronHealth, discounts, lifetime, traffic, email, print,
  }
}

// ─── Layouts ──────────────────────────────────────────────────────────────────

const BREAKPOINTS = ['desktop', 'tablet', 'phone']
const COLS = { desktop: 12, tablet: 6, phone: 1 }
const WIDGET_IDS = new Set([
  'today', 'month', 'conversion', 'gifts', 'stories', 'tasks', 'recent', 'revenue', 'product-mix', 'funnel',
  'story-health', 'next-gifts', 'cron', 'discounts', 'countdown', 'links', 'traffic', 'email', 'print', 'lifetime',
])

function cleanLayout(bp, layout) {
  if (!Array.isArray(layout) || layout.length > 40) return null
  const seen = new Set()
  const out = []
  for (const it of layout) {
    if (!it || !WIDGET_IDS.has(it.i) || seen.has(it.i)) return null
    const n = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null)
    const x = n(it.x, COLS[bp] - 1); const y = n(it.y, 1000); const w = n(it.w, COLS[bp]); const h = n(it.h, 40)
    if (x === null || y === null || !w || !h) return null
    seen.add(it.i)
    out.push({ i: it.i, x, y, w, h })
  }
  return out
}

function cleanSettings(s) {
  if (!s || typeof s !== 'object') return null
  const theme = s.theme === 'light' ? 'light' : 'dark'
  if (!Array.isArray(s.links) || s.links.length > 20) return null
  const links = []
  for (const l of s.links) {
    const label = typeof l?.label === 'string' ? l.label.trim().slice(0, 40) : ''
    let url = null
    try { const u = new URL(String(l?.url || '')); if (u.protocol === 'https:' && String(l.url).length <= 300) url = u.toString() } catch {}
    if (!label || !url) return null
    links.push({ label, url })
  }
  return { theme, links }
}

// ─── Mount ────────────────────────────────────────────────────────────────────

function mountWidgets(app, deps) {
  const { supabaseAdmin } = deps
  const env = deps.env || process.env
  const data = makeData(deps)
  const widgets = makeWidgets({ ...deps, data, env })

  app.get('/admin/api/widgets/:name', async (req, res) => {
    if (!await requireDashboard(req, res, supabaseAdmin)) return
    const load = Object.prototype.hasOwnProperty.call(widgets, req.params.name) ? widgets[req.params.name] : null
    if (!load) return res.status(404).json({ error: 'Unknown widget' })
    try {
      res.set('Cache-Control', 'no-store')
      res.json({ generatedAt: new Date().toISOString(), ...(await load()) })
    } catch (err) {
      console.error(`[widgets] ${req.params.name}:`, err.message)
      res.status(500).json({ error: 'Could not load this widget' })
    }
  })

  app.get('/admin/api/dashboard/layout', async (req, res) => {
    const userId = await requireDashboard(req, res, supabaseAdmin)
    if (!userId) return
    const { data: rows, error } = await supabaseAdmin.from('admin_dashboard_layouts')
      .select('breakpoint, layout').eq('user_id', userId)
    if (error) {
      console.error('[widgets] layout read:', error.message)
      return res.json({ saved: false, store: 'missing', layouts: {}, settings: null })
    }
    const layouts = {}
    let settings = null
    for (const r of rows || []) {
      if (r.breakpoint === 'settings') settings = r.layout
      else if (BREAKPOINTS.includes(r.breakpoint)) layouts[r.breakpoint] = r.layout
    }
    res.json({ saved: true, layouts, settings })
  })

  app.put('/admin/api/dashboard/layout', async (req, res) => {
    const userId = await requireDashboard(req, res, supabaseAdmin)
    if (!userId) return
    const bp = req.body?.breakpoint
    const value = bp === 'settings' ? cleanSettings(req.body?.layout)
      : BREAKPOINTS.includes(bp) ? cleanLayout(bp, req.body?.layout) : null
    if (!value) return res.status(400).json({ error: 'That layout isn’t valid' })
    const { error } = await supabaseAdmin.from('admin_dashboard_layouts')
      .upsert({ user_id: userId, breakpoint: bp, layout: value, updated_at: new Date().toISOString() }, { onConflict: 'user_id,breakpoint' })
    if (error) {
      console.error('[widgets] layout save:', error.message)
      return res.status(503).json({ error: 'Layout not saved — run server/sql/admin_dashboard_layouts.sql' })
    }
    res.json({ ok: true })
  })

  // Reset: forget the saved layout for one screen size.
  app.delete('/admin/api/dashboard/layout', async (req, res) => {
    const userId = await requireDashboard(req, res, supabaseAdmin)
    if (!userId) return
    const bp = String(req.query.breakpoint || '')
    if (!BREAKPOINTS.includes(bp)) return res.status(400).json({ error: 'Unknown screen size' })
    const { error } = await supabaseAdmin.from('admin_dashboard_layouts').delete().eq('user_id', userId).eq('breakpoint', bp)
    if (error) return res.status(503).json({ error: 'Layout not reset — run server/sql/admin_dashboard_layouts.sql' })
    res.json({ ok: true })
  })
}

/**
 * Heartbeat for the cron health widget. Never throws: a failed write must not
 * stop gifts or prompts going out. Practice runs (dry=1) are not recorded.
 */
async function recordCronRun(supabaseAdmin, job, ok, error) {
  try {
    const now = new Date().toISOString()
    const row = { job, last_run_at: now, last_error: ok ? null : String(error || 'failed').slice(0, 300) }
    if (ok) row.last_ok_at = now
    const { error: e } = await supabaseAdmin.from('admin_cron_runs').upsert(row, { onConflict: 'job' })
    if (e) console.error('[cron heartbeat]', job, e.message)
  } catch (err) {
    console.error('[cron heartbeat]', job, err.message)
  }
}

module.exports = { mountWidgets, recordCronRun, cleanPath }
