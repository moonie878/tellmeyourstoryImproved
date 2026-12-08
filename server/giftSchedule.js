/*
 * giftSchedule.js — UK-time maths and validation for scheduled gifts.
 *
 * The buyer picks a date and an hour in UK time (Europe/London). We store the
 * matching UTC instant in gift_purchases.deliver_at. Doing the conversion here,
 * on the server, means the buyer's own computer clock and time zone can't move
 * the delivery time.
 *
 * src/lib/giftSchedule.ts mirrors the parts the browser needs for instant
 * feedback. This file is the one that decides. scripts/test-gift-schedule.mjs
 * tests both and checks they agree.
 */

const TZ = 'Europe/London'
const MESSAGE_MAX = 500          // Stripe metadata values are capped at 500 characters
const NAME_MAX = 60

const londonFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  hourCycle: 'h23',
})

/** Wall-clock parts of an instant, as seen in the UK. */
function londonParts(date) {
  const p = Object.fromEntries(londonFormat.formatToParts(date).map((x) => [x.type, x.value]))
  return {
    year: Number(p.year), month: Number(p.month), day: Number(p.day),
    hour: Number(p.hour), minute: Number(p.minute), second: Number(p.second),
  }
}

/** UK offset from UTC at an instant, in ms (0 in winter, +1h in summer). */
function londonOffsetMs(utcMs) {
  const p = londonParts(new Date(utcMs))
  const asIfUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asIfUtc - Math.floor(utcMs / 1000) * 1000
}

/**
 * "2026-12-25" + "07:00" in UK time → Date (UTC instant), or null if invalid.
 * Also null for a time that doesn't exist in the UK (the hour skipped when the
 * clocks go forward).
 */
function londonToUtc(dateStr, timeStr) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''))
  const t = /^(\d{2}):(\d{2})$/.exec(String(timeStr || ''))
  if (!d || !t) return null
  const [y, mo, da, h, mi] = [d[1], d[2], d[3], t[1], t[2]].map(Number)
  if (mo < 1 || mo > 12 || da < 1 || da > 31 || h > 23 || mi > 59) return null

  const naive = Date.UTC(y, mo - 1, da, h, mi)
  let utc = naive - londonOffsetMs(naive)
  utc = naive - londonOffsetMs(utc)        // second pass settles clock-change days

  // Round trip: rejects 31 February and the missing hour in March.
  const back = londonParts(new Date(utc))
  if (back.year !== y || back.month !== mo || back.day !== da || back.hour !== h || back.minute !== mi) return null
  return new Date(utc)
}

const pad = (n) => String(n).padStart(2, '0')

/** Today's date in the UK, "YYYY-MM-DD". */
function londonToday(now = new Date()) {
  const p = londonParts(now)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/** The latest date a gift can be scheduled for: the same day next year (UK). */
function latestDate(now = new Date()) {
  const p = londonParts(now)
  const day = p.month === 2 && p.day === 29 ? 28 : p.day
  return `${p.year + 1}-${pad(p.month)}-${pad(day)}`
}

function isEmail(value) {
  const s = String(value || '').trim()
  return s.length <= 254 && /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:".]{2,}$/.test(s)
}

/** A name safe for an email header: no quotes, brackets or line breaks. */
function cleanName(value) {
  return String(value || '').replace(/[\r\n"<>\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
}

/** "7:00am on Friday 25 December 2026", in UK time. */
function formatLondon(date) {
  const p = londonParts(date)
  const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long' }).format(date)
  const month = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, month: 'long' }).format(date)
  const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12
  const ampm = p.hour < 12 ? 'am' : 'pm'
  return `${h12}:${pad(p.minute)}${ampm} on ${weekday} ${p.day} ${month} ${p.year}`
}

/**
 * Checks the delivery part of a gift checkout request.
 * Returns { ok: true, scheduled: false } for "send the link to me",
 * { ok: true, scheduled: true, deliverAt, recipientEmail, buyerDisplayName },
 * or { ok: false, error } with a message fit to show the buyer.
 */
function parseGiftDelivery(body, now = new Date()) {
  const message = String(body.giftMessage || '')
  if (message.length > MESSAGE_MAX) {
    return { ok: false, error: `Please keep the message under ${MESSAGE_MAX} characters` }
  }
  if (body.deliveryMode !== 'scheduled') return { ok: true, scheduled: false }

  const recipientEmail = String(body.recipientEmail || '').trim()
  const buyerDisplayName = cleanName(body.buyerDisplayName)
  if (!isEmail(body.buyerEmail)) return { ok: false, error: 'Please enter your email so we can send you a confirmation' }
  if (!isEmail(recipientEmail)) return { ok: false, error: 'Please check their email address' }
  if (!buyerDisplayName) return { ok: false, error: "Please add your name as they'll see it" }

  const deliverAt = londonToUtc(body.deliverDate, body.deliverTime)
  if (!deliverAt) return { ok: false, error: 'Please choose a date and time' }
  if (deliverAt.getTime() <= now.getTime()) return { ok: false, error: 'Please choose a time in the future (UK time)' }
  if (String(body.deliverDate) > latestDate(now)) return { ok: false, error: 'Please choose a date within the next 12 months' }

  return { ok: true, scheduled: true, deliverAt, recipientEmail, buyerDisplayName }
}

module.exports = {
  TZ, MESSAGE_MAX, NAME_MAX,
  londonParts, londonToUtc, londonToday, latestDate,
  isEmail, cleanName, formatLondon, parseGiftDelivery,
}
