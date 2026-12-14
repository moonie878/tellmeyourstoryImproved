/*
 * security.js — small guards shared by server.js (December 2026).
 *
 *   signedInUser   the Supabase user behind "Authorization: Bearer <token>"
 *   rateLimited    simple per-key limits kept in memory
 *   cronKeyOk      every /cron/* route refuses to run without the right key
 *   unsubscribe    signed unsubscribe tokens, with no fallback secret
 */

const crypto = require('crypto')

// ─── Signed-in user ──────────────────────────────────────────────────────────

/** The signed-in user, or null. Never throws. */
async function signedInUser(supabaseAdmin, req) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return null
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(token)
    return error ? null : data?.user || null
  } catch {
    return null
  }
}

/** Responds 401 and returns null when nobody is signed in. */
async function requireSignedIn(supabaseAdmin, req, res) {
  const user = await signedInUser(supabaseAdmin, req)
  if (!user) res.status(401).json({ error: 'Please sign in and try again.' })
  return user
}

// ─── Rate limits ─────────────────────────────────────────────────────────────
// Counts live in this process only, so they reset when Render restarts. That's
// fine: they're there to stop runaway use of Groq and Lulu, not to bill anyone.

const HOUR = 60 * 60 * 1000
const LIMITS = {
  transcribe:             { max: 60, windowMs: HOUR }, // per account
  'storyteller-transcribe': { max: 40, windowMs: HOUR }, // per storyteller link
  'writing-assist':       { max: 30, windowMs: HOUR }, // per account
  'payment-status':       { max: 300, windowMs: HOUR }, // per IP; success pages ask every 2s for ~20s
  lulu:                   { max: 60, windowMs: HOUR }, // per account
}

const hits = new Map() // "bucket:key" -> array of timestamps

/**
 * Records one use and answers 429 if this key is over its limit.
 * Returns true when the request was refused (the route should stop).
 */
function rateLimited(res, bucket, key, now = Date.now()) {
  const { max, windowMs } = LIMITS[bucket]
  const id = `${bucket}:${key}`
  const recent = (hits.get(id) || []).filter((t) => now - t < windowMs)
  if (recent.length >= max) {
    hits.set(id, recent)
    const retryAfter = Math.ceil((recent[0] + windowMs - now) / 1000)
    res.set('Retry-After', String(retryAfter))
    res.status(429).json({ error: "You've done that a lot in the last hour, so we've paused it for a little while. Please try again later.", rateLimited: true })
    return true
  }
  recent.push(now)
  hits.set(id, recent)
  return false
}

// Drop old entries now and then so the map can't grow without end.
setInterval(() => {
  const now = Date.now()
  for (const [id, times] of hits) {
    const keep = times.filter((t) => now - t < HOUR)
    if (keep.length) hits.set(id, keep)
    else hits.delete(id)
  }
}, 10 * 60 * 1000).unref()

// ─── Cron key ────────────────────────────────────────────────────────────────

/**
 * True if the request carries the right CRON_SECRET. Otherwise answers 401.
 * With no CRON_SECRET set, nothing runs.
 */
function cronKeyOk(req, res) {
  const secret = process.env.CRON_SECRET
  const key = String(req.query.key || '')
  if (secret && key.length === secret.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(secret))) return true
  if (!secret) console.error('Cron call refused: CRON_SECRET is not set')
  res.status(401).json({ error: 'Unauthorized' })
  return false
}

// ─── Unsubscribe tokens ──────────────────────────────────────────────────────
// Signed with UNSUBSCRIBE_SECRET. There is no fallback: without it no token is
// made or accepted, and the unsubscribe page asks them to reply instead.
//
// Transition: until 31 March 2027 a token signed with the old default
// ("change-me") is still ACCEPTED for unsubscribing, so links in emails sent
// before the secret was set keep working. New tokens never use it. Remove
// LEGACY_SECRET and its check after that date.

const LEGACY_SECRET = 'change-me'
const LEGACY_UNTIL = Date.parse('2027-04-01T00:00:00Z') // end of 31 March 2027, UK

function sign(secret, email) {
  return crypto.createHmac('sha256', secret).update(String(email).toLowerCase()).digest('hex').slice(0, 32)
}

function sameToken(a, b) {
  return typeof a === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))
}

/** A new token for this email, or null when UNSUBSCRIBE_SECRET isn't set. */
function unsubscribeToken(email) {
  const secret = process.env.UNSUBSCRIBE_SECRET
  return secret ? sign(secret, email) : null
}

/** Whether a token from an unsubscribe link is genuine. */
function unsubscribeTokenValid(email, token, now = Date.now()) {
  if (!email || !token) return false
  const secret = process.env.UNSUBSCRIBE_SECRET
  if (secret && sameToken(String(token), sign(secret, email))) return true
  if (now < LEGACY_UNTIL && sameToken(String(token), sign(LEGACY_SECRET, email))) {
    console.warn('Unsubscribe: accepted a token signed with the old default secret (allowed until 31 March 2027)')
    return true
  }
  return false
}

/** Logged once at start-up. */
function checkUnsubscribeSecret() {
  if (!process.env.UNSUBSCRIBE_SECRET) {
    console.error('UNSUBSCRIBE_SECRET is not set: unsubscribe links in new emails will ask people to reply instead, and only old links signed before it was set are accepted.')
  }
}

module.exports = {
  signedInUser,
  requireSignedIn,
  rateLimited,
  LIMITS,
  cronKeyOk,
  unsubscribeToken,
  unsubscribeTokenValid,
  checkUnsubscribeSecret,
  LEGACY_UNTIL,
}
