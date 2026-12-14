/*
 * printOrders.js — paid print orders that can't be lost.
 *
 * The delivery address is asked for AFTER payment, and the book only reaches
 * Lulu from that screen. Until December 2026 nothing was written down until
 * Lulu accepted the job, so a customer who paid and closed the tab had paid
 * for nothing, and nobody knew.
 *
 * Now every paid print order gets a print_orders row the moment it is paid
 * for (the Stripe webhook, or /redeem-print-credit for the Keepsake's included
 * book). The row moves through:
 *
 *   AWAITING_ADDRESS  paid, no address yet (the dashboard shows a banner, and
 *                     /cron/print-address-reminders emails them after 1 hour)
 *   SENDING           address given, being sent to Lulu right now
 *   CREATED           Lulu accepted it (Lulu's own name for a new job)
 *   FAILED            Lulu refused it or couldn't be reached; they can retry
 *
 * payment_ref is the Stripe checkout session id, or credit_<uuid> for the
 * Keepsake. It is unique, so webhook retries and double clicks are harmless.
 *
 * Needs server/sql/print_orders_safety.sql to have been run.
 */

const { escapeHtml } = require('./giftDelivery')

const STATUS = {
  AWAITING_ADDRESS: 'AWAITING_ADDRESS',
  SENDING: 'SENDING',
  CREATED: 'CREATED',
  FAILED: 'FAILED',
}

/** Reminder goes this long after payment if the address is still missing. */
const REMINDER_AFTER_MS = 60 * 60 * 1000
/** A SENDING claim older than this was a crash mid-send; it may be retried. */
const SENDING_STALE_MS = 10 * 60 * 1000

const PRINT_FROM = 'Tell Me Your Story <hello@tellmeyourstory.uk>'
const PRINT_REPLY_TO = 'mark-griffiths@tellmeyourstory.uk'
const HELP_EMAIL = 'hello@tellmeyourstory.uk'

/** Where the address screen lives. The dashboard opens it from these params. */
const addressLink = (frontendUrl, row) =>
  `${frontendUrl}/dashboard?print=success&story=${encodeURIComponent(row.story_id)}&session_id=${encodeURIComponent(row.payment_ref)}`

const isCreditRef = (ref) => String(ref || '').startsWith('credit_')

/** awaiting_address | sending | sent_to_lulu | failed — for the admin page. */
function adminStatus(status) {
  if (status === STATUS.AWAITING_ADDRESS) return 'awaiting_address'
  if (status === STATUS.SENDING) return 'sending'
  if (status === STATUS.FAILED) return 'failed'
  return 'sent_to_lulu' // CREATED, and any later Lulu status
}

// ─── Recording the paid order (Stripe webhook) ───────────────────────────────

/**
 * Called from the webhook for every completed print checkout. Never throws:
 * the webhook must still answer Stripe. ignoreDuplicates means a retried
 * webhook, or one that arrives after the address was already sent, changes
 * nothing.
 */
/** Returns true when the order is saved (or there is nothing to save), false when saving failed. */
async function recordPaidPrintOrder({ supabaseAdmin, session, paidAt }) {
  try {
    const m = session.metadata || {}
    if (m.purchaseType !== 'printed_book' || !m.userId || !m.storyId) return true

    const { data: story } = await supabaseAdmin
      .from('story_projects').select('title').eq('id', m.storyId).maybeSingle()

    const row = {
      payment_ref:    session.id,
      user_id:        m.userId,
      story_id:       m.storyId,
      story_title:    story?.title || null,
      pod_id:         m.podId || null,
      binding:        m.binding || null,
      page_count:     parseInt(m.pageCount, 10) || null,
      quantity:       parseInt(m.quantity, 10) || 1,
      amount_charged: (session.amount_total || 0) / 100,
      paid_at:        paidAt,
      contact_email:  session.customer_details?.email || null,
      status:         STATUS.AWAITING_ADDRESS,
    }

    const { error } = await supabaseAdmin
      .from('print_orders')
      .upsert(row, { onConflict: 'payment_ref', ignoreDuplicates: true })
    if (error) {
      console.error('[print] could not record paid order:', error.message, session.id)
      return false
    }
    console.log('[print] paid order recorded, awaiting address:', session.id)
    return true
  } catch (err) {
    console.error('[print] record error:', err.message, session.id)
    return false
  }
}

