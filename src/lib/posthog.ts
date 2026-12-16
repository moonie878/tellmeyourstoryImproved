import posthog from 'posthog-js'
import { getCurrentUtmData } from './utm'
import { getConsent } from './consent'
import { landingSource } from './landingSource'

const posthogToken = import.meta.env.VITE_PUBLIC_POSTHOG_TOKEN
const posthogHost = import.meta.env.VITE_PUBLIC_POSTHOG_HOST

/**
 * Consent model
 * ─────────────
 * Accepted  → full analytics, PostHog cookies + localStorage.
 * Rejected  → PostHog is never loaded, or is switched off and its cookies and
 *             storage deleted if it was running.
 * No choice yet:
 *   TRACK_BEFORE_CONSENT = true  → anonymous, cookieless tracking (memory only).
 *   TRACK_BEFORE_CONSENT = false → nothing loads until they click "Accept".
 *
 * Must be false: the privacy policy (PrivacyView.vue) says PostHog runs only
 * "if you have agreed to analytics cookies", with consent "given through the
 * cookie banner". Memory-only tracking still sends events and the visitor's IP
 * address to PostHog before they have agreed.
 */
const TRACK_BEFORE_CONSENT = false

let initialised = false

function registerUtm(ph: typeof posthog) {
  const utmData = getCurrentUtmData()
  if (!utmData) return
  ph.register(utmData)
  ph.people.set({
    first_utm_source: utmData.utm_source,
    first_utm_medium: utmData.utm_medium,
    first_utm_campaign: utmData.utm_campaign,
    first_utm_content: utmData.utm_content,
    first_utm_term: utmData.utm_term,
  })
}

/**
 * Google AI / Google search (landingSource.ts). For this visit's events only
 * (a later direct visit isn't counted as Google), plus the person's first
 * source, which never changes once set. Only with consent.
 */
function registerLanding(ph: typeof posthog) {
  if (!landingSource) return
  ph.register_for_session({ landing_source: landingSource })
  ph.setPersonProperties(undefined, { first_landing_source: landingSource })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The visitor's anonymous PostHog id, sent with gift and tribute checkouts so
 * the server can record a logged-out purchase against the visit it came from.
 *
 * Only the random id PostHog made for this browser: never an email, name or
 * account id. Undefined (and checkout carries on exactly as before) unless
 * analytics cookies were accepted, PostHog is running and not opted out, and
 * the visitor hasn't been identified (logged in). Never throws.
 */
export function anonymousAnalyticsId(): string | undefined {
  try {
    if (!initialised || !getConsent()?.analytics) return undefined
    if (posthog.has_opted_out_capturing()) return undefined
    if (posthog.get_property('$user_state') === 'identified') return undefined
    const id = posthog.get_distinct_id()
    return typeof id === 'string' && UUID.test(id) ? id : undefined
  } catch {
    return undefined
  }
}

/**
 * Fields for every checkout request (story, print, gift, tribute). With
 * analytics consent: analyticsConsent: true, plus the anonymous id if not
 * logged in. Without consent, or if anything goes wrong: nothing, and the
 * server then doesn't send the purchase to PostHog. Never throws.
 */
export function analyticsCheckoutFields(): { analyticsConsent?: true; analyticsId?: string } {
  try {
    if (!initialised || !getConsent()?.analytics || posthog.has_opted_out_capturing()) return {}
    const id = anonymousAnalyticsId()
    return id ? { analyticsConsent: true, analyticsId: id } : { analyticsConsent: true }
  } catch {
    return {}
  }
}

/**
 * Deletes PostHog cookies and storage left from before a "Reject". Keeps
 * PostHog's own opt-in/out flag so the opt-out sticks.
 */
function clearPostHogStorage() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('ph_') && !key.includes('opt_in_out')) localStorage.removeItem(key)
    }
  } catch {
    // storage blocked: nothing to clear
  }
  for (const part of document.cookie.split(';')) {
    const name = part.split('=')[0].trim()
    if (name.startsWith('ph_') && name.endsWith('_posthog')) {
      const expire = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
      document.cookie = expire
      document.cookie = `${expire}; domain=.${location.hostname.replace(/^www\./, '')}`
    }
  }
}

function init(persistent: boolean) {
  posthog.init(posthogToken, {
    api_host: posthogHost,
    autocapture: true,
    capture_pageview: true,
    capture_pageleave: true,
    persistence: persistent ? 'localStorage+cookie' : 'memory',
    // Session replay stays off in code, whatever the PostHog dashboard says.
    // It records far more than page views, and the privacy policy doesn't cover it.
    disable_session_recording: true,
    loaded: (ph) => {
      // Someone who rejected earlier and has now accepted: clear the old opt-out.
      if (persistent && ph.has_opted_out_capturing()) ph.opt_in_capturing()

      // UTM super-properties and landing source only with consent.
      if (persistent) {
        registerUtm(posthog)
        registerLanding(posthog)
      }

      if (import.meta.env.DEV) {
        ph.debug()
      }
    },
  })
  initialised = true
}

/** Called once from main.ts on page load. */
export function initPostHog() {
  if (!posthogToken || !posthogHost) {
    console.warn('PostHog is not configured. Missing env vars.')
    return
  }

  const consent = getConsent()

  if (consent?.analytics) {
    init(true)
  } else if (!consent && TRACK_BEFORE_CONSENT) {
    init(false)
  }
  // Rejected, or no choice with strict mode → don't load PostHog at all.
}

/** Called by the cookie banner whenever the user makes or changes a choice. */
export function applyAnalyticsConsent(analytics: boolean) {
  if (!posthogToken || !posthogHost) return

  if (analytics) {
    if (!initialised) {
      init(true)
    } else {
      posthog.set_config({ persistence: 'localStorage+cookie' })
      posthog.opt_in_capturing()
      registerUtm(posthog)
      registerLanding(posthog)
      posthog.capture('$pageview')
    }
    return
  }

  if (initialised) {
    posthog.opt_out_capturing()
    posthog.set_config({ persistence: 'memory' })
  }
  // Even if PostHog never loaded this visit, an earlier "Accept" may have left
  // cookies behind.
  clearPostHogStorage()
}

export { posthog }