/*
 * dashboard.js — data for the dashboard at /admin/today (v2).
 *
 * Built after the 9 Dec Supabase overload. The rules that keep its load small:
 *
 *  - ONE route, GET /admin/api/dashboard/summary, returns every widget.
 *  - Every number comes from one database function, admin_dashboard_summary
 *    (server/sql/dashboard/04), as counts and sums: no table is read row by row
 *    and no answer text leaves the database.
 *  - The numbers are built in "layers", each shared by every open tab:
 *      fast  (today, gifts, stories, cron)   at most once every 2 minutes
 *      slow  (charts, funnel, lifetime)      at most once every 15 minutes
 *      tasks                                 every 2 minutes, or after an edit
 *      outside services (PostHog, Resend, Lulu, Stripe refunds) every 15–30 min
 *      Google search (Search Console)        every 6 hours (server/gsc.js)
 *    However many tabs are open, the database sees one call per layer per
 *    interval at most.
 *  - A failed build keeps the last good numbers (marked stale) and is not
 *    tried again for 2 minutes. While a layer is failing the route sends
 *    Retry-After, and the page backs off.
 *  - Every call has a hard time limit: 8 s for the database (the function
 *    also has a 5 s statement_timeout), 15 s for outside services.
 *  - Sign-in checks (auth.getUser) are remembered for 5 minutes per token.
 *
 * Access: ADMIN_USER_IDS see everything in the app; DASHBOARD_USER_IDS see
 * this dashboard only. Every other admin route checks ADMIN_USER_IDS alone.
 *
 * Privacy: counts, amounts, times and product labels only. Paths from PostHog
 * have tokens and ids replaced with ":id". Keys stay on the server.
 */

const { MAX_ATTEMPTS } = require('./giftDelivery')
const { makeGsc } = require('./gsc')

const MIN = 60 * 1000
const DB_MS = 8000
const OUTSIDE_MS = 15000
const FAIL_WAIT_MS = 2 * MIN
const AUTH_CACHE_MS = 5 * MIN
const TZ = 'Europe/London'

const PRODUCT_LABELS = {
  tribute_video:       'Tribute video',
  gift:                'Gift',
  single_text:         'Single story',
  single_images:       'Single story + photos',
  all_text:            'All stories',
  all_images:          'All stories + photos',
  printed_book:        'Printed book',
  printed_book_credit: 'Printed book',
  bundle_hardback:     'Keepsake hardback',
  other:               'Other',
}

const pounds = (minor) => Math.round(Number(minor) || 0) / 100
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0)
const notConnected = (message) => ({ connected: false, message })
const ukYmd = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ })

/**
 * Replaces token-like or id-like path segments, so no link token is ever shown.
 * A long segment counts as a token only if it has a capital, digit or "_":
 * random tokens almost always do, readable slugs (lowercase-and-hyphens) don't.
 */
