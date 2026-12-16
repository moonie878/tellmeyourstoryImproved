// Tests for the Google AI / Google search landing sort (src/lib/landingSource.ts)
// and the server's check on the anonymous analytics id sent with checkouts.
//
//   npm run test:landing

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { classifyLanding, isGoogleReferrer } = await import('../src/lib/landingSource.ts')

let passed = 0
let failed = 0
function test(name, fn) {
  try {
    fn()
    passed++
    console.log(`  ok   ${name}`)
  } catch (err) {
    failed++
    console.log(`  FAIL ${name}\n       ${err.message.split('\n').join('\n       ')}`)
  }
}

const SITE = 'https://tellmeyourstory.uk'
const AI = `${SITE}/gift?googsrc=ai-uk`

console.log('Google AI')
test('tag + google.com', () => assert.equal(classifyLanding(AI, 'https://www.google.com/'), 'google_ai'))
test('tag + google.co.uk', () => assert.equal(classifyLanding(AI, 'https://www.google.co.uk/'), 'google_ai'))
test('tag + google.com without www', () => assert.equal(classifyLanding(AI, 'https://google.com/'), 'google_ai'))
test('tag + Google Android app', () => assert.equal(classifyLanding(AI, 'android-app://com.google.android.googlequicksearchbox/'), 'google_ai'))
test('tag among other params', () => assert.equal(classifyLanding(`${SITE}/?a=1&googsrc=ai-uk&b=2`, 'https://www.google.co.uk/'), 'google_ai'))
test('tag + utm still Google AI', () => assert.equal(classifyLanding(`${AI}&utm_source=x`, 'https://www.google.com/'), 'google_ai'))

console.log('Shared links and other sites are not counted')
test('tag, no referrer (shared link)', () => assert.equal(classifyLanding(AI, ''), null))
test('tag, from Facebook', () => assert.equal(classifyLanding(AI, 'https://www.facebook.com/'), null))
test('tag, from WhatsApp web', () => assert.equal(classifyLanding(AI, 'https://web.whatsapp.com/'), null))
test('tag, from our own site', () => assert.equal(classifyLanding(AI, `${SITE}/pricing`), null))
test('lookalike domain google.com.evil.example', () => assert.equal(isGoogleReferrer('https://google.com.evil.example/'), false))
test('lookalike domain notgoogle.com', () => assert.equal(isGoogleReferrer('https://notgoogle.com/'), false))
test('google.de is not counted (UK only: .com and .co.uk)', () => assert.equal(isGoogleReferrer('https://www.google.de/'), false))
test('other Android app', () => assert.equal(isGoogleReferrer('android-app://com.facebook.katana/'), false))
test('garbage referrer', () => assert.equal(isGoogleReferrer('not a url'), false))
test('wrong tag value', () => assert.equal(classifyLanding(`${SITE}/?googsrc=ai-us`, 'https://www.google.com/'), null))

console.log('Google search')
test('Google, no tags', () => assert.equal(classifyLanding(`${SITE}/storyworth-alternative`, 'https://www.google.co.uk/'), 'google_search'))
test('Google app, no tags', () => assert.equal(classifyLanding(SITE + '/', 'android-app://com.google.android.googlequicksearchbox/'), 'google_search'))
test('Google + gclid (paid) is not search', () => assert.equal(classifyLanding(`${SITE}/?gclid=abc`, 'https://www.google.com/'), null))
test('Google + gbraid (paid) is not search', () => assert.equal(classifyLanding(`${SITE}/?gbraid=abc`, 'https://www.google.com/'), null))
test('Google + utm is not search', () => assert.equal(classifyLanding(`${SITE}/?utm_source=newsletter`, 'https://www.google.com/'), null))
test('Google + UTM in capitals is not search', () => assert.equal(classifyLanding(`${SITE}/?UTM_Source=x`, 'https://www.google.com/'), null))
test('no referrer, no tags', () => assert.equal(classifyLanding(SITE + '/', ''), null))