// ─── Claiming an order for sending (no double prints) ────────────────────────

/**
 * Makes sure the row exists, then moves it to SENDING if (and only if) it is
 * waiting for an address or failed last time. Returns { ok: true } or
 * { ok: false, status, error } for the route to send back.
 */
async function claimForSending({ supabaseAdmin, paymentRef, base }) {
  // The webhook may not have arrived yet: create the row if it's missing.
  await supabaseAdmin
    .from('print_orders')
    .upsert({ ...base, payment_ref: paymentRef, status: STATUS.AWAITING_ADDRESS }, { onConflict: 'payment_ref', ignoreDuplicates: true })

  const nowIso = new Date().toISOString()
  const { data: claimed, error } = await supabaseAdmin
    .from('print_orders')
    .update({ status: STATUS.SENDING, updated_at: nowIso })
    .eq('payment_ref', paymentRef)
    .in('status', [STATUS.AWAITING_ADDRESS, STATUS.FAILED])
    .select('id')
  if (error) return { ok: false, status: 500, error: 'Could not start your print order. Please try again.' }
  if (claimed && claimed.length) return { ok: true }

  const { data: cur } = await supabaseAdmin
    .from('print_orders')
    .select('status, updated_at, lulu_print_job_id')
    .eq('payment_ref', paymentRef)
    .maybeSingle()

  // A send that crashed half way leaves SENDING behind. After 10 minutes it
  // is safe to try again; the updated_at match stops two retries racing.
  if (cur?.status === STATUS.SENDING && Date.now() - new Date(cur.updated_at).getTime() > SENDING_STALE_MS) {
    const { data: reclaimed } = await supabaseAdmin
      .from('print_orders')
      .update({ status: STATUS.SENDING, updated_at: nowIso })
      .eq('payment_ref', paymentRef)
      .eq('status', STATUS.SENDING)
      .eq('updated_at', cur.updated_at)
      .select('id')
    if (reclaimed && reclaimed.length) return { ok: true }
  }

  if (cur?.lulu_print_job_id) {
    return { ok: false, status: 409, error: 'This book has already been sent to print.', id: cur.lulu_print_job_id }
  }
  return { ok: false, status: 409, error: 'Your book is being sent to print right now. Please wait a minute, then refresh the page.' }
}

/** The message a customer sees when Lulu refuses the job or can't be reached. */
function printFailedMessage(isCredit) {
  const safe = isCredit
    ? 'Your included book is still available, so nothing has been used up.'
    : 'Your payment is safe and your order is saved.'
  return `We couldn't send your book to the printer just now. ${safe} Please try again in a few minutes. If it keeps happening, email ${HELP_EMAIL} and we'll sort it out.`
}

// ─── Emails ──────────────────────────────────────────────────────────────────

const shell = (inner, footer) => `
  <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
    ${inner}
    <hr style="border: none; border-top: 1px solid #E8DDD0; margin: 32px 0 16px;">
    <p style="font-size: 11px; color: #A8A29E; line-height: 1.6;">
      ${footer} ·
      <a href="https://tellmeyourstory.uk/privacy" style="color: #9C7C5C;">Privacy</a>
    </p>
  </div>`

const P = 'style="font-size: 15px; color: #5C534E; line-height: 1.7;"'

function bookName(row) {
  const binding = (row.binding || 'printed').toLowerCase()
  return `${binding} book`
}

