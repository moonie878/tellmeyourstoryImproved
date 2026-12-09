/*
 * gsc.js — the "Google search" dashboard widget (Search Console, read-only).
 *
 * Signs in as Mark's own Google account with a refresh token made once by
 * scripts/gsc-auth.mjs (scope webmasters.readonly only). Env vars on Render,
 * read only here and never logged or sent to the browser:
 *   GSC_CLIENT_ID, GSC_CLIENT_SECRET, GSC_REFRESH_TOKEN, GSC_SITE_URL
 *
 * One build makes 5 Search Console queries; dashboard.js runs it in its own
 * 6-hour layer (never the 2-minute fast layer), so that's 5 calls every 6
 * hours however many dashboards are open. Google's numbers lag 2–3 days, so
 * the 28-day window ends on the latest day Google has, shown as "Data up to".
 */

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const API = 'https://www.googleapis.com/webmasters/v3'
const LIMIT_MS = 15000
const DAY = 864e5

const notConnected = (message) => ({ connected: false, message })
const MISSING = 'Not connected — add GSC_CLIENT_ID, GSC_CLIENT_SECRET, GSC_REFRESH_TOKEN and GSC_SITE_URL on Render'
const RECONNECT = 'Reconnect: run scripts/gsc-auth.mjs'
const NO_ACCESS = 'Your Google account can’t see GSC_SITE_URL in Search Console — check it matches the property exactly (e.g. sc-domain:tellmeyourstory.uk)'

class GscError extends Error {
  constructor(message, kind) { super(message); this.kind = kind }
}

const ymd = (t) => new Date(t).toISOString().slice(0, 10)
const addDays = (day, n) => ymd(Date.parse(`${day}T00:00:00Z`) + n * DAY)
const change = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null)

/**
 * Page URL → path only, with token- or id-like segments hidden. A long segment
 * counts as a token only if it has a capital, digit or "_" (slugs don't).
 */
function pathOf(url) {
  let p = '/'
  try { p = new URL(url).pathname || '/' } catch { p = String(url || '/') }
  return p.split('/').map((seg) =>
    /^[0-9a-f-]{16,}$/i.test(seg) || (/^[A-Za-z0-9_-]{20,}$/.test(seg) && /[A-Z0-9_]/.test(seg)) || /\d{5,}/.test(seg) ? ':id' : seg,
  ).join('/') || '/'
}

function makeGsc({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  let token = null // { value, expiresAt }: the short-lived access token, in memory only

  async function accessToken() {
    if (token && Date.now() < token.expiresAt - 60000) return token.value
    const r = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.GSC_CLIENT_ID,
        client_secret: env.GSC_CLIENT_SECRET,
        refresh_token: env.GSC_REFRESH_TOKEN,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(LIMIT_MS),
    })
    const body = await r.json().catch(() => ({}))
    // invalid_grant = revoked, expired, or made for another client.
    if (!r.ok) {
      if (body.error === 'invalid_grant' || body.error === 'unauthorized_client' || body.error === 'invalid_client') throw new GscError(RECONNECT, 'reconnect')
      throw new Error(`Google sign-in ${r.status}`)
    }
    token = { value: body.access_token, expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000 }
    return token.value
  }

  async function query(body) {
    const site = encodeURIComponent(env.GSC_SITE_URL)
    const r = await fetchImpl(`${API}/sites/${site}/searchAnalytics/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(LIMIT_MS),
    })
    if (r.status === 401) { token = null; throw new GscError(RECONNECT, 'reconnect') }
    if (r.status === 403 || r.status === 404) throw new GscError(NO_ACCESS, 'access')
    if (!r.ok) throw new Error(`Search Console ${r.status}`)
    return (await r.json()).rows || []
  }

  const totals = (rows) => {
    const t = rows[0] || {}
    return {
      clicks: Number(t.clicks) || 0,
      impressions: Number(t.impressions) || 0,
      ctr: Math.round((Number(t.ctr) || 0) * 1000) / 10, // percent, 1 dp
      position: Math.round((Number(t.position) || 0) * 10) / 10,
    }
  }

  return async function searchSummary() {
    const missing = ['GSC_CLIENT_ID', 'GSC_CLIENT_SECRET', 'GSC_REFRESH_TOKEN', 'GSC_SITE_URL'].filter((k) => !env[k])
    if (missing.length) return notConnected(MISSING)

    try {
      // 1. Which days Google has: the last 60, by day.
      const today = ymd(Date.now())
      const byDay = await query({ startDate: addDays(today, -60), endDate: today, dimensions: ['date'], rowLimit: 100 })
      if (!byDay.length) return { connected: true, empty: true, message: 'Search Console has no data for this site yet' }
      const end = byDay.map((r) => r.keys[0]).sort().pop()
      const start = addDays(end, -27)
      const prevEnd = addDays(start, -1)
      const prevStart = addDays(prevEnd, -27)

      // 2–5. Totals for both windows, top queries and pages (by clicks, Google's default order).
      const [cur, prev, queries, pages] = await Promise.all([
        query({ startDate: start, endDate: end }),
        query({ startDate: prevStart, endDate: prevEnd }),
        query({ startDate: start, endDate: end, dimensions: ['query'], rowLimit: 5 }),
        query({ startDate: start, endDate: end, dimensions: ['page'], rowLimit: 5 }),
      ])

      const clicksOn = new Map(byDay.map((r) => [r.keys[0], Number(r.clicks) || 0]))
      const daily = []
      for (let i = 0; i < 28; i++) { const day = addDays(start, i); daily.push({ day, clicks: clicksOn.get(day) || 0 }) }

      const now = totals(cur)
      const before = totals(prev)
      return {
        connected: true,
        dataUpTo: end,
        current: now,
        previous: before,
        change: {
          clicks: change(now.clicks, before.clicks),
          impressions: change(now.impressions, before.impressions),
          ctr: change(now.ctr, before.ctr),
          // Lower is better for position; the page colours it that way.
          position: change(now.position, before.position),
        },
        daily,
        topQueries: queries.map((r) => ({ query: String(r.keys[0]), clicks: Number(r.clicks) || 0 })),
        topPages: pages.map((r) => ({ path: pathOf(r.keys[0]), clicks: Number(r.clicks) || 0 })),
      }
    } catch (err) {
      // These need Mark, not a retry: show them as the widget's message.
      if (err instanceof GscError) return notConnected(err.message)
      throw err
    }
  }
}

module.exports = { makeGsc, pathOf }
