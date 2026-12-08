/*
 * giftDelivery.js — gift emails, and sending scheduled gifts to the recipient.
 *
 * Used by the Stripe webhook (buyer confirmation, plus an immediate send when
 * the chosen time has already passed) and by GET /cron/gift-deliveries, which
 * cron-job.org calls every 10 minutes.
 *
 * Sending each gift once:
 *   1. CLAIM: a single UPDATE marks due, unsent, unclaimed gifts as claimed and
 *      returns only the rows it changed. Postgres re-checks the WHERE clause
 *      per row, so if two cron runs overlap, each gift is claimed by only one.
 *      A claim older than 15 minutes (a run that crashed mid-send) is released.
 *   2. SEND through Resend with an idempotency key. If Resend accepts the email
 *      but saving delivered_at fails, the retry reuses the same key and Resend
 *      won't send it again (keys last 24 hours).
 *   3. MARK delivered_at, or on failure count the attempt, keep the error for
 *      the admin page and release the claim so the next run retries.
 */

const { cleanName, formatLondon } = require('./giftSchedule')

const MAX_ATTEMPTS = 10
const CLAIM_STALE_MS = 15 * 60 * 1000
const GIFTS_FROM = 'gifts@tellmeyourstory.uk'
const BUYER_REPLY_TO = 'mark-griffiths@tellmeyourstory.uk'

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Multi-line message → HTML with line breaks kept. */
const messageHtml = (text) => escapeHtml(text).replace(/\r?\n/g, '<br>')

const redeemUrl = (frontendUrl, token) => `${frontendUrl}/gift/redeem/${token}`

// ─── Buyer confirmation (always sent straight after payment) ─────────────────

/**
 * @param schedule null for "send the link to me", otherwise
 *   { recipientEmail, deliverAt: Date, sendingNow: boolean }
 */
function buyerConfirmationEmail({ recipientName, giftMessage, redemptionUrl, schedule }) {
  const name = escapeHtml(recipientName)
  const url = escapeHtml(redemptionUrl)

  const intro = schedule
    ? `You've gifted <strong>${name}</strong> access to Tell Me Your Story.`
    : `You've gifted <strong>${name}</strong> access to Tell Me Your Story.
       Share the link below whenever you're ready.`

  const scheduleBlock = schedule
    ? `
      <div style="background: #F5F0E8; border-radius: 16px; padding: 20px 24px; margin: 24px 0;">
        <p style="font-size: 12px; color: #9C7C5C; margin: 0 0 8px; text-transform: uppercase; letter-spacing: 0.1em;">Delivery</p>
        <p style="font-size: 15px; color: #3C3530; line-height: 1.7; margin: 0;">
          ${schedule.sendingNow
            ? `We're emailing it to ${name} at <strong>${escapeHtml(schedule.recipientEmail)}</strong> now.`
            : `We'll email it to ${name} at <strong>${escapeHtml(schedule.recipientEmail)}</strong>
               at <strong>${escapeHtml(formatLondon(schedule.deliverAt))}</strong> (UK time).`}
        </p>
        <p style="font-size: 13px; color: #8C847E; line-height: 1.6; margin: 10px 0 0;">
          Need to change the date or the address? Just reply to this email.
        </p>
      </div>`
    : ''

  const linkLabel = schedule ? 'Gift link (a backup, in case you need it)' : 'Gift link'

  return {
    subject: `🎁 Your gift for ${cleanName(recipientName) || 'them'} is ready`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <h1 style="font-size: 28px; color: #1C1917;">Your gift is ready 🎁</h1>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">${intro}</p>
        ${scheduleBlock}
        <div style="background: #F5F0E8; border-radius: 16px; padding: 24px; margin: 24px 0; text-align: center;">
          <p style="font-size: 12px; color: #9C7C5C; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.1em;">${linkLabel}</p>
          <a href="${url}" style="font-size: 14px; color: #7C5C3B; word-break: break-all;">${url}</a>
        </div>
        ${giftMessage ? `
        <div style="border-left: 3px solid #7C5C3B; padding: 12px 20px; margin: 24px 0; background: #FAF7F4; border-radius: 0 12px 12px 0;">
          <p style="font-size: 14px; color: #3C3530; font-style: italic;">"${messageHtml(giftMessage)}"</p>
        </div>` : ''}
        <p style="font-size: 13px; color: #8C847E; line-height: 1.6;">
          ${name} simply opens the link, creates a free account, and their access is unlocked automatically.
        </p>
        <p style="font-size: 12px; color: #A8A29E; margin-top: 32px;">
          Tell Me Your Story · <a href="https://tellmeyourstory.uk" style="color: #7C5C3B;">tellmeyourstory.uk</a>
        </p>
      </div>`,
  }
}

