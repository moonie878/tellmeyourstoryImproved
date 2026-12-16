/*
 * analyticsId.js — the browser's anonymous PostHog id on gift and tribute
 * checkouts.
 *
 * The site sends it (src/lib/posthog.ts: only with analytics consent, never
 * for a logged-in visitor). It's kept in the Stripe session's metadata so the
 * webhook can record a logged-out purchase against the visit it came from,
 * for the dashboard's Google AI / Google search rows.
 *
 * Only a UUID is accepted, so no email, name or other text can get in;
 * anything else is dropped and the checkout carries on exactly as before.
 */

const ANALYTICS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function cleanAnalyticsId(value) {
  return typeof value === 'string' && ANALYTICS_ID.test(value) ? value : null
}

/** Spread into a checkout's metadata: { analyticsId } or nothing. */
function analyticsIdMetadata(body) {
  const id = cleanAnalyticsId(body?.analyticsId)
  return id ? { analyticsId: id } : {}
}

/**
 * Who purchase_completed is recorded against in PostHog: the logged-in user,
 * else the anonymous id from checkout, else the buyer's email (as before).
 */
function purchaseDistinctId({ userId, metadata, buyerEmail }) {
  return userId || cleanAnalyticsId(metadata?.analyticsId) || buyerEmail || null
}

module.exports = { cleanAnalyticsId, analyticsIdMetadata, purchaseDistinctId }