/** Sent once, about an hour after paying, if no address has been given. */
function addressReminderEmail({ row, link }) {
  const title = escapeHtml(row.story_title || 'your story')
  const included = isCreditRef(row.payment_ref)
  const url = escapeHtml(link)
  const what = included
    ? `the printed book included with your Keepsake`
    : `your ${escapeHtml(bookName(row))} of <em>${title}</em>`

  const html = shell(`
    <p style="font-size: 12px; color: #9C7C5C; margin: 0 0 10px; text-transform: uppercase; letter-spacing: 0.1em;">Your printed book</p>
    <h1 style="font-size: 26px; color: #1C1917; line-height: 1.3; margin: 0 0 20px;">Where shall we send your book?</h1>
    <p ${P}>${included ? `You've started ordering ${what}` : `You've paid for ${what}`}, but we don't have a delivery address yet, so it hasn't gone to the printer.</p>
    <p ${P}>It takes a minute: open the link, check the details and add the address.</p>
    <div style="margin: 32px 0; text-align: center;">
      <a href="${url}" style="display: inline-block; background: #7C5C3B; color: white; padding: 14px 36px; border-radius: 100px; font-size: 15px; text-decoration: none; font-weight: 500;">Add the delivery address</a>
      <p style="font-size: 12px; color: #8C847E; margin: 14px 0 0; word-break: break-all;">Or copy this link: <a href="${url}" style="color: #7C5C3B;">${url}</a></p>
    </div>
    <p ${P}>Books are printed to order and usually arrive in 10–14 days. If you have any trouble, just reply to this email.</p>`,
    'You’re getting this because you ordered a printed book at tellmeyourstory.uk. It’s a one-off reminder about that order')

  const text = [
    'Where shall we send your book?',
    '',
    `${included ? "You've started ordering the printed book included with your Keepsake" : `You've paid for your ${bookName(row)} of "${row.story_title || 'your story'}"`}, but we don't have a delivery address yet, so it hasn't gone to the printer.`,
    '',
    `Add the delivery address: ${link}`,
    '',
    'Books are printed to order and usually arrive in 10–14 days. If you have any trouble, just reply to this email.',
  ].join('\n')

  return { subject: 'Your book is waiting for a delivery address', html, text }
}

/** Sent once Lulu has accepted the job. */
function orderConfirmationEmail({ row }) {
  const title = escapeHtml(row.story_title || 'Your story')
  const a = {
    name: row.shipping_name, street1: row.shipping_street1, street2: row.shipping_street2,
    city: row.shipping_city, postcode: row.shipping_postcode,
  }
  const addressLines = [a.name, a.street1, a.street2, a.city, a.postcode].filter(Boolean)
  const included = isCreditRef(row.payment_ref)
  const qty = row.quantity || 1
  const pages = row.page_count ? `, ${row.page_count} pages` : ''
  const paid = included
    ? 'Included with your Keepsake'
    : `£${Number(row.amount_charged || 0).toFixed(2)}, including UK delivery`
  const ref = row.lulu_print_job_id ? `Order reference: ${escapeHtml(row.lulu_print_job_id)}` : ''

  const html = shell(`
    <p style="font-size: 12px; color: #9C7C5C; margin: 0 0 10px; text-transform: uppercase; letter-spacing: 0.1em;">Order confirmed</p>
    <h1 style="font-size: 26px; color: #1C1917; line-height: 1.3; margin: 0 0 20px;">Your book has gone to the printer</h1>
    <p ${P}>Thank you. Here's what you ordered:</p>
    <div style="background: #FAF7F4; border-radius: 12px; padding: 16px 20px; margin: 20px 0;">
      <p style="font-size: 15px; color: #1C1917; margin: 0 0 6px;"><strong><em>${title}</em></strong></p>
      <p style="font-size: 14px; color: #5C534E; margin: 0;">${qty > 1 ? `${qty} × ` : ''}${escapeHtml(row.binding || 'Printed book')}${escapeHtml(pages)}</p>
      <p style="font-size: 14px; color: #5C534E; margin: 4px 0 0;">${escapeHtml(paid)}</p>
    </div>
    <p style="font-size: 13px; color: #9C7C5C; margin: 0 0 6px; text-transform: uppercase; letter-spacing: 0.08em;">Delivering to</p>
    <p style="font-size: 15px; color: #1C1917; line-height: 1.6; margin: 0 0 20px;">${addressLines.map(escapeHtml).join('<br>')}</p>
    <p ${P}>Books are printed to order and usually arrive in 10–14 days.</p>
    <p ${P}>If anything above is wrong, reply to this email today and we'll do our best to change it before it's printed.</p>
    ${ref ? `<p style="font-size: 12px; color: #8C847E;">${ref}</p>` : ''}`,
    'You’re getting this because you ordered a printed book at tellmeyourstory.uk')

  const text = [
    'Your book has gone to the printer',
    '',
    `${row.story_title || 'Your story'}`,
    `${qty > 1 ? `${qty} x ` : ''}${row.binding || 'Printed book'}${pages}`,
    paid,
    '',
    'Delivering to:',
    ...addressLines,
    '',
    'Books are printed to order and usually arrive in 10–14 days.',
    "If anything above is wrong, reply to this email today and we'll do our best to change it before it's printed.",
    ref,
  ].join('\n')

  return { subject: `Order confirmed: ${row.story_title || 'your book'}`, html, text }
}

