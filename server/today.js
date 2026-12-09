/*
 * today.js — the phone dashboard (/admin/today): today's numbers and tasks.
 *
 * Who can use it:
 *   ADMIN_USER_IDS     — everything, including this.
 *   DASHBOARD_USER_IDS — ONLY these routes. Meant for the always-on desk
 *                        phone, so it never holds a login that can open the
 *                        CRM or Purchases (which show customer emails). Those
 *                        routes check ADMIN_USER_IDS alone, so a dashboard-only
 *                        user gets 403 there.
 *
 * Privacy: the phone sits in the open, so the JSON carries counts, amounts,
 * times and product labels only. Emails are used server-side to leave test
 * accounts out and to match buyers to sign-ups, and are never returned.
 *
 * Numbers are computed in UK time (Europe/London); weeks start on Monday.
 * Revenue reads the same `purchases` rows as the "By month" table on
 * /admin/purchases (paid, not test). That table groups by UTC month, so the two
 * can differ only for sales between midnight and 1am UK time on the 1st of a
 * month during British Summer Time.
 *
 * Wiring (server.js): mountToday(app, { supabaseAdmin, listAllUsers, testEmails })
 * Table: server/sql/admin_tasks.sql
 */

const { MAX_ATTEMPTS } = require('./giftDelivery')

const CACHE_MS = 60 * 1000
const TZ = 'Europe/London'
const TASK_COLUMNS = 'id, title, due, done_at, created_at'
const TITLE_MAX = 200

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

// ─── Access ───────────────────────────────────────────────────────────────────

const idList = (name) => (process.env[name] || '').split(',').map((s) => s.trim()).filter(Boolean)

/** Admins and dashboard-only users. Read fresh each call, like purchases.js. */
async function requireDashboard(req, res, supabaseAdmin) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) { res.status(401).json({ error: 'Not signed in' }); return null }

  const { data, error } = await supabaseAdmin.auth.getUser(token)
  const userId = data?.user?.id
  if (error || !userId) { res.status(401).json({ error: 'Not signed in' }); return null }

  const admins = idList('ADMIN_USER_IDS')
  const dashboard = idList('DASHBOARD_USER_IDS')
  if (!admins.length && !dashboard.length) {
    console.error('[today] ADMIN_USER_IDS and DASHBOARD_USER_IDS are not set — refusing access')
    res.status(503).json({ error: 'Not configured' })
    return null
  }
  if (!admins.includes(userId) && !dashboard.includes(userId)) {
    res.status(403).json({ error: 'Not allowed' })
    return null
  }
  return userId
}

// ─── UK dates ─────────────────────────────────────────────────────────────────

const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
})
const offsetFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, timeZoneName: 'shortOffset' })

/** { y, m, d, dow } of a moment, in UK time. dow: 0 = Monday … 6 = Sunday. */
function ukDate(date) {
  const p = Object.fromEntries(partsFmt.formatToParts(date).map((x) => [x.type, x.value]))
  const dow = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday)
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), dow }
}

/** Minutes the UK is ahead of UTC at a moment (0 in winter, 60 in summer). */
function ukOffsetMinutes(date) {
  const name = offsetFmt.formatToParts(date).find((x) => x.type === 'timeZoneName')?.value || 'GMT'
  const m = name.match(/GMT([+-]\d{1,2})(?::(\d{2}))?/)
  if (!m) return 0
  const sign = m[1].startsWith('-') ? -1 : 1
  return Number(m[1]) * 60 + sign * Number(m[2] || 0)
}

/** The moment a UK calendar day starts. Month/day may overflow (Date.UTC normalises). */
function ukMidnight(y, m, d) {
  const guess = Date.UTC(y, m - 1, d)
  return new Date(guess - ukOffsetMinutes(new Date(guess)) * 60000)
}

const ymd = ({ y, m, d }) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

function ukWindows(now) {
  const t = ukDate(now)
  return {
    todayYmd: ymd(t),
    today:     ukMidnight(t.y, t.m, t.d),
    week:      ukMidnight(t.y, t.m, t.d - t.dow),
    month:     ukMidnight(t.y, t.m, 1),
    lastMonth: ukMidnight(t.y, t.m - 1, 1),
    // End of the same day number last month (1–8 Nov when it's 8 Dec), but no
    // later than the end of last month (30 Mar → all of February).
    lastMonthSameDayEnd: new Date(Math.min(
      ukMidnight(t.y, t.m - 1, t.d + 1).getTime(),
      ukMidnight(t.y, t.m, 1).getTime(),
    )),
  }
}

// ─── Reads ────────────────────────────────────────────────────────────────────

/** Every row of a query, 1,000 at a time (PostgREST caps a single response). */
async function selectAll(build) {
  const out = []
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await build().range(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return out
}

/** `.in()` with long id lists split into chunks, so the URL stays short. */
async function selectIn(supabaseAdmin, table, columns, key, ids) {
  const out = []
  for (let i = 0; i < ids.length; i += 150) {
    const chunk = ids.slice(i, i + 150)
    out.push(...await selectAll(() => supabaseAdmin.from(table).select(columns).in(key, chunk).order(key)))
  }
  return out
}

const pounds = (minor) => Math.round(minor) / 100
const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0)

