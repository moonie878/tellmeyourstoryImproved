/**
 * Where this visit came from, for the "Google AI" and "Google search" rows on
 * the admin dashboard (Traffic card) and the landing_source property in PostHog.
 *
 *   google_ai      landing URL has googsrc=ai-uk AND the referrer is Google.
 *                  A shared link with the tag has no Google referrer, so it
 *                  isn't counted.
 *   google_search  referrer is Google, with no googsrc, ad (gclid/gbraid/
 *                  wbraid) or utm_ tags on the landing URL.
 *
 * "Google" means google.com, google.co.uk (any subdomain, e.g. www.) and the
 * Google app on Android, which sends android-app://com.google.android.googlequicksearchbox/.
 *
 * Worked out once, when the page first loads (before the router can change
 * the address), and kept in memory only. posthog.ts sends it to PostHog only
 * after the visitor accepts analytics cookies.
 */

export type LandingSource = 'google_ai' | 'google_search'

const GOOGLE_WEB_HOST = /(^|\.)google\.(com|co\.uk)$/i
const GOOGLE_ANDROID_APP = 'com.google.android.googlequicksearchbox'
const AD_PARAMS = ['gclid', 'gbraid', 'wbraid', 'dclid']

export function isGoogleReferrer(referrer: string): boolean {
  if (!referrer) return false
  try {
    const u = new URL(referrer)
    if (u.protocol === 'http:' || u.protocol === 'https:') return GOOGLE_WEB_HOST.test(u.hostname)
    if (u.protocol === 'android-app:') return u.hostname.toLowerCase() === GOOGLE_ANDROID_APP
    return false
  } catch {
    return false
  }
}

export function classifyLanding(url: string, referrer: string): LandingSource | null {
  if (!isGoogleReferrer(referrer)) return null
  let params: URLSearchParams
  try {
    params = new URL(url).searchParams
  } catch {
    return null
  }
  if (params.get('googsrc') === 'ai-uk') return 'google_ai'
  if (params.has('googsrc')) return null
  if (AD_PARAMS.some((p) => params.has(p))) return null
  if ([...params.keys()].some((k) => k.toLowerCase().startsWith('utm_'))) return null
  return 'google_search'
}

/** This page load's source, or null. */
export const landingSource: LandingSource | null =
  typeof window === 'undefined' ? null : classifyLanding(window.location.href, document.referrer)