const require = createRequire(import.meta.url)
const { cleanAnalyticsId: clean, analyticsMetadata, purchaseDistinctId } = require('../server/analyticsId.js')
const ID = '019b2c3d-4e5f-7a8b-9c0d-1e2f3a4b5c6d'
const USER = '00000000-0000-4000-8000-000000000001'

console.log('Server accepts only a UUID as the analytics id')
test('PostHog anonymous id (UUIDv7) accepted', () => assert.equal(clean(ID), ID))
test('email refused', () => assert.equal(clean('someone@example.com'), null))
test('name refused', () => assert.equal(clean('Mark Griffiths'), null))
test('UUID with extra text refused', () => assert.equal(clean(`${ID} x@y.z`), null))
test('UUID with newline refused', () => assert.equal(clean(`${ID}\n`), null))
test('missing refused', () => assert.equal(clean(undefined), null))
test('number refused', () => assert.equal(clean(12345), null))
test('object refused', () => assert.equal(clean({ id: 'x' }), null))

console.log('Checkout metadata')
test('consent + logged out: consent and the id', () => assert.deepEqual(analyticsMetadata({ analyticsConsent: true, analyticsId: ID }), { analyticsConsent: 'yes', analyticsId: ID }))
test('consent + logged in: consent only', () => assert.deepEqual(analyticsMetadata({ analyticsConsent: true }), { analyticsConsent: 'yes' }))
test('no consent: nothing', () => assert.deepEqual(analyticsMetadata({}), {}))
test('no body: nothing', () => assert.deepEqual(analyticsMetadata(undefined), {}))
test('consent as the text "true" is not consent', () => assert.deepEqual(analyticsMetadata({ analyticsConsent: 'true' }), {}))
test('email as id: dropped, adds nothing', () => assert.deepEqual(analyticsMetadata({ analyticsId: 'a@b.com' }), {}))
test('consent + email as id: consent only, email dropped', () => assert.deepEqual(analyticsMetadata({ analyticsConsent: true, analyticsId: 'a@b.com' }), { analyticsConsent: 'yes' }))

console.log('Webhook: sent to PostHog only with consent, never under an email')
const meta = (body) => analyticsMetadata(body)   // what Stripe would hand back
test('consent + logged out: sent under the anonymous id', () => assert.equal(purchaseDistinctId({ metadata: meta({ analyticsConsent: true, analyticsId: ID }) }), ID))
test('consent + logged in: sent under the user id', () => assert.equal(purchaseDistinctId({ userId: USER, metadata: meta({ analyticsConsent: true }) }), USER))
test('consent + logged in + an id too: the user id wins', () => assert.equal(purchaseDistinctId({ userId: USER, metadata: meta({ analyticsConsent: true, analyticsId: ID }) }), USER))
test('no consent, logged in: not sent', () => assert.equal(purchaseDistinctId({ userId: USER, metadata: meta({}) }), null))
test('no consent, logged out: not sent', () => assert.equal(purchaseDistinctId({ metadata: meta({}) }), null))
test('no metadata at all (checkout from before the deploy): not sent', () => assert.equal(purchaseDistinctId({ userId: USER }), null))
test('missing id: consent but logged out and no id: not sent', () => assert.equal(purchaseDistinctId({ metadata: meta({ analyticsConsent: true }) }), null))
test('missing id: bad id in metadata, no consent flag: not sent', () => assert.equal(purchaseDistinctId({ metadata: { analyticsId: 'junk' } }), null))
test('never an email: email in the id field', () => assert.equal(purchaseDistinctId({ metadata: { analyticsConsent: 'yes', analyticsId: 'a@b.com' } }), null))
test('never an email: email as the user id', () => assert.equal(purchaseDistinctId({ userId: 'a@b.com', metadata: { analyticsConsent: 'yes' } }), null))
test('never an email: buyer email is ignored entirely', () => assert.equal(purchaseDistinctId({ metadata: { buyerEmail: 'a@b.com' }, buyerEmail: 'a@b.com' }), null))

