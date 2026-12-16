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
const { cleanAnalyticsId: clean, analyticsIdMetadata, purchaseDistinctId } = require('../server/analyticsId.js')
const ID = '019b2c3d-4e5f-7a8b-9c0d-1e2f3a4b5c6d'

console.log('Server accepts only a UUID as the analytics id')
test('PostHog anonymous id (UUIDv7) accepted', () => assert.equal(clean(ID), ID))
test('email refused', () => assert.equal(clean('someone@example.com'), null))
test('name refused', () => assert.equal(clean('Mark Griffiths'), null))
test('UUID with extra text refused', () => assert.equal(clean(`${ID} x@y.z`), null))
test('UUID with newline refused', () => assert.equal(clean(`${ID}\n`), null))
test('missing refused', () => assert.equal(clean(undefined), null))
test('number refused', () => assert.equal(clean(12345), null))
test('object refused', () => assert.equal(clean({ id: 'x' }), null))
test('checkout metadata: valid id added', () => assert.deepEqual(analyticsIdMetadata({ analyticsId: ID }), { analyticsId: ID }))
test('checkout metadata: email adds nothing', () => assert.deepEqual(analyticsIdMetadata({ analyticsId: 'a@b.com' }), {}))
test('checkout metadata: no id adds nothing', () => assert.deepEqual(analyticsIdMetadata({}), {}))
test('checkout metadata: no body adds nothing', () => assert.deepEqual(analyticsIdMetadata(undefined), {}))

console.log('Webhook: who the purchase is recorded against')
test('logged-in user wins', () => assert.equal(purchaseDistinctId({ userId: 'user-1', metadata: { analyticsId: ID }, buyerEmail: 'a@b.com' }), 'user-1'))
test('logged out with id: the anonymous id', () => assert.equal(purchaseDistinctId({ metadata: { analyticsId: ID }, buyerEmail: 'a@b.com' }), ID))
test('logged out, no id: email, as before', () => assert.equal(purchaseDistinctId({ metadata: {}, buyerEmail: 'a@b.com' }), 'a@b.com'))
test('logged out, bad id in metadata: email, as before', () => assert.equal(purchaseDistinctId({ metadata: { analyticsId: 'junk' }, buyerEmail: 'a@b.com' }), 'a@b.com'))
test('no metadata at all: email, as before', () => assert.equal(purchaseDistinctId({ buyerEmail: 'a@b.com' }), 'a@b.com'))
test('nothing: null (event skipped, as before)', () => assert.equal(purchaseDistinctId({ metadata: {} }), null))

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