async function listOpenTasks(supabaseAdmin) {
  const { data, error } = await supabaseAdmin.from('admin_tasks').select(TASK_COLUMNS).is('done_at', null)
  if (error) throw new Error(error.message)
  // Due date first (no date last), then oldest first.
  return (data || []).sort((a, b) =>
    (a.due || '9999-12-31').localeCompare(b.due || '9999-12-31') ||
    String(a.created_at).localeCompare(String(b.created_at)))
    .map((t) => ({ id: t.id, title: t.title, due: t.due || null }))
}

async function buildToday({ supabaseAdmin, listAllUsers, testEmails }) {
  const now = new Date()
  const w = ukWindows(now)
  const isTest = (email) => !!email && testEmails.has(email.toLowerCase())
  const notes = []

  const [purchases, users, gifts] = await Promise.all([
    selectAll(() => supabaseAdmin.from('purchases')
      .select('paid_at, product, amount_minor, user_id, email, stripe_session_id')
      .eq('status', 'paid').eq('is_test', false)
      .order('paid_at', { ascending: false })),
    listAllUsers(),
    selectAll(() => supabaseAdmin.from('gift_purchases')
      .select('stripe_session_id, buyer_email, deliver_at, delivered_at, delivery_attempts')
      .order('stripe_session_id')),
  ])

  // Revenue: same rows as "By month".
  const revenueSince = (from, to = null) => {
    const list = purchases.filter((p) => {
      const t = new Date(p.paid_at)
      return t >= from && (!to || t < to)
    })
    return { gross: pounds(list.reduce((s, p) => s + (p.amount_minor || 0), 0)), orders: list.length }
  }

  // Sign-ups (test accounts left out, as in the CRM).
  const realUsers = users.filter((u) => !isTest(u.email))
  const signedUpSince = (from) => realUsers.filter((u) => new Date(u.created_at) >= from)
  const last7 = new Date(now.getTime() - 7 * 864e5)
  const last30 = new Date(now.getTime() - 30 * 864e5)

  // Conversion: sign-ups in the last 30 days who have paid for anything,
  // matched on account id or email (gift buyers often check out by email).
  // A gift buyer counts only if that gift is a real paid order (not a test).
  const realSessions = new Set(purchases.map((p) => p.stripe_session_id).filter(Boolean))
  const paidIds = new Set(purchases.map((p) => p.user_id).filter(Boolean))
  const paidEmails = new Set([
    ...purchases.map((p) => (p.email || '').toLowerCase()),
    ...gifts.filter((g) => realSessions.has(g.stripe_session_id)).map((g) => (g.buyer_email || '').toLowerCase()),
  ].filter(Boolean))
  const cohort = signedUpSince(last30)
  const paid = cohort.filter((u) => paidIds.has(u.id) || paidEmails.has((u.email || '').toLowerCase())).length

  // Gifts. Test gifts are kept in: a stuck gift needs action whoever bought it.
  const scheduled = gifts.filter((g) => g.deliver_at && !g.delivered_at)
  const attempts = (g) => g.delivery_attempts || 0
  const giftCounts = {
    waiting:     scheduled.filter((g) => attempts(g) === 0).length,
    retrying:    scheduled.filter((g) => attempts(g) > 0 && attempts(g) < MAX_ATTEMPTS).length,
    needsAction: scheduled.filter((g) => attempts(g) >= MAX_ATTEMPTS).length,
    delivered7:  gifts.filter((g) => g.delivered_at && new Date(g.delivered_at) >= last7).length,
  }

  // Answers saved this week (story_answers has updated_at only, so an edit counts).
  const weekAnswers = (await selectAll(() => supabaseAdmin.from('story_answers')
    .select('project_id, section_id, answer, updated_at')
    .gte('updated_at', w.week.toISOString())
    .order('project_id').order('section_id')))
    .filter((a) => a.answer && a.answer.trim())
  const projectIds = [...new Set(weekAnswers.map((a) => a.project_id))]
  const [projects, recordings] = await Promise.all([
    selectIn(supabaseAdmin, 'story_projects', 'id, user_id', 'id', projectIds),
    selectIn(supabaseAdmin, 'voice_recordings', 'project_id, section_id', 'project_id', projectIds),
  ])
  const emailById = new Map(users.map((u) => [u.id, u.email]))
  const testProjects = new Set(projects.filter((p) => isTest(emailById.get(p.user_id))).map((p) => p.id))
  const voiced = new Set(recordings.filter((r) => r.section_id).map((r) => `${r.project_id}|${r.section_id}`))
  const answers = weekAnswers.filter((a) => !testProjects.has(a.project_id))
  const voiceCount = answers.filter((a) => a.section_id && voiced.has(`${a.project_id}|${a.section_id}`)).length

  if (!process.env.POSTHOG_PERSONAL_API_KEY) notes.push('PostHog numbers aren’t shown: add POSTHOG_PERSONAL_API_KEY on Render.')

  return {
    generatedAt: now.toISOString(),
    today: w.todayYmd,
    revenue: {
      today:     revenueSince(w.today),
      week:      revenueSince(w.week),
      month:     revenueSince(w.month),
      lastMonth: revenueSince(w.lastMonth, w.month),
      lastMonthToDate: revenueSince(w.lastMonth, w.lastMonthSameDayEnd),
    },
    signups: {
      today: signedUpSince(w.today).length,
      last7: signedUpSince(last7).length,
      month: signedUpSince(w.month).length,
    },
    conversion: { days: 30, signups: cohort.length, paid, percent: pct(paid, cohort.length) },
    stories: {
      today: answers.filter((a) => new Date(a.updated_at) >= w.today).length,
      week: answers.length,
      voicePercent: pct(voiceCount, answers.length),
    },
    gifts: giftCounts,
    recent: purchases.slice(0, 5).map((p) => ({
      when: p.paid_at,
      product: PRODUCT_LABELS[p.product] || 'Other',
      amount: pounds(p.amount_minor || 0),
    })),
    notes,
  }
}