// The webhook itself: no email can reach PostHog's distinct_id.
console.log('Webhook code')
const serverSrc = (await import('node:fs')).readFileSync(new URL('../server/server.js', import.meta.url), 'utf8')
const hook = serverSrc.slice(serverSrc.indexOf('// ── Analytics: one purchase_completed'), serverSrc.indexOf('// ── Gift purchase'))
test('purchase block found', () => assert.ok(hook.length > 200))
test('distinct id comes only from purchaseDistinctId', () => assert.match(hook, /distinctId: trackingId,/))
test('no email used in the purchase block', () => assert.doesNotMatch(hook.replace(/\/\/.*$/gm, ''), /email/i))
test('skips when there is no consent', () => assert.match(hook, /else if \(!trackingId\)/))
test('all four checkouts store consent', () => assert.equal(serverSrc.split('...analyticsMetadata(req.body)').length - 1, 4))

// Dashboard: the Traffic card's Google AI / search rows, with fake PostHog replies.
console.log('Dashboard Traffic card (fake PostHog)')
const { makeOutside } = require('../server/dashboard.js')
const env = { POSTHOG_PERSONAL_API_KEY: 'fake', POSTHOG_PROJECT_ID: '1', POSTHOG_HOST: 'https://eu.i.posthog.com' }
async function runTraffic(reply) {
  const realFetch = globalThis.fetch
  const sent = []
  globalThis.fetch = async (url, opts) => {
    const sql = JSON.parse(opts.body).query.query
    sent.push({ url: String(url), sql })
    const r = reply(sql)
    if (r instanceof Error) return { ok: false, status: 500, json: async () => ({}) }
    return { ok: true, status: 200, json: async () => ({ results: r }) }
  }
  try {
    return { out: await makeOutside({ env }).traffic(), sent }
  } finally {
    globalThis.fetch = realFetch
  }
}
const normal = (sql) => {
  if (sql.includes('count(distinct toString(properties.$session_id))')) return [['google_ai', 12], ['google_search', 40]]
  if (sql.includes('groupArrayIf')) return [['google_ai', 3, 2], ['google_search', 5, 1]]
  if (sql.includes('$pathname')) return [['/gift', 9]]
  if (sql.includes('as source')) return [['www.google.com', 7]]
  return [[2, 30]]
}
const tests = []
tests.push(['rows: Google AI then Google search, with visits, sign-ups, orders', async () => {
  const { out } = await runTraffic(normal)
  assert.deepEqual(out.google, [
    { source: 'google_ai', label: 'Google AI', visits: 12, signups: 3, orders: 2 },
    { source: 'google_search', label: 'Google search', visits: 40, signups: 5, orders: 1 },
  ])
  assert.equal(out.visitors7, 30)
}])
tests.push(['no data yet: both rows show 0', async () => {
  const { out } = await runTraffic((sql) => (sql.includes('landing_source') ? [] : normal(sql)))
  assert.deepEqual(out.google.map((g) => [g.label, g.visits, g.signups, g.orders]), [['Google AI', 0, 0, 0], ['Google search', 0, 0, 0]])
}])
tests.push(['Google query fails: rest of the card still shows, google is null', async () => {
  const { out } = await runTraffic((sql) => (sql.includes('landing_source') ? new Error('x') : normal(sql)))
  assert.equal(out.connected, true)
  assert.equal(out.google, null)
  assert.equal(out.topPages[0].path, '/gift')
}])
tests.push(['queries: 30-day window, API host, landing_source only', async () => {
  const { sent } = await runTraffic(normal)
  const g = sent.filter((s) => s.sql.includes('landing_source'))
  assert.equal(g.length, 2)
  assert.ok(sent.every((s) => s.url.startsWith('https://eu.posthog.com/api/projects/1/query/')))
  const since = Number(g[0].sql.match(/fromUnixTimestamp\((\d+)\)/)[1])
  const days = (Date.now() / 1000 - since) / 86400
  assert.ok(days > 29.99 && days < 30.01, `window is ${days} days`)
  assert.ok(g[1].sql.includes("event in ('$pageview', 'signup_completed', 'purchase_completed')"))
}])
for (const [name, fn] of tests) {
  try { await fn(); passed++; console.log(`  ok   ${name}`) } catch (err) { failed++; console.log(`  FAIL ${name}\n       ${err.message}`) }
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