async function sendBuyerConfirmation({ resend, to, recipientName, giftMessage, redemptionUrl, schedule }) {
  const email = buyerConfirmationEmail({ recipientName, giftMessage, redemptionUrl, schedule })
  const { data, error } = await resend.emails.send({
    from: `Tell Me Your Story <${GIFTS_FROM}>`,
    to,
    replyTo: BUYER_REPLY_TO,
    subject: email.subject,
    html: email.html,
  })
  if (error) throw new Error(error.message || 'Resend refused the email')
  return data
}

// ─── Recipient gift email (sent at the chosen time) ──────────────────────────
// Transactional, on the buyer's behalf: no marketing, no newsletter sign-up.
// Replies go to the buyer, so a thank-you reaches the person who gave it.

function recipientGiftEmail({ buyerName, recipientName, giftMessage, redemptionUrl }) {
  const from = escapeHtml(buyerName)
  const url = escapeHtml(redemptionUrl)

  const html = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
      <p style="font-size: 12px; color: #9C7C5C; margin: 0 0 10px; text-transform: uppercase; letter-spacing: 0.1em;">A gift for ${escapeHtml(recipientName) || 'you'}</p>
      <h1 style="font-size: 28px; color: #1C1917; line-height: 1.3; margin: 0 0 20px;">${from} has given you a gift 🎁</h1>
      ${giftMessage ? `
      <div style="border-left: 3px solid #7C5C3B; padding: 14px 20px; margin: 24px 0; background: #FAF7F4; border-radius: 0 12px 12px 0;">
        <p style="font-size: 16px; color: #3C3530; line-height: 1.7; font-style: italic; margin: 0;">"${messageHtml(giftMessage)}"</p>
        <p style="font-size: 13px; color: #8C847E; margin: 10px 0 0;">${from}</p>
      </div>` : ''}
      <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
        Tell Me Your Story helps you capture your life story, one guided question at a time.
        You can type your answers or simply speak them, and they become a keepsake book for your family.
      </p>
      <div style="margin: 32px 0; text-align: center;">
        <a href="${url}" style="display: inline-block; background: #7C5C3B; color: white; padding: 14px 36px; border-radius: 100px; font-size: 15px; text-decoration: none; font-weight: 500;">Open your gift</a>
        <p style="font-size: 12px; color: #8C847E; margin: 14px 0 0; word-break: break-all;">
          Or copy this link: <a href="${url}" style="color: #7C5C3B;">${url}</a>
        </p>
      </div>
      <p style="font-size: 14px; color: #5C534E; line-height: 1.7;">
        There's no deadline: open it whenever you like. Reply to this email to say thank you to ${from}.
      </p>
      <hr style="border: none; border-top: 1px solid #E8DDD0; margin: 32px 0 16px;">
      <p style="font-size: 11px; color: #A8A29E; line-height: 1.6;">
        ${from} bought this gift at tellmeyourstory.uk and asked us to email it to you today.
        This is a one-off email. ·
        <a href="https://tellmeyourstory.uk/privacy" style="color: #9C7C5C;">Privacy</a>
      </p>
    </div>`

  const text = [
    `${buyerName} has given you a gift.`,
    '',
    giftMessage ? `"${giftMessage}"\n— ${buyerName}\n` : null,
    'Tell Me Your Story helps you capture your life story, one guided question at a time.',
    'You can type your answers or simply speak them, and they become a keepsake book for your family.',
    '',
    `Open your gift: ${redemptionUrl}`,
    '',
    `There's no deadline: open it whenever you like. Reply to this email to say thank you to ${buyerName}.`,
    '',
    `${buyerName} bought this gift at tellmeyourstory.uk and asked us to email it to you today. This is a one-off email.`,
  ].filter((line) => line !== null).join('\n')

  return { subject: `A gift from ${buyerName}: tell your story`, html, text }
}

// ─── Delivery ────────────────────────────────────────────────────────────────

/**
 * Claims due gifts (or just `token`, from the webhook). With dryRun, only
 * lists what would be claimed and changes nothing.
 */