async function accountEmail(supabaseAdmin, userId) {
  if (!userId) return null
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId)
  return data?.user?.email || null
}

/**
 * Once Lulu has accepted the job. Never throws: the book is already ordered,
 * so a failed email is logged, not shown to the customer as an error.
 */
async function sendOrderConfirmation({ supabaseAdmin, resend, paymentRef }) {
  try {
    const { data: row } = await supabaseAdmin
      .from('print_orders').select('*').eq('payment_ref', paymentRef).maybeSingle()
    if (!row || row.confirmation_sent_at) return
    const to = (await accountEmail(supabaseAdmin, row.user_id)) || row.contact_email
    if (!to) { console.error('[print] no email for confirmation:', paymentRef); return }

    const email = orderConfirmationEmail({ row })
    const { error } = await resend.emails.send({
      from: PRINT_FROM, to, replyTo: PRINT_REPLY_TO, subject: email.subject, html: email.html, text: email.text,
    })
    if (error) throw new Error(error.message || 'Resend refused the email')
    await supabaseAdmin.from('print_orders')
      .update({ confirmation_sent_at: new Date().toISOString() }).eq('payment_ref', paymentRef)
    console.log('[print] confirmation sent:', paymentRef)
  } catch (err) {
    console.error('[print] confirmation email failed:', paymentRef, err.message)
  }
}

// ─── Address reminders (cron) ────────────────────────────────────────────────

/**
 * One reminder per order, an hour or more after it was paid for (or, for the
 * Keepsake's included book, after they started ordering it), while the
 * address is still missing. dryRun lists what would be sent and sends nothing.
 */
async function sendAddressReminders({ supabaseAdmin, resend, frontendUrl, dryRun = false, now = Date.now() }) {
  const cutoff = new Date(now - REMINDER_AFTER_MS).toISOString()
  const { data: rows, error } = await supabaseAdmin
    .from('print_orders')
    .select('id, payment_ref, user_id, story_id, story_title, binding, page_count, contact_email, created_at, paid_at')
    .eq('status', STATUS.AWAITING_ADDRESS)
    .is('address_reminder_sent_at', null)
    .lt('created_at', cutoff)
    .order('created_at', { ascending: true })
    .limit(50)
  if (error) throw new Error(error.message)

  const due = rows || []
  if (dryRun) {
    return {
      dryRun: true,
      due: due.length,
      wouldSend: due.map((r) => ({ order: r.id, story: r.story_title, paid_at: r.paid_at || r.created_at, included: isCreditRef(r.payment_ref) })),
    }
  }

  let sent = 0, failed = 0
  for (const row of due) {
    // Claim first, so two overlapping runs can't both send.
    const stamp = new Date().toISOString()
    const { data: claimed } = await supabaseAdmin
      .from('print_orders')
      .update({ address_reminder_sent_at: stamp })
      .eq('id', row.id)
      .is('address_reminder_sent_at', null)
      .eq('status', STATUS.AWAITING_ADDRESS)
      .select('id')
    if (!claimed || !claimed.length) continue

    try {
      const to = (await accountEmail(supabaseAdmin, row.user_id)) || row.contact_email
      if (!to) throw new Error('no email address')
      const email = addressReminderEmail({ row, link: addressLink(frontendUrl, row) })
      const { error: sendError } = await resend.emails.send({
        from: PRINT_FROM, to, replyTo: PRINT_REPLY_TO, subject: email.subject, html: email.html, text: email.text,
      })
      if (sendError) throw new Error(sendError.message || 'Resend refused the email')
      sent++
    } catch (err) {
      failed++
      console.error('[print] reminder failed:', row.id, err.message)
      // Hand the claim back so the next run tries again.
      await supabaseAdmin.from('print_orders').update({ address_reminder_sent_at: null }).eq('id', row.id)
    }
  }
  return { due: due.length, sent, failed }
}

module.exports = {
  STATUS,
  REMINDER_AFTER_MS,
  addressLink,
  adminStatus,
  isCreditRef,
  recordPaidPrintOrder,
  claimForSending,
  printFailedMessage,
  addressReminderEmail,
  orderConfirmationEmail,
  sendOrderConfirmation,
  sendAddressReminders,
}
