/*
 * analyticsId.js — analytics consent and the anonymous PostHog id on checkouts.
 *
 * The site sends, only when the visitor accepted analytics cookies
 * (src/lib/posthog.ts, analyticsCheckoutFields):
 *   analyticsConsent: true
 *   analyticsId: the browser's random PostHog id, only if not logged in
 * Both are kept in the Stripe session's metadata. The webhook sends the
 * purchase to PostHog only when the checkout carried that consent, and never
 * uses an email address as the PostHog id. Stripe, our database and the
 * dashboard's own order figures don't depend on any of this.
 *
 * Only a UUID is accepted as the id, so no email, name or other text can get
 * in; anything else is dropped and the checkout carries on exactly as before.
 */

const ANALYTICS_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CONSENT = 'yes'

function cleanAnalyticsId(value) {
  return typeof value === 'string' && ANALYTICS_ID.test(value) ? value : null
}

/**
 * Spread into a checkout's metadata. Consent only from a real `true` (or a
 * valid anonymous id, which the site only sends with consent); otherwise
 * nothing is added.
 */
function analyticsMetadata(body) {
  const id = cleanAnalyticsId(body?.analyticsId)
  const consent = body?.analyticsConsent === true || !!id
  return {
    ...(consent ? { analyticsConsent: CONSENT } : {}),
    ...(id ? { analyticsId: id } : {}),
  }
}

/**
 * Who purchase_completed is recorded against in PostHog, or null to not send
 * it: null without consent, else the logged-in user's id, else the anonymous
 * id. Never an email: there is deliberately no email fallback.
 */
function purchaseDistinctId({ userId, metadata }) {
  const id = cleanAnalyticsId(metadata?.analyticsId)
  const consented = metadata?.analyticsConsent === CONSENT || !!id
  if (!consented) return null
  if (typeof userId === 'string' && userId && !userId.includes('@')) return userId
  return id
}

module.exports = { cleanAnalyticsId, analyticsMetadata, purchaseDistinctId }
