/**
 * Payments: what a paid Stripe session should have granted, granting it
 * safely more than once, and checking afterwards that it really was granted.
 *
 * Used by the webhook (grant), GET /payment-status (the success pages wait
 * for it) and GET /cron/payment-reconcile (the daily check that emails Mark
 * when a paid session is missing what it bought).
 */

// The reconcile job ignores sessions paid before this: older orders (some,
// before the print fixes in Batch 3, put right by hand) would only cause noise.
// Default: the start of deploy day, 14 Dec 2026, so the check covers the whole
// day this went live. Set RECONCILE_FROM on Render (ISO time) to move it.
const RECONCILE_FROM = new Date(process.env.RECONCILE_FROM || '2026-12-14T00:00:00Z')

// Sessions this new may still be waiting for their webhook; not checked yet.
const RECONCILE_GRACE_MS = 30 * 60 * 1000
const RECONCILE_WINDOW_MS = 48 * 60 * 60 * 1000

const USER_PURCHASE_TYPES = ['single_text', 'single_images', 'all_text', 'all_images', 'bundle_hardback']

/** Stripe metadata is all strings, so a missing story type can arrive as "null". */
function cleanStoryType(raw) {
  return !raw || raw === 'null' || raw === 'undefined' ? null : raw
}

/** The user_access rows a story purchase grants (empty for anything else). */
function accessRowsFor(purchaseType, userId, storyType) {
  if (!userId || !USER_PURCHASE_TYPES.includes(purchaseType)) return []
  const single = purchaseType === 'single_text' || purchaseType === 'single_images'
  const images = purchaseType !== 'single_text' && purchaseType !== 'all_text'
  // Every paid tier can order a printed book; the image tiers and the £79
  // Keepsake get the premium interior.
  const premiumPrint = purchaseType === 'all_images' || purchaseType === 'bundle_hardback'
  return [
    { user_id: userId, access_type: 'story',  story_type: single ? storyType : 'all' },
    { user_id: userId, access_type: 'export', variant: images ? 'with_images' : 'text_only' },
    { user_id: userId, access_type: 'print',  variant: premiumPrint ? 'premium' : 'standard' },
  ]
}

const sameValue = (a, b) => (a ?? null) === (b ?? null)
const sameRow = (a, b) =>
  a.access_type === b.access_type && sameValue(a.story_type, b.story_type) && sameValue(a.variant, b.variant)

/**
 * Rows from `wanted` that the user doesn't have yet. The table's unique rule
 * treats empty values as different, so an upsert would add a second copy of
 * a row with an empty story type; comparing first keeps retries harmless.
 */
async function missingAccessRows(supabaseAdmin, userId, wanted) {
  if (!wanted.length) return { missing: [], error: null }
  const { data, error } = await supabaseAdmin
    .from('user_access').select('access_type, story_type, variant').eq('user_id', userId)
  if (error) return { missing: [], error }
  return { missing: wanted.filter((w) => !(data || []).some((d) => sameRow(d, w))), error: null }
}

/** Adds only the rows the user doesn't have. Returns an error or null. */
async function grantAccessRows(supabaseAdmin, userId, rows) {
  const { missing, error } = await missingAccessRows(supabaseAdmin, userId, rows)
  if (error) return error
  if (!missing.length) return null
  const { error: insertError } = await supabaseAdmin.from('user_access').insert(missing)
  return insertError || null
}

/** What kind of thing a paid session bought, for the checks below. */
function sessionKind(session) {
  const m = session.metadata || {}
  if (m.product === 'tribute-video') return 'tribute_video'
  if (m.purchaseType === 'gift') return 'gift'
  if (m.purchaseType === 'printed_book') return 'printed_book'
  if (USER_PURCHASE_TYPES.includes(m.purchaseType)) return 'story'
  return 'other'
}

const isSettled = (session) =>
  session.status === 'complete' &&
  (session.payment_status === 'paid' || session.payment_status === 'no_payment_required')

/**
 * What a paid session should have granted but hasn't, as a list of short
 * labels (empty = all present). `includeRecord` also checks the admin
 * Purchases row, which the success pages don't need to wait for.
 */