// ─── Routes ───────────────────────────────────────────────────────────────────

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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function mountToday(app, { supabaseAdmin, listAllUsers, testEmails = [] }) {
  const tests = new Set([...testEmails].map((e) => String(e).toLowerCase()))
  let cache = null // { at, data } — the numbers; tasks are read fresh every time

  app.get('/admin/api/today', async (req, res) => {
    if (!await requireDashboard(req, res, supabaseAdmin)) return
    try {
      if (!cache || Date.now() - cache.at > CACHE_MS) {
        cache = { at: Date.now(), data: await buildToday({ supabaseAdmin, listAllUsers, testEmails: tests }) }
      }
      let tasks = []
      let tasksError = null
      try { tasks = await listOpenTasks(supabaseAdmin) } catch (err) {
        console.error('[today] tasks error:', err.message)
        tasksError = 'Tasks could not be loaded'
      }
      res.set('Cache-Control', 'no-store')
      res.json({ ...cache.data, tasks, tasksError })
    } catch (err) {
      console.error('[today] error:', err.message)
      res.status(500).json({ error: 'Could not load the numbers' })
    }
  })

  app.post('/admin/api/tasks', async (req, res) => {
    if (!await requireDashboard(req, res, supabaseAdmin)) return
    const title = cleanTitle(req.body?.title)
    const due = cleanDue(req.body?.due)
    if (!title) return res.status(400).json({ error: `Give the task a title (up to ${TITLE_MAX} characters)` })
    if (!due.ok) return res.status(400).json({ error: 'The due date must be YYYY-MM-DD' })
    try {
      const { data, error } = await supabaseAdmin.from('admin_tasks')
        .insert({ title, due: due.value }).select(TASK_COLUMNS).single()
      if (error) throw new Error(error.message)
      res.status(201).json({ task: { id: data.id, title: data.title, due: data.due || null } })
    } catch (err) {
      console.error('[today] add task error:', err.message)
      res.status(500).json({ error: 'Could not add the task' })
    }
  })

  // { done: true } ticks it off; { done: false } puts it back.
  app.patch('/admin/api/tasks/:id', async (req, res) => {
    if (!await requireDashboard(req, res, supabaseAdmin)) return
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Unknown task' })
    if (typeof req.body?.done !== 'boolean') return res.status(400).json({ error: 'Say done: true or false' })
    try {
      const { data, error } = await supabaseAdmin.from('admin_tasks')
        .update({ done_at: req.body.done ? new Date().toISOString() : null })
        .eq('id', req.params.id).select(TASK_COLUMNS).maybeSingle()
      if (error) throw new Error(error.message)
      if (!data) return res.status(404).json({ error: 'Unknown task' })
      res.json({ task: { id: data.id, title: data.title, due: data.due || null, done: !!data.done_at } })
    } catch (err) {
      console.error('[today] update task error:', err.message)
      res.status(500).json({ error: 'Could not update the task' })
    }
  })

  app.delete('/admin/api/tasks/:id', async (req, res) => {
    if (!await requireDashboard(req, res, supabaseAdmin)) return
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Unknown task' })
    try {
      const { data, error } = await supabaseAdmin.from('admin_tasks').delete().eq('id', req.params.id).select('id')
      if (error) throw new Error(error.message)
      if (!data?.length) return res.status(404).json({ error: 'Unknown task' })
      res.json({ ok: true })
    } catch (err) {
      console.error('[today] delete task error:', err.message)
      res.status(500).json({ error: 'Could not delete the task' })
    }
  })
}

module.exports = {
  mountToday, requireDashboard, ukWindows, buildToday,
  // Shared with server/widgets.js
  ukDate, ukMidnight, ymd, selectAll, selectIn, pounds, pct, listOpenTasks, PRODUCT_LABELS,
}
