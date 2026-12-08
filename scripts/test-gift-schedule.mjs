// Tests for scheduled gift delivery: UK-time maths, validation, the emails,
// and the send / fail / retry logic (against a stand-in database and Resend).
//
//   npm run test:gifts
//
// The real overlap-safety (two cron runs claiming the same row) depends on
// Postgres and is tested against Supabase, not here.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const sched = require('../server/giftSchedule.js')
const delivery = require('../server/giftDelivery.js')
const browser = await import('../src/lib/giftSchedule.ts')

let passed = 0
let failed = 0
async function test(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  ok   ${name}`)
  } catch (err) {
    failed++
    console.log(`  FAIL ${name}\n       ${err.message.split('\n').join('\n       ')}`)
  }
}

const iso = (d) => (d ? d.toISOString() : d)

console.log('\nUK time → UTC')

await test('winter: 7am on Christmas Day is 07:00 UTC', () => {
  assert.equal(iso(sched.londonToUtc('2026-12-25', '07:00')), '2026-12-25T07:00:00.000Z')
})
await test('summer: 7am in July is 06:00 UTC', () => {
  assert.equal(iso(sched.londonToUtc('2027-07-01', '07:00')), '2027-07-01T06:00:00.000Z')
})
await test('clocks go forward (28 Mar 2027): 7am is 06:00 UTC', () => {
  assert.equal(iso(sched.londonToUtc('2027-03-28', '07:00')), '2027-03-28T06:00:00.000Z')
})
await test('clocks go forward: 01:30 does not exist, rejected', () => {
  assert.equal(sched.londonToUtc('2027-03-28', '01:30'), null)
})
await test('day before clocks go forward: still GMT', () => {
  assert.equal(iso(sched.londonToUtc('2027-03-27', '07:00')), '2027-03-27T07:00:00.000Z')
})
await test('clocks go back (31 Oct 2027): 7am is 07:00 UTC', () => {
  assert.equal(iso(sched.londonToUtc('2027-10-31', '07:00')), '2027-10-31T07:00:00.000Z')
})
await test("Mother's Day 2027 (7 Mar): 7am is 07:00 UTC", () => {
  assert.equal(iso(sched.londonToUtc('2027-03-07', '07:00')), '2027-03-07T07:00:00.000Z')
})
await test('invalid dates and formats are rejected', () => {
  for (const [d, t] of [['2026-02-31', '07:00'], ['2026-13-01', '07:00'], ['25/12/2026', '07:00'],
    ['2026-12-25', '7am'], ['2026-12-25', '24:00'], ['', ''], [undefined, undefined]]) {
    assert.equal(sched.londonToUtc(d, t), null, `${d} ${t}`)
  }
})
await test('formatLondon reads naturally', () => {
  assert.equal(sched.formatLondon(new Date('2026-12-25T07:00:00Z')), '7:00am on Friday 25 December 2026')
  assert.equal(sched.formatLondon(new Date('2027-07-01T11:00:00Z')), '12:00pm on Thursday 1 July 2027')
})

console.log('\nValidation (server)')

const now = new Date('2026-12-08T15:30:00Z') // Tue 8 Dec 2026, 3:30pm UK
const good = {
  deliveryMode: 'scheduled', buyerEmail: 'buyer@example.com', recipientEmail: 'mum@example.com',
  buyerDisplayName: 'Sarah', deliverDate: '2026-12-25', deliverTime: '07:00', giftMessage: 'Love you',
}

await test('"send to me" (no deliveryMode) is accepted unchanged', () => {
  assert.deepEqual(sched.parseGiftDelivery({ giftMessage: 'hi' }, now), { ok: true, scheduled: false })
})
await test('a valid schedule returns the UTC instant', () => {
  const r = sched.parseGiftDelivery(good, now)
  assert.equal(r.ok, true)
  assert.equal(r.scheduled, true)
  assert.equal(iso(r.deliverAt), '2026-12-25T07:00:00.000Z')
  assert.equal(r.recipientEmail, 'mum@example.com')
  assert.equal(r.buyerDisplayName, 'Sarah')
})
await test('earlier today (UK) is rejected', () => {
  const r = sched.parseGiftDelivery({ ...good, deliverDate: '2026-12-08', deliverTime: '15:00' }, now)
  assert.equal(r.ok, false)
  assert.match(r.error, /future/)
})
await test('later today (UK) is accepted', () => {
  assert.equal(sched.parseGiftDelivery({ ...good, deliverDate: '2026-12-08', deliverTime: '16:00' }, now).ok, true)
})
await test('exactly 12 months ahead is accepted, a day more is not', () => {
  assert.equal(sched.parseGiftDelivery({ ...good, deliverDate: '2027-12-08' }, now).ok, true)
  const r = sched.parseGiftDelivery({ ...good, deliverDate: '2027-12-09' }, now)
  assert.equal(r.ok, false)
  assert.match(r.error, /12 months/)
})
await test('bad recipient email, missing name, missing buyer email are rejected', () => {
  assert.match(sched.parseGiftDelivery({ ...good, recipientEmail: 'mum@' }, now).error, /their email/)
  assert.match(sched.parseGiftDelivery({ ...good, buyerDisplayName: '  ' }, now).error, /your name/)
  assert.match(sched.parseGiftDelivery({ ...good, buyerEmail: '' }, now).error, /your email/)
})
await test('message over 500 characters is rejected in both modes', () => {
  const long = 'x'.repeat(501)
  assert.match(sched.parseGiftDelivery({ giftMessage: long }, now).error, /500/)
  assert.match(sched.parseGiftDelivery({ ...good, giftMessage: long }, now).error, /500/)
  assert.equal(sched.parseGiftDelivery({ giftMessage: 'x'.repeat(500) }, now).ok, true)
})
await test('display name loses header-breaking characters', () => {
  const r = sched.parseGiftDelivery({ ...good, buyerDisplayName: 'Sarah "Sal" <x>\nBcc: a@b.c' }, now)
  assert.equal(r.buyerDisplayName, 'Sarah Sal x Bcc: a@b.c')
})

console.log('\nBrowser helpers agree with the server')

await test('today and latest date match', () => {
  for (const d of [now, new Date('2027-06-30T23:30:00Z'), new Date('2028-02-29T12:00:00Z')]) {
    assert.equal(browser.londonToday(d), sched.londonToday(d))
    assert.equal(browser.latestDate(d), sched.latestDate(d))
  }
})
await test('"in the future" matches the server, including around midnight UK in summer', () => {
  const at = new Date('2027-06-30T23:30:00Z') // 00:30 on 1 July UK
  for (const [date, time] of [['2027-06-30', '23:00'], ['2027-07-01', '00:00'], ['2027-07-01', '06:00']]) {
    const server = sched.londonToUtc(date, time).getTime() > at.getTime()
    assert.equal(browser.isFutureLondon(date, time, at), server, `${date} ${time}`)
  }
})
await test('summary wording', () => {
  assert.equal(browser.describeDelivery('2026-12-25', '07:00', now), '7:00am on Friday 25 December')
  assert.equal(browser.describeDelivery('2027-03-07', '12:00', now), '12:00pm on Sunday 7 March 2027')
})
await test('time options run 6am to 9pm and include 7am', () => {
  assert.equal(browser.DELIVERY_TIMES[0].label, '6:00am')
  assert.equal(browser.DELIVERY_TIMES.at(-1).label, '9:00pm')
  assert.ok(browser.DELIVERY_TIMES.some((t) => t.value === '07:00'))
})
await test('email check matches', () => {
  for (const e of ['a@b.co', 'mum@example.com', 'mum@', '@x.com', 'a b@c.com', 'a@b', 'a@b.c']) {
    assert.equal(browser.isEmail(e), sched.isEmail(e), e)
  }
})

console.log('\nEmails')

await test('recipient email: subject, escaping, link, no marketing', () => {
  const e = delivery.recipientGiftEmail({
    buyerName: 'Sarah', recipientName: '<b>Mum</b>', giftMessage: 'Line one\n<script>x</script>',
    redemptionUrl: 'https://tellmeyourstory.uk/gift/redeem/abc',
  })
  assert.equal(e.subject, 'A gift from Sarah: tell your story')
  assert.ok(!e.html.includes('<script>'), 'message not escaped')
  assert.ok(!e.html.includes('<b>Mum</b>'), 'name not escaped')
  assert.ok(e.html.includes('Line one<br>&lt;script&gt;'))
  assert.ok(e.html.includes('href="https://tellmeyourstory.uk/gift/redeem/abc"'))
  assert.ok(!/unsubscribe|newsletter|£/i.test(e.html), 'marketing content')
  assert.ok(e.text.includes('https://tellmeyourstory.uk/gift/redeem/abc'))
})
await test('buyer confirmation: plain gift unchanged in substance, escaped', () => {
  const e = delivery.buyerConfirmationEmail({
    recipientName: 'Mum & Dad', giftMessage: '"hi"', redemptionUrl: 'https://x/gift/redeem/t', schedule: null,
  })
  assert.equal(e.subject, '🎁 Your gift for Mum & Dad is ready')
  assert.ok(e.html.includes('Mum &amp; Dad'))
  assert.ok(e.html.includes('Share the link below'))
  assert.ok(!e.html.includes('Delivery'))
})
await test('buyer confirmation: scheduled says who, when, and how to change it', () => {
  const e = delivery.buyerConfirmationEmail({
    recipientName: 'Mum', giftMessage: '', redemptionUrl: 'https://x/gift/redeem/t',
    schedule: { recipientEmail: 'mum@example.com', deliverAt: new Date('2026-12-25T07:00:00Z'), sendingNow: false },
  })
  assert.ok(e.html.includes('mum@example.com'))
  assert.ok(e.html.includes('7:00am on Friday 25 December 2026'))
  assert.ok(e.html.includes('reply to this email'))
  assert.ok(e.html.includes('backup'))
})
await test('buyer confirmation: past date says it is going now', () => {
  const e = delivery.buyerConfirmationEmail({
    recipientName: 'Mum', giftMessage: '', redemptionUrl: 'https://x',
    schedule: { recipientEmail: 'mum@example.com', deliverAt: new Date('2020-01-01'), sendingNow: true },
  })
  assert.ok(e.html.includes('now'))
})

console.log('\nDelivery (stand-in database and Resend)')

/** Minimal stand-in for supabase-js: records each query, answers from `claimRows`. */
function fakeSupabase(claimRows, { updateError = null } = {}) {
  const calls = []
  return {
    calls,
    from(table) {
      const q = { table, op: 'select', filters: [], values: null }
      const builder = {
        select() { if (q.op !== 'update') q.op = 'select'; else q.returning = true; return builder },
        update(values) { q.op = 'update'; q.values = values; return builder },
        not(...a) { q.filters.push(['not', ...a]); return builder },
        lte(...a) { q.filters.push(['lte', ...a]); return builder },
        lt(...a) { q.filters.push(['lt', ...a]); return builder },
        is(...a) { q.filters.push(['is', ...a]); return builder },
        or(...a) { q.filters.push(['or', ...a]); return builder },
        eq(...a) { q.filters.push(['eq', ...a]); return builder },
        then(resolve) {
          calls.push(q)
          const isClaim = q.op === 'select' || q.returning
          resolve(isClaim ? { data: claimRows, error: null } : { data: null, error: updateError })
        },
      }
      return builder
    },
  }
}

function fakeResend(result) {
  const sent = []
  return {
    sent,
    emails: {
      async send(payload, options) {
        sent.push({ payload, options })
        if (result instanceof Error) throw result
        return result
      },
    },
  }
}

const gift = {
  token: 'tok123', stripe_session_id: 'cs_test_1', recipient_email: 'mum@example.com',
  recipient_name: 'Mum', buyer_email: 'buyer@example.com', buyer_display_name: 'Sarah',
  gift_message: 'Happy Christmas', deliver_at: '2026-12-25T07:00:00Z', delivery_attempts: 0,
}

await test('success: sends once, to the recipient, reply-to buyer, then marks delivered', async () => {
  const db = fakeSupabase([gift])
  const resend = fakeResend({ data: { id: 're_1' }, error: null })
  const r = await delivery.deliverDueGifts({ supabaseAdmin: db, resend, frontendUrl: 'https://tellmeyourstory.uk' })
  assert.deepEqual(r, { due: 1, sent: 1, failed: 0 })
  assert.equal(resend.sent.length, 1)
  const { payload, options } = resend.sent[0]
  assert.equal(payload.to, 'mum@example.com')
  assert.equal(payload.replyTo, 'buyer@example.com')
  assert.equal(payload.from, 'Sarah via Tell Me Your Story <gifts@tellmeyourstory.uk>')
  assert.ok(payload.html.includes('https://tellmeyourstory.uk/gift/redeem/tok123'))
  assert.equal(options.idempotencyKey, 'gift-delivery/cs_test_1/0')
  const mark = db.calls.at(-1)
  assert.equal(mark.op, 'update')
  assert.ok(mark.values.delivered_at)
  assert.equal(mark.values.delivery_claimed_at, null)
  assert.deepEqual(mark.filters, [['eq', 'token', 'tok123']])
})

await test('claim query only takes due, unsent, unclaimed-or-stale rows under the attempt limit', async () => {
  const db = fakeSupabase([])
  const at = new Date('2026-12-25T07:05:00Z')
  await delivery.deliverDueGifts({ supabaseAdmin: db, resend: fakeResend({}), frontendUrl: 'x', now: at })
  const claim = db.calls[0]
  assert.equal(claim.op, 'update')
  assert.equal(claim.values.delivery_claimed_at, at.toISOString())
  assert.deepEqual(claim.filters, [
    ['not', 'deliver_at', 'is', null],
    ['lte', 'deliver_at', '2026-12-25T07:05:00.000Z'],
    ['is', 'delivered_at', null],
    ['lt', 'delivery_attempts', delivery.MAX_ATTEMPTS],
    ['or', 'delivery_claimed_at.is.null,delivery_claimed_at.lt."2026-12-25T06:50:00.000Z"'],
  ])
})

await test('Resend { error }: not marked delivered, attempt counted, error kept, claim released', async () => {
  const db = fakeSupabase([{ ...gift, delivery_attempts: 2 }])
  const resend = fakeResend({ data: null, error: { name: 'validation_error', message: 'Invalid to address' } })
  const r = await delivery.deliverDueGifts({ supabaseAdmin: db, resend, frontendUrl: 'x' })
  assert.deepEqual(r, { due: 1, sent: 0, failed: 1 })
  assert.equal(resend.sent[0].options.idempotencyKey, 'gift-delivery/cs_test_1/2')
  const upd = db.calls.at(-1)
  assert.equal(upd.values.delivery_attempts, 3)
  assert.equal(upd.values.delivery_claimed_at, null)
  assert.match(upd.values.last_delivery_error, /Invalid to address/)
  assert.equal(upd.values.delivered_at, undefined)
})

await test('Resend throws (network): treated as a failure, not as sent', async () => {
  const db = fakeSupabase([gift])
  const r = await delivery.deliverDueGifts({ supabaseAdmin: db, resend: fakeResend(new Error('fetch failed')), frontendUrl: 'x' })
  assert.deepEqual(r, { due: 1, sent: 0, failed: 1 })
  assert.match(db.calls.at(-1).values.last_delivery_error, /fetch failed/)
})

await test('dry run claims nothing and sends nothing', async () => {
  const db = fakeSupabase([gift])
  const resend = fakeResend({ data: { id: 'x' }, error: null })
  const r = await delivery.deliverDueGifts({ supabaseAdmin: db, resend, frontendUrl: 'x', dryRun: true })
  assert.equal(r.due, 1)
  assert.equal(r.sent, 0)
  assert.equal(resend.sent.length, 0)
  assert.equal(db.calls.length, 1)
  assert.equal(db.calls[0].op, 'select')
})

await test('webhook path: token limits the claim to that one gift', async () => {
  const db = fakeSupabase([])
  await delivery.deliverDueGifts({ supabaseAdmin: db, resend: fakeResend({}), frontendUrl: 'x', token: 'tok123' })
  assert.deepEqual(db.calls[0].filters.at(-1), ['eq', 'token', 'tok123'])
})

console.log(`\n${passed} passed, ${failed} failed\n`)
process.exit(failed ? 1 : 0)