async function missingForSession(supabaseAdmin, session, { includeRecord = false } = {}) {
  const m = session.metadata || {}
  const kind = sessionKind(session)
  const missing = []
  const exists = async (table, column) => {
    const { data, error } = await supabaseAdmin.from(table).select(column).eq(column, session.id).limit(1)
    if (error) throw new Error(`${table} lookup failed: ${error.message}`)
    return (data || []).length > 0
  }

  if (kind === 'gift' && !(await exists('gift_purchases', 'stripe_session_id'))) missing.push('gift record')
  if (kind === 'printed_book' && m.userId && m.storyId && !(await exists('print_orders', 'payment_ref'))) {
    missing.push('print order')
  }
  if (kind === 'story') {
    if (!m.userId) {
      missing.push('user id on the session')
    } else {
      const rows = accessRowsFor(m.purchaseType, m.userId, cleanStoryType(m.storyType))
      const { missing: rowsMissing, error } = await missingAccessRows(supabaseAdmin, m.userId, rows)
      if (error) throw new Error(`user_access lookup failed: ${error.message}`)
      for (const r of rowsMissing) missing.push(`${r.access_type} access (${r.story_type || r.variant})`)
      if (m.purchaseType === 'bundle_hardback' && !(await exists('print_credits', 'stripe_session_id'))) {
        missing.push('print credit')
      }
    }
  }
  if (includeRecord && kind !== 'other' && !(await exists('purchases', 'stripe_session_id'))) {
    missing.push('purchase record')
  }
  return missing
}

/** True when the session's payment was refunded in full. */
function fullyRefunded(session) {
  const charge = session.payment_intent?.latest_charge
  if (!charge || typeof charge === 'string') return false
  return charge.refunded === true || (charge.amount > 0 && charge.amount_refunded >= charge.amount)
}

/**
 * The daily check: every paid session from the last 48 hours (not before
 * RECONCILE_FROM, not in the last 30 minutes, not fully refunded) against
 * what it should have granted. Reads only; returns the problems found.
 */
async function reconcilePayments({ stripe, supabaseAdmin, now = Date.now() }) {
  const from = Math.max(now - RECONCILE_WINDOW_MS, RECONCILE_FROM.getTime())
  const to = now - RECONCILE_GRACE_MS
  const result = { checked: 0, skippedRefunded: 0, skippedOther: 0, problems: [] }
  if (from >= to) return result

  const list = stripe.checkout.sessions.list({
    created: { gte: Math.floor(from / 1000), lte: Math.floor(to / 1000) },
    status: 'complete',
    limit: 100,
    expand: ['data.payment_intent.latest_charge'],
  })
  for await (const session of list) {
    if (!isSettled(session)) continue
    if (fullyRefunded(session)) { result.skippedRefunded++; continue }
    const kind = sessionKind(session)
    if (kind === 'tribute_video') { result.skippedOther++; continue }
    result.checked++
    let missing
    try {
      missing = await missingForSession(supabaseAdmin, session, { includeRecord: true })
    } catch (err) {
      missing = [`could not check (${err.message})`]
    }
    if (kind === 'other') missing.unshift(`unknown purchase type "${session.metadata?.purchaseType || ''}"`)
    if (missing.length) {
      result.problems.push({
        session: session.id,
        kind,
        purchaseType: session.metadata?.purchaseType || null,
        paidAt: new Date(session.created * 1000).toISOString(),
        amount: (session.amount_total || 0) / 100,
        missing,
      })
    }
  }
  return result
}

/** Plain-text alert for Mark: session ids only, no customer details. */
function reconcileEmailText(result) {
  const lines = result.problems.map((p) =>
    `${p.session}\n  ${p.purchaseType || p.kind}, £${p.amount.toFixed(2)}, paid ${p.paidAt}\n  Missing: ${p.missing.join('; ')}`)
  return [
    `The daily payment check found ${result.problems.length} paid Stripe session${result.problems.length === 1 ? '' : 's'} without everything it bought.`,
    '',
    ...lines,
    '',
    'Look each one up in Stripe (search the session id), then check admin Purchases. Resending the event from Stripe → Webhooks usually fixes it, because the webhook only adds what is missing.',
    '',
    `Checked ${result.checked} paid session${result.checked === 1 ? '' : 's'} from the last 48 hours (${result.skippedRefunded} fully refunded, skipped).`,
  ].join('\n')
}

module.exports = {
  RECONCILE_FROM,
  cleanStoryType,
  accessRowsFor,
  grantAccessRows,
  missingForSession,
  sessionKind,
  isSettled,
  fullyRefunded,
  reconcilePayments,
  reconcileEmailText,
}