function cleanPath(path) {
  const p = String(path || '/').split(/[?#]/)[0] || '/'
  return p.split('/').map((seg) =>
    /^[0-9a-f-]{16,}$/i.test(seg) || (/^[A-Za-z0-9_-]{20,}$/.test(seg) && /[A-Z0-9_]/.test(seg)) || /\d{5,}/.test(seg) ? ':id' : seg,
  ).join('/') || '/'
}

/** Rejects after `ms`, so nothing the dashboard waits on can hang. */
function withLimit(promise, ms, what) {
  let timer
  const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what} took longer than ${ms / 1000}s`)), ms) })
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}

// ─── Layers ───────────────────────────────────────────────────────────────────

/**
 * A shared, self-limiting cache. `read()` never starts more than one build at a
 * time, never rebuilds sooner than `every`, and after a failure waits
 * FAIL_WAIT_MS before trying again, serving the last good data meanwhile.
 * Only the very first read waits for a build; later reads return at once and
 * refresh in the background.
 */
function layer(name, every, build) {
  let good = null // { data, at }
  let failedAt = 0
  let error = ''
  let pending = null
  let forced = false

  const due = (now) => !pending && (forced || !good || now - good.at >= every) && (!failedAt || now - failedAt >= FAIL_WAIT_MS)

  function start() {
    forced = false
    pending = build()
      .then((data) => { good = { data, at: Date.now() }; failedAt = 0; error = '' })
      .catch((err) => {
        failedAt = Date.now()
        error = err?.message || 'failed'
        console.error(`[dashboard] ${name}:`, error)
      })
      .finally(() => { pending = null })
    return pending
  }

  return {
    name,
    async read() {
      // A task edit while a build is running: let it finish, then build again.
      if (forced && pending) await pending
      const now = Date.now()
      if (due(now)) {
        const mustWait = !good || forced || !!failedAt
        const p = start()
        // Wait (at most the 8 s database limit) on the first read, straight
        // after a task edit, and on the retry after a failure, so nobody is
        // shown old tasks or an old error when fresh numbers are seconds away.
        if (mustWait) await p
      } else if (!good && pending) {
        await pending
      }
      return {
        data: good?.data ?? null,
        at: good?.at ?? null,
        stale: !!failedAt,
        error: failedAt ? error : '',
        retryInMs: failedAt ? Math.max(0, FAIL_WAIT_MS - (Date.now() - failedAt)) : 0,
      }
    },
    /** After a task edit: rebuild on the next read (still one at a time). */
    refreshSoon() { forced = true },
  }
}

// ─── Access ───────────────────────────────────────────────────────────────────

const idList = (name) => (process.env[name] || '').split(',').map((s) => s.trim()).filter(Boolean)

function makeAccess(supabaseAdmin) {
  const seen = new Map() // token -> { userId, at }

  /** Admins and dashboard-only users. 401/403 only when the answer is certain. */
  return async function requireDashboard(req, res) {
    const header = req.headers.authorization || ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : null
    if (!token) { res.status(401).json({ error: 'Not signed in' }); return null }

    let userId = null
    const hit = seen.get(token)
    if (hit && Date.now() - hit.at < AUTH_CACHE_MS) {
      userId = hit.userId
    } else {
      try {
        const { data, error } = await withLimit(supabaseAdmin.auth.getUser(token), DB_MS, 'Sign-in check')
        if (error && error.status && error.status < 500) { res.status(401).json({ error: 'Not signed in' }); return null }
        if (error) throw error
        userId = data?.user?.id || null
        if (!userId) { res.status(401).json({ error: 'Not signed in' }); return null }
        if (seen.size > 200) seen.clear()
        seen.set(token, { userId, at: Date.now() })
      } catch (err) {
        // Supabase is struggling: say so, so the page backs off instead of
        // signing out.
        console.error('[dashboard] sign-in check:', err?.message || err)
        res.set('Retry-After', '120').status(503).json({ error: 'Supabase is not answering — trying again shortly' })
        return null
      }
    }

    const admins = idList('ADMIN_USER_IDS')
    const dashboard = idList('DASHBOARD_USER_IDS')
    if (!admins.length && !dashboard.length) {
      console.error('[dashboard] ADMIN_USER_IDS and DASHBOARD_USER_IDS are not set — refusing access')
      res.status(503).json({ error: 'Not configured' })
      return null
    }
    if (!admins.includes(userId) && !dashboard.includes(userId)) {
      res.status(403).json({ error: 'Not allowed' })
      return null
    }
    return userId
  }
}

// ─── Shaping the database summary into widgets ───────────────────────────────

function shapeFast(f, giftProducts) {
  const money = (w) => ({ gross: pounds(w.gross_minor), orders: Number(w.orders) })
  const tier = (key) => giftProducts[key]?.label || 'Gift'
  const notes = []
  if (!process.env.POSTHOG_PERSONAL_API_KEY) notes.push('PostHog numbers aren’t shown: add POSTHOG_PERSONAL_API_KEY on Render.')
  const now = Date.now()
  const cronJobs = [
    { job: 'gift-deliveries', label: 'Gift delivery', every: 'every 10 minutes', redAfterMin: 30 },
    { job: 'print-address-reminders', label: 'Print address reminders', every: 'every 15 minutes', redAfterMin: 90 },
    { job: 'storyteller-prompts', label: 'Storyteller prompts', every: 'daily', amberAfterMin: 26 * 60 },
    // Batch 5b: every scheduled job reports in. Schedules not written down
    // anywhere are assumed daily (amber after 26 hours); correct as needed.
    { job: 'payment-reconcile', label: 'Payment check', every: 'daily', amberAfterMin: 26 * 60 },
    { job: 'nurture-gate-email', label: 'Free-limit nudge', every: 'daily', amberAfterMin: 26 * 60 },
    { job: 'trustpilot-ask', label: 'Trustpilot ask', every: 'daily', amberAfterMin: 26 * 60 },
    { job: 'activation-email', label: 'Activation email', every: 'daily', amberAfterMin: 26 * 60 },
    { job: 'milestone-emails', label: 'Milestone emails', every: 'daily', amberAfterMin: 26 * 60 },
    { job: 'gift-progress', label: 'Gift progress emails', every: 'daily', amberAfterMin: 26 * 60 },
    { job: 'dormant-stories', label: 'Dormant stories clean-up', every: 'daily', amberAfterMin: 26 * 60 },
  ].map((j) => {
    const r = (f.cron || []).find((x) => x.job === j.job)
    const okAge = r?.last_ok_at ? (now - new Date(r.last_ok_at).getTime()) / MIN : null
    let status = 'ok'
    if (okAge === null) status = 'unknown'
    else if (j.redAfterMin && okAge > j.redAfterMin) status = 'red'
    else if (j.amberAfterMin && okAge > j.amberAfterMin) status = 'amber'
    const lastRunFailed = !!r?.last_run_failed
    if (lastRunFailed && status === 'ok') status = 'amber'
    return { job: j.job, label: j.label, every: j.every, lastOk: r?.last_ok_at || null, lastRun: r?.last_run_at || null, lastRunFailed, status }
  })
  const stories = f.stories || { today: 0, week: 0, voice: 0 }
  return {
    today: {
      today: f.today,
      revenue: {
        today: money(f.revenue.today), week: money(f.revenue.week), month: money(f.revenue.month),
        lastMonth: money(f.revenue.lastMonth), lastMonthToDate: money(f.revenue.lastMonthToDate),
      },
      signups: f.signups,
      conversion: { ...f.conversion, percent: pct(f.conversion.paid, f.conversion.signups) },
      stories: { today: stories.today, week: stories.week, voicePercent: pct(stories.voice, stories.week) },
      gifts: { waiting: f.gifts.waiting, retrying: f.gifts.retrying, needsAction: f.gifts.needsAction, delivered7: f.gifts.delivered7 },
      recent: (f.recent || []).map((r) => ({ when: r.when, product: PRODUCT_LABELS[r.product] || 'Other', amount: pounds(r.amount_minor) })),
      notes,
    },
    'next-gifts': {
      next: (f.nextGifts || []).map((g) => ({ when: g.when, tier: tier(g.product_key) })),
      due24h: f.gifts.due24h,
      total: f.gifts.upcoming,
    },
    cron: { connected: true, jobs: cronJobs },
  }
}

function shapeSlow(s, giftProducts) {
  const series = (rows, key) => (rows || []).map((r) => ({ key: r[key], gross: pounds(r.gross_minor), orders: Number(r.orders) }))

  const byLabel = new Map()
  for (const r of s.productMix || []) {
    const label = PRODUCT_LABELS[r.product] || 'Other'
    const e = byLabel.get(label) || { product: label, gross_minor: 0, orders: 0 }
    e.gross_minor += Number(r.gross_minor); e.orders += Number(r.orders)
    byLabel.set(label, e)
  }
  const items = [...byLabel.values()].sort((a, b) => b.gross_minor - a.gross_minor)
    .map((e) => ({ product: e.product, gross: pounds(e.gross_minor), orders: e.orders }))

  // Discounts: Stripe discounts as recorded, plus gift discounts worked out
  // from the gift's list price (they come off before checkout).
  let discountOrders = 0; let given = 0
  for (const g of s.discountGroups || []) {
    given += Number(g.discount_minor) || 0
    discountOrders += Number(g.with_stripe_discount) || 0
    const list = g.gift_discounted ? giftProducts[g.product_key]?.amount : null
    if (list) {
      given += Math.max(0, list * Number(g.orders) - Number(g.amount_minor))
      discountOrders += Number(g.orders) - (Number(g.with_stripe_discount) || 0)
    }
  }

  const f = s.funnel
  const steps = [
    { label: 'Signed up', count: f.signups },
    { label: 'First answer', count: f.firstAnswer },
    { label: '5+ answers', count: f.fivePlus },
    { label: 'Paid', count: f.paid },
  ]
  const l = s.lifetime
  return {
    revenue: { daily: series(s.daily, 'day'), monthly: series(s.monthly, 'month') },
    'product-mix': { items, total: pounds(items.reduce((sum, e) => sum + Math.round(e.gross * 100), 0)) },
    discounts: { orders: discountOrders, given: pounds(given) },
    funnel: {
      days: f.days,
      // The answer steps are nested; "Paid" is not (gift buyers often pay
      // without answering), so it is shown against sign-ups instead.
      steps: steps.map((st, i) => ({
        ...st,
        ofPrevious: i === 1 || i === 2 ? pct(st.count, steps[i - 1].count) : null,
        ofSignups: pct(st.count, steps[0].count),
      })),
    },
    'story-health': s.storyHealth,
    lifetime: {
      signups: l.signups,
      paying: l.paying,
      percent: pct(l.paying, l.signups),
      orders: l.orders,
      revenue: pounds(l.revenue_minor),
      ordersPerPaying: l.paying ? Math.round((l.ordersByPaying / l.paying) * 10) / 10 : 0,
      sharedOrders: l.sharedOrders,
      noAccount: { buyers: l.noAccountBuyers, gifts: l.noAccountGiftBuyers },
    },
  }
}

// ─── Outside services (no database load; each has its own layer) ────────────

function makeOutside({ env, stripe, getLuluAccessToken }) {
  const get = (url, headers) => fetch(url, { headers, signal: AbortSignal.timeout(OUTSIDE_MS) })

  async function traffic() {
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
        signal: AbortSignal.timeout(OUTSIDE_MS),
      })
      if (r.status === 401 || r.status === 403) { const e = new Error('refused'); e.refused = true; throw e }
      if (!r.ok) throw new Error(`PostHog ${r.status}`)
      return (await r.json()).results || []
    }
    const todayStart = new Date(`${ukYmd(new Date())}T00:00:00`)
    // UK midnight: correct the server's UTC reading by the UK offset.
    const ukOffsetMin = Math.round((new Date(todayStart.toLocaleString('en-US', { timeZone: TZ })) - new Date(todayStart.toLocaleString('en-US', { timeZone: 'UTC' }))) / MIN)
    const todayS = Math.floor((Date.UTC(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate()) - ukOffsetMin * MIN) / 1000)
    const weekS = Math.floor((Date.now() - 7 * 864e5) / 1000)
    const monthS = Math.floor((Date.now() - 30 * 864e5) / 1000)

    // Google AI vs Google search, last 30 days. landing_source is set by the
    // site for the visit's events (src/lib/landingSource.ts), only with
    // analytics consent. Visits = visits (sessions) that landed from it.
    // Sign-ups and orders = people whose first such landing in the 30 days
    // came before they signed up or paid (purchase_completed, which already
    // leaves out £0 test orders). Its own try: if it fails, the rest of the
    // card still shows and this part says it couldn't load.
    const GOOGLE_ROWS = [
      { source: 'google_ai', label: 'Google AI' },
      { source: 'google_search', label: 'Google search' },
    ]
    const landed = `toString(properties.landing_source) in ('google_ai', 'google_search')`
    const googleCompare = async () => {
      try {
        const [visits, people] = await Promise.all([
          query(`select toString(properties.landing_source) as src, count(distinct toString(properties.$session_id)) as visits
                 from events
                 where event = '$pageview' and timestamp >= fromUnixTimestamp(${monthS}) and ${landed}
                 group by src`),
          query(`select src, countIf(arrayExists(t -> t >= first_at, signups)) as signed_up, sum(arrayCount(t -> t >= first_at, orders)) as ordered
                 from (
                   select person_id,
                          argMinIf(toString(properties.landing_source), timestamp, ${landed}) as src,
                          minIf(timestamp, ${landed}) as first_at,
                          groupArrayIf(timestamp, event = 'signup_completed') as signups,
                          groupArrayIf(timestamp, event = 'purchase_completed') as orders
                   from events
                   where timestamp >= fromUnixTimestamp(${monthS}) and event in ('$pageview', 'signup_completed', 'purchase_completed')
                   group by person_id
                   having countIf(${landed}) > 0
                 )
                 group by src`),
        ])
        const find = (rows, source) => rows.find((r) => String(r[0]) === source) || []
        return GOOGLE_ROWS.map(({ source, label }) => ({
          source, label,
          visits: Number(find(visits, source)[1] || 0),
          signups: Number(find(people, source)[1] || 0),
          orders: Number(find(people, source)[2] || 0),
        }))
      } catch (err) {
        console.error('Dashboard: Google AI / search query failed:', err.message)
        return null
      }
    }

    try {
      const [counts, pages, sources, google] = await Promise.all([
        query(`select count(distinct if(timestamp >= fromUnixTimestamp(${todayS}), person_id, null)), count(distinct person_id)
               from events where event = '$pageview' and timestamp >= fromUnixTimestamp(${weekS})`),
        query(`select properties.$pathname as path, count() as views from events
               where event = '$pageview' and timestamp >= fromUnixTimestamp(${weekS})
               group by path order by views desc limit 60`),
        query(`select coalesce(nullIf(toString(properties.utm_source), ''), nullIf(toString(properties.$referring_domain), ''), '$direct') as source,
               count(distinct person_id) as visitors from events
               where event = '$pageview' and timestamp >= fromUnixTimestamp(${weekS})
               group by source order by visitors desc limit 5`),
        googleCompare(),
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
        google, // [{ source, label, visits, signups, orders }] or null if it couldn't load
      }
    } catch (err) {
      if (err.refused) return notConnected('PostHog refused the key — it needs the “Query: read” permission')
      throw err
    }
  }

  // Needs a full-access key; a send-only key is "Not connected".
  async function email() {
    if (!env.RESEND_API_KEY) return notConnected('Not connected — add RESEND_API_KEY on Render')
    const since = Date.now() - 7 * 864e5
    const counts = { sent: 0, delivered: 0, bounced: 0, complained: 0 }
    let after = null
    for (let page = 0; page < 20; page++) {
      const url = new URL('https://api.resend.com/emails')
      url.searchParams.set('limit', '100')
      if (after) url.searchParams.set('after', after)
      const r = await get(url, { Authorization: `Bearer ${env.RESEND_API_KEY}` })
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
  }

  async function print() {
    const base = env.LULU_API_URL || 'https://api.lulu.com'
    const environment = /sandbox/i.test(base) ? 'sandbox' : 'production'
    if (!env.LULU_CLIENT_KEY || !env.LULU_CLIENT_SECRET) return { ...notConnected('Not connected — add LULU_CLIENT_KEY and LULU_CLIENT_SECRET on Render'), environment }
    let token
    try { token = await withLimit(getLuluAccessToken(), OUTSIDE_MS, 'Lulu sign-in') } catch {
      return { ...notConnected('Lulu refused the credentials'), environment }
    }
    const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)
    const counts = { inProduction: 0, shipped: 0, problems: 0 }
    let url = `${base}/print-jobs/?created_after=${since}&page_size=100`
    for (let page = 0; url && page < 10; page++) {
      const r = await get(url, { Authorization: `Bearer ${token}` })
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
  }

  async function refunds() {
    const now = new Date()
    const monthStart = new Date(`${ukYmd(now).slice(0, 8)}01T00:00:00Z`)
    let count = 0; let amount = 0
    const walk = (async () => {
      for await (const rf of stripe.refunds.list({ created: { gte: Math.floor(monthStart.getTime() / 1000) - 3600 }, limit: 100 })) {
        if (rf.status === 'succeeded' || rf.status === 'pending') { count++; amount += rf.amount }
      }
    })()
    await withLimit(walk, OUTSIDE_MS, 'Stripe refunds')
    return { count, amount: pounds(amount), connected: true }
  }

  return { traffic, email, print, refunds }
}

// ─── Layout validation ────────────────────────────────────────────────────────

const BREAKPOINTS = ['desktop', 'tablet', 'phone']
const COLS = { desktop: 12, tablet: 6, phone: 1 }
const WIDGET_IDS = new Set([
  'today', 'month', 'conversion', 'gifts', 'stories', 'tasks', 'recent', 'revenue', 'product-mix', 'funnel',
  'story-health', 'next-gifts', 'cron', 'discounts', 'countdown', 'links', 'traffic', 'email', 'print', 'lifetime',
  'search', 'inbox',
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

// ─── Tasks ────────────────────────────────────────────────────────────────────

const TASK_COLUMNS = 'id, title, due, done_at, created_at'
const TITLE_MAX = 200
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function cleanTitle(v) {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
  return t && t.length <= TITLE_MAX ? t : null
}

function cleanDue(v) {
  if (v === null || v === undefined || v === '') return { ok: true, value: null }
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false }
  const d = new Date(`${v}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? { ok: false } : { ok: true, value: v }
}

// ─── Mount ────────────────────────────────────────────────────────────────────

function mountDashboard(app, deps) {
  const { supabaseAdmin, testEmails = [], giftProducts = {}, stripe, getLuluAccessToken } = deps
  const env = deps.env || process.env
  const tests = [...new Set([...testEmails].map((e) => String(e).trim().toLowerCase()).filter(Boolean))]
  const requireDashboard = deps.requireDashboard || makeAccess(supabaseAdmin)
  const outside = makeOutside({ env, stripe, getLuluAccessToken })

  const rpc = async (part) => {
    const { data, error } = await withLimit(
      supabaseAdmin.rpc('admin_dashboard_summary', { p_part: part, p_test_emails: tests, p_max_attempts: MAX_ATTEMPTS })
        .abortSignal(AbortSignal.timeout(DB_MS)),
      DB_MS + 500, `Summary (${part})`)
    if (error) {
      // The function isn't there yet: say which file to run.
      if (error.code === 'PGRST202' || /admin_dashboard_summary/.test(error.message || '')) {
        throw new Error('Run server/sql/dashboard/04_admin_dashboard_summary.sql in Supabase')
      }
      throw new Error(error.message || error.code || 'Summary failed')
    }
    return data
  }

  const listTasks = async () => {
    const { data, error } = await supabaseAdmin.from('admin_tasks').select(TASK_COLUMNS).is('done_at', null)
      .abortSignal(AbortSignal.timeout(DB_MS))
    if (error) throw new Error(error.message)
    return (data || []).sort((a, b) =>
      (a.due || '9999-12-31').localeCompare(b.due || '9999-12-31') ||
      String(a.created_at).localeCompare(String(b.created_at)))
      .map((t) => ({ id: t.id, title: t.title, due: t.due || null }))
  }

  const layers = {
    fast:    layer('fast', 2 * MIN, async () => shapeFast(await rpc('fast'), giftProducts)),
    slow:    layer('slow', 15 * MIN, async () => shapeSlow(await rpc('slow'), giftProducts)),
    tasks:   layer('tasks', 2 * MIN, async () => ({ tasks: await listTasks(), today: ukYmd(new Date()) })),
    traffic: layer('traffic', 15 * MIN, outside.traffic),
    email:   layer('email', 30 * MIN, outside.email),
    print:   layer('print', 30 * MIN, outside.print),
    refunds: layer('refunds', 30 * MIN, outside.refunds),
    // Search Console: its own slow layer, 5 Google calls every 6 hours.
    search:  layer('search', 6 * 60 * MIN, makeGsc({ env })),
  }

  // Which layer each widget's data comes from.
  const FROM = {
    today: 'fast', 'next-gifts': 'fast', cron: 'fast',
    revenue: 'slow', 'product-mix': 'slow', funnel: 'slow', 'story-health': 'slow', lifetime: 'slow', discounts: 'slow',
    tasks: 'tasks', traffic: 'traffic', email: 'email', print: 'print', search: 'search',
  }

  app.get('/admin/api/dashboard/summary', async (req, res) => {
    if (!await requireDashboard(req, res)) return
    const names = Object.keys(layers)
    const read = await Promise.all(names.map((n) => layers[n].read()))
    const got = Object.fromEntries(names.map((n, i) => [n, read[i]]))

    const widgets = {}
    for (const [id, from] of Object.entries(FROM)) {
      const l = got[from]
      let data = null
      if (l.data) data = from === 'fast' || from === 'slow' ? l.data[id] ?? null : l.data
      if (id === 'discounts' && data) data = { ...data, refunds: got.refunds.data || { count: 0, amount: 0, connected: false } }
      widgets[id] = { data, at: l.at ? new Date(l.at).toISOString() : null, stale: l.stale, error: l.error ? 'Could not refresh' : '' }
    }

    // While the database is failing, tell the page when it's worth asking again.
    const waits = ['fast', 'slow', 'tasks'].map((n) => got[n].retryInMs).filter(Boolean)
    const degraded = waits.length > 0
    if (degraded) res.set('Retry-After', String(Math.max(60, Math.ceil(Math.max(...waits) / 1000))))
    res.json({ generatedAt: new Date().toISOString(), degraded, widgets })
  })

  // ─── Saved layouts ──────────────────────────────────────────────────────────

  const layouts = () => supabaseAdmin.from('admin_dashboard_layouts')

  app.get('/admin/api/dashboard/layout', async (req, res) => {
    const userId = await requireDashboard(req, res)
    if (!userId) return
    const { data: rows, error } = await layouts().select('breakpoint, layout').eq('user_id', userId)
      .abortSignal(AbortSignal.timeout(DB_MS))
    if (error) {
      console.error('[dashboard] layout read:', error.message)
      return res.json({ saved: false, store: 'missing', layouts: {}, settings: null, admin: idList('ADMIN_USER_IDS').includes(userId) })
    }
    const out = {}
    let settings = null
    for (const r of rows || []) {
      if (r.breakpoint === 'settings') settings = r.layout
      else if (BREAKPOINTS.includes(r.breakpoint)) out[r.breakpoint] = r.layout
    }
    res.json({ saved: true, layouts: out, settings, admin: idList('ADMIN_USER_IDS').includes(userId) })
  })

  app.put('/admin/api/dashboard/layout', async (req, res) => {
    const userId = await requireDashboard(req, res)
    if (!userId) return
    const bp = req.body?.breakpoint
    const value = bp === 'settings' ? cleanSettings(req.body?.layout)
      : BREAKPOINTS.includes(bp) ? cleanLayout(bp, req.body?.layout) : null
    if (!value) return res.status(400).json({ error: 'That layout isn’t valid' })
    const { error } = await layouts()
      .upsert({ user_id: userId, breakpoint: bp, layout: value, updated_at: new Date().toISOString() }, { onConflict: 'user_id,breakpoint' })
      .abortSignal(AbortSignal.timeout(DB_MS))
    if (error) {
      console.error('[dashboard] layout save:', error.message)
      return res.status(503).json({ error: 'Layout not saved — run server/sql/dashboard/02_admin_dashboard_layouts.sql' })
    }
    res.json({ ok: true })
  })

  // Reset: forget the saved layout for one screen size.
  app.delete('/admin/api/dashboard/layout', async (req, res) => {
    const userId = await requireDashboard(req, res)
    if (!userId) return
    const bp = String(req.query.breakpoint || '')
    if (!BREAKPOINTS.includes(bp)) return res.status(400).json({ error: 'Unknown screen size' })
    const { error } = await layouts().delete().eq('user_id', userId).eq('breakpoint', bp)
      .abortSignal(AbortSignal.timeout(DB_MS))
    if (error) return res.status(503).json({ error: 'Layout not reset — run server/sql/dashboard/02_admin_dashboard_layouts.sql' })
    res.json({ ok: true })
  })

  // ─── Tasks ──────────────────────────────────────────────────────────────────

  const tasks = () => supabaseAdmin.from('admin_tasks')

  app.post('/admin/api/tasks', async (req, res) => {
    if (!await requireDashboard(req, res)) return
    const title = cleanTitle(req.body?.title)
    const due = cleanDue(req.body?.due)
    if (!title) return res.status(400).json({ error: `Give the task a title (up to ${TITLE_MAX} characters)` })
    if (!due.ok) return res.status(400).json({ error: 'The due date must be YYYY-MM-DD' })
    try {
      const { data, error } = await tasks().insert({ title, due: due.value }).select(TASK_COLUMNS).single()
        .abortSignal(AbortSignal.timeout(DB_MS))
      if (error) throw new Error(error.message)
      layers.tasks.refreshSoon()
      res.status(201).json({ task: { id: data.id, title: data.title, due: data.due || null } })
    } catch (err) {
      console.error('[dashboard] add task:', err.message)
      res.status(500).json({ error: 'Could not add the task' })
    }
  })

  // { done: true } ticks it off; { done: false } puts it back.
  app.patch('/admin/api/tasks/:id', async (req, res) => {
    if (!await requireDashboard(req, res)) return
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Unknown task' })
    if (typeof req.body?.done !== 'boolean') return res.status(400).json({ error: 'Say done: true or false' })
    try {
      const { data, error } = await tasks()
        .update({ done_at: req.body.done ? new Date().toISOString() : null })
        .eq('id', req.params.id).select(TASK_COLUMNS).maybeSingle()
        .abortSignal(AbortSignal.timeout(DB_MS))
      if (error) throw new Error(error.message)
      if (!data) return res.status(404).json({ error: 'Unknown task' })
      layers.tasks.refreshSoon()
      res.json({ task: { id: data.id, title: data.title, due: data.due || null, done: !!data.done_at } })
    } catch (err) {
      console.error('[dashboard] update task:', err.message)
      res.status(500).json({ error: 'Could not update the task' })
    }
  })

  app.delete('/admin/api/tasks/:id', async (req, res) => {
    if (!await requireDashboard(req, res)) return
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Unknown task' })
    try {
      const { data, error } = await tasks().delete().eq('id', req.params.id).select('id')
        .abortSignal(AbortSignal.timeout(DB_MS))
      if (error) throw new Error(error.message)
      if (!data?.length) return res.status(404).json({ error: 'Unknown task' })
      layers.tasks.refreshSoon()
      res.json({ ok: true })
    } catch (err) {
      console.error('[dashboard] delete task:', err.message)
      res.status(500).json({ error: 'Could not delete the task' })
    }
  })
}

/**
 * Heartbeat for the cron health widget. Call it WITHOUT await, after the
 * response has been sent: it has its own 3-second limit, never throws, and so
 * can never delay or stop gifts or prompts. Practice runs are not recorded.
 */
async function recordCronRun(supabaseAdmin, job, ok, error) {
  try {
    const now = new Date().toISOString()
    const row = { job, last_run_at: now, last_error: ok ? null : String(error || 'failed').slice(0, 300) }
    if (ok) row.last_ok_at = now
    const { error: e } = await withLimit(
      supabaseAdmin.from('admin_cron_runs').upsert(row, { onConflict: 'job' }).abortSignal(AbortSignal.timeout(3000)),
      3500, 'Cron heartbeat')
    if (e) console.error('[cron heartbeat]', job, e.message)
  } catch (err) {
    console.error('[cron heartbeat]', job, err?.message || err)
  }
}

module.exports = { mountDashboard, recordCronRun, cleanPath, layer, shapeFast, shapeSlow, makeOutside }