async function claimDueGifts(supabaseAdmin, { now = new Date(), token = null, dryRun = false } = {}) {
  const nowIso = now.toISOString()
  const staleIso = new Date(now.getTime() - CLAIM_STALE_MS).toISOString()

  let query = dryRun
    ? supabaseAdmin.from('gift_purchases').select('*')
    : supabaseAdmin.from('gift_purchases').update({ delivery_claimed_at: nowIso })

  query = query
    .not('deliver_at', 'is', null)
    .lte('deliver_at', nowIso)
    .is('delivered_at', null)
    .lt('delivery_attempts', MAX_ATTEMPTS)
    .or(`delivery_claimed_at.is.null,delivery_claimed_at.lt."${staleIso}"`)
  if (token) query = query.eq('token', token)
  if (!dryRun) query = query.select('*')

  const { data, error } = await query
  if (error) throw new Error(`Claim failed: ${error.message}`)
  return data || []
}

/** Sends one claimed gift. Never throws; returns { ok, error? }. */
async function sendClaimedGift({ supabaseAdmin, resend, frontendUrl, gift }) {
  const attempts = gift.delivery_attempts || 0
  const buyerName = cleanName(gift.buyer_display_name) || 'Someone who loves you'
  const email = recipientGiftEmail({
    buyerName,
    recipientName: gift.recipient_name,
    giftMessage: gift.gift_message,
    redemptionUrl: redeemUrl(frontendUrl, gift.token),
  })

  let sendError = null
  let resendId = null
  try {
    const { data, error } = await resend.emails.send(
      {
        from: `${buyerName} via Tell Me Your Story <${GIFTS_FROM}>`,
        to: gift.recipient_email,
        replyTo: gift.buyer_email || BUYER_REPLY_TO,
        subject: email.subject,
        html: email.html,
        text: email.text,
      },
      // Same key for a retry after a successful send (attempts unchanged);
      // a new key after a failure, so Resend doesn't hand back the old error.
      { idempotencyKey: `gift-delivery/${gift.stripe_session_id || gift.token}/${attempts}` },
    )
    if (error) sendError = error.message || error.name || 'Resend refused the email'
    else resendId = data?.id || null
  } catch (err) {
    sendError = err.message || String(err)
  }

  if (sendError) {
    const { error: logErr } = await supabaseAdmin
      .from('gift_purchases')
      .update({
        delivery_attempts: attempts + 1,
        last_delivery_error: `${new Date().toISOString()} ${sendError}`.slice(0, 500),
        delivery_claimed_at: null,
      })
      .eq('token', gift.token)
    if (logErr) console.error('Gift delivery: could not record failure:', gift.token, logErr.message)
    console.error(`Gift delivery failed (attempt ${attempts + 1}/${MAX_ATTEMPTS}):`, gift.recipient_email, sendError)
    return { ok: false, error: sendError }
  }

  const { error: markErr } = await supabaseAdmin
    .from('gift_purchases')
    .update({ delivered_at: new Date().toISOString(), delivery_claimed_at: null, last_delivery_error: null })
    .eq('token', gift.token)
  if (markErr) {
    // The claim stays, so nothing re-sends for 15 minutes; after that the
    // retry reuses the idempotency key and Resend won't send it again.
    console.error('Gift delivery: SENT but could not mark as delivered:', gift.token, markErr.message)
  }
  console.log('Gift delivered to:', gift.recipient_email, resendId || '')
  return { ok: true }
}

/** Claims and sends everything due. Returns a summary for the cron response. */
async function deliverDueGifts({ supabaseAdmin, resend, frontendUrl, token = null, dryRun = false, now = new Date() }) {
  const gifts = await claimDueGifts(supabaseAdmin, { now, token, dryRun })
  if (dryRun) {
    return {
      due: gifts.length,
      sent: 0,
      failed: 0,
      dryRun: true,
      wouldSend: gifts.map((g) => ({ to: g.recipient_email, deliverAt: g.deliver_at, attempts: g.delivery_attempts })),
    }
  }
  let sent = 0
  let failed = 0
  for (const gift of gifts) {
    const result = await sendClaimedGift({ supabaseAdmin, resend, frontendUrl, gift })
    if (result.ok) sent++
    else failed++
  }
  return { due: gifts.length, sent, failed }
}

module.exports = {
  MAX_ATTEMPTS,
  escapeHtml,
  redeemUrl,
  buyerConfirmationEmail,
  sendBuyerConfirmation,
  recipientGiftEmail,
  claimDueGifts,
  sendClaimedGift,
  deliverDueGifts,
}
