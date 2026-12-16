const express = require('express')
const Stripe = require('stripe')
const cors = require('cors')
const { createClient } = require('@supabase/supabase-js')
const { recordPurchase, mountPurchaseAdmin } = require('./purchases')
const { mountDashboard, recordCronRun } = require('./dashboard')
const printOrders = require('./printOrders')
const payments = require('./payments')
const security = require('./security')
const writingAssist = require('./writingAssist')
const { mountMail } = require('./mail')
const Groq = require('groq-sdk')
const crypto = require('crypto')
const multer = require('multer')
const { Resend } = require('resend')
const { storeRecording } = require('./audio')
const { parseGiftDelivery } = require('./giftSchedule')
const { redeemUrl, sendBuyerConfirmation, deliverDueGifts } = require('./giftDelivery')
// A story's question list: standard questions with its own hidden, reworded,
// added and "send next" choices applied. One definition, shared with the site.
const { loadQuestionList, questionTextById } = require('./questionData')
require('dotenv').config()

const app = express()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } })

const PORT         = process.env.PORT || 3000
const FRONTEND_URL = process.env.FRONTEND_URL
// Point LULU_API_URL at https://api.sandbox.lulu.com to run the whole print
// flow against Lulu's sandbox (free, never fulfilled). Sandbox needs its own
// account and its own LULU_CLIENT_KEY/SECRET from developers.sandbox.lulu.com.
const LULU_API_URL = process.env.LULU_API_URL || 'https://api.lulu.com'

// ─── Env checks ───────────────────────────────────────────────────────────────
if (!process.env.STRIPE_SECRET_KEY)        throw new Error('Missing STRIPE_SECRET_KEY')
if (!process.env.SUPABASE_URL)             throw new Error('Missing SUPABASE_URL')
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY')
if (!FRONTEND_URL)                         throw new Error('Missing FRONTEND_URL')
if (!process.env.TURNSTILE_SECRET_KEY)     throw new Error('Missing TURNSTILE_SECRET_KEY')
if (!process.env.CRON_SECRET)              console.error('CRON_SECRET is not set: every /cron/* call will be refused')
security.checkUnsubscribeSecret()

// ─── Clients ──────────────────────────────────────────────────────────────────
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)
const resend  = new Resend(process.env.RESEND_API_KEY)
// ─── PostHog (server-side) ────────────────────────────────────────────────────
// Records purchases from the Stripe webhook, so a payment is counted even if
// the customer closes the tab before returning to the site.
// Env on Render:
//   POSTHOG_API_KEY — same project token as VITE_PUBLIC_POSTHOG_TOKEN
//   POSTHOG_HOST    — same host as VITE_PUBLIC_POSTHOG_HOST (e.g. https://eu.i.posthog.com)
// If either is missing, tracking is skipped silently.
const POSTHOG_API_KEY = process.env.POSTHOG_API_KEY
const POSTHOG_HOST    = (process.env.POSTHOG_HOST || '').replace(/\/+$/, '')

/** Stable UUID from a string, so Stripe webhook retries don't double-count. */
function uuidFrom(value) {
  const h = crypto.createHash('sha256').update(value).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}

async function trackServerEvent({ event, distinctId, properties = {}, uuid, timestamp }) {
  if (!POSTHOG_API_KEY || !POSTHOG_HOST || !distinctId) return
  try {
    const res = await fetch(`${POSTHOG_HOST}/capture/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: POSTHOG_API_KEY,
        event,
        distinct_id: distinctId,
        uuid,
        timestamp,
        properties: { ...properties, $lib: 'tmys-server' },
      }),
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) console.error('PostHog capture failed:', res.status)
  } catch (err) {
    console.error('PostHog capture error:', err.message)
  }
}

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

async function addToResendContacts(email, firstName = '') {
  try {
    const response = await fetch('https://api.resend.com/contacts', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        first_name: firstName,
        unsubscribed: false,
      }),
    })
    const data = await response.json()
    console.log('Added to Resend contacts:', email, data)
  } catch (err) {
    console.log('Resend contact note:', err.message)
  }
}

// ─── Gift products config ─────────────────────────────────────────────────────
// The two single-story gifts unlock one story, chosen by the recipient when
// they redeem (GIFT_STORY_TYPES). Their storyType 'dad' is only what gets
// stored on the gift row; it used to decide the story too, so every £3.99 and
// £7.99 gift unlocked Dad's story whoever it was for.
const GIFT_PRODUCTS = {
  'single-story': {
    label:      'Keepsake Book — one story of their choice',
    description: 'PDF keepsake export for one story',
    accessType:  'story',
    variant:     'text_only',
    storyType:   'dad',
    amount:      399,
  },
  'single-story-images': {
    label:      'Story + Photos — one story of their choice',
    description: 'PDF keepsake with photos for one story',
    accessType:  'export',
    variant:     'with_images',
    storyType:   'dad',
    amount:      799,
  },
  'all-stories': {
    label:      'All Stories — Keepsake Book',
    description: 'PDF keepsake export for all story types',
    accessType:  'story',
    variant:     'all',
    storyType:   'all',
    amount:      1199,
  },
  'premium': {
    label:      'Premium Keepsake',
    description: 'Photos, premium layouts, all story types',
    accessType:  'export',
    variant:     'premium',
    storyType:   'all',
    amount:      1799,
  },
  // The Keepsake — the only gift that includes the printed book itself. The
  // recipient gets a print credit at redemption (see /redeem-gift), so they
  // order their hardback without ever seeing a price.
  'keepsake': {
    label:      'The Keepsake',
    description: 'Everything, plus a printed hardback posted to them',
    accessType:  'export',
    variant:     'premium',
    storyType:   'all',
    amount:      7900,
  },
}

// The stories a recipient can pick when redeeming (src/data/storyTypes.ts).
const GIFT_STORY_TYPES = ['mum', 'dad', 'grandma', 'grandad', 'life', 'couple', 'child_story']

// Gift rows store 'all' (£11.99) and 'premium' (£17.99, £79) as their variant.
// The editor and the storyteller page only recognise the paid-plan variants,
// so redemption saves the matching paid variant instead.
const GIFT_EXPORT_VARIANT = { all: 'text_only', premium: 'with_images' }

// ─── Middleware ───────────────────────────────────────────────────────────────
app.set('trust proxy', 1)
app.use(cors({
  origin: [
    'https://tellmeyourstory.uk',
    'https://www.tellmeyourstory.uk',
    'https://improvedtell.vercel.app',
  ],
  // PUT saves dashboard layouts; PATCH and DELETE are for dashboard tasks.
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type'],
  credentials: true,
  maxAge: 600,
}))

// Admin API answers are live figures: never let a browser or proxy keep them.
app.use('/admin/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })

// A stray rejected promise must be logged, not take the whole server down.
process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err?.message || err))

// ─── Health ───────────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.status(200).json({ ok: true }))

// ─── Stripe webhook ───────────────────────────────────────────────────────────
app.post(
  '/webhook',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const sig = req.headers['stripe-signature']
    let event

    try {
      event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET)
    } catch (err) {
      console.error('Webhook signature failed:', err.message)
      return res.sendStatus(400)
    }

    // Each step that must not be lost reports whether it worked. If any
    // failed, we answer 500 and Stripe sends the event again (for up to three
    // days). Every step is safe to repeat: access rows are only added when
    // missing, and the purchase, gift, print order and print credit are each
    // saved once per Stripe session, so a retry only finishes what failed.
    const failedSteps = []
    const stepFailed = (step, sessionId) => {
      failedSteps.push(step)
      console.error('Webhook step failed:', step, sessionId)
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object
      try {
        await handleCheckoutCompleted(event, session, stepFailed)
      } catch (err) {
        // Anything unexpected also counts as a failure, so Stripe retries.
        stepFailed('unexpected error', session?.id)
        console.error('Webhook unexpected error:', err.message, session?.id)
      }
    }

    if (failedSteps.length) return res.status(500).json({ received: false, failed: failedSteps })
    res.json({ received: true })
  }
)

async function handleCheckoutCompleted(event, session, stepFailed) {
  const userId       = session.metadata?.userId
  const storyType    = payments.cleanStoryType(session.metadata?.storyType)
  const purchaseType = session.metadata?.purchaseType || 'single_story'

  console.log('Payment completed, purchaseType:', purchaseType, 'session:', session.id)

  if (!(await recordPurchase({ session, event, supabaseAdmin }))) stepFailed('purchase record', session.id)

  // A paid print order is written down now, before the address screen, so
  // closing the tab can't lose it. It shows in admin Purchases as
  // "awaiting address" and gets a reminder email after an hour.
  if (purchaseType === 'printed_book') {
    const saved = await printOrders.recordPaidPrintOrder({
      supabaseAdmin, session, paidAt: new Date(event.created * 1000).toISOString(),
    })
    if (!saved) stepFailed('print order', session.id)
  }

  // ── Analytics: one purchase_completed event for every kind of payment ──
  // distinct_id = Supabase user id, the same id the site passes to
  // posthog.identify(), so this lands on the same person as their funnel.
  // Gifts and tribute videos can be bought logged out → fall back to email.
  // The uuid is fixed per session, so a retried webhook doesn't count twice.
  const buyerEmailForTracking =
    session.customer_details?.email || session.metadata?.buyerEmail || null
  const kind =
    session.metadata?.product === 'tribute-video' ? 'tribute_video' : purchaseType

  // A fully-discounted order is a test, not a sale. It still processes
  // normally below — access is granted, the book prints — but it must not
  // land in PostHog, or every conversion rate is inflated by our own
  // testing. Two of September's six "purchases" were 100%-off test books.
  const amountPaid = session.amount_total || 0

  if (amountPaid === 0) {
    console.log('Zero-value order — not tracked as a purchase:', session.id)
  } else {
    await trackServerEvent({
      event: 'purchase_completed',
      distinctId: userId || buyerEmailForTracking,
      uuid: uuidFrom(`stripe:${session.id}`),
      timestamp: new Date(event.created * 1000).toISOString(),
      properties: {
        purchase_type:     kind,
        story_type:        storyType,
        amount_gbp:        amountPaid / 100,
        discount_gbp:      (session.total_details?.amount_discount || 0) / 100,
        currency:          session.currency,
        promo_used:        (session.total_details?.amount_discount || 0) > 0,
        gift_product:      session.metadata?.productKey || undefined,
        stripe_session_id: session.id,
        logged_in:         Boolean(userId),
      },
    })
  }

  // ── Gift purchase ──────────────────────────────────────────────────────
  if (purchaseType === 'gift') {
    const {
      productKey, buyerEmail, recipientEmail, recipientName,
      giftMessage, accessType, variant, storyType: giftStoryType,
      deliveryMode, deliverAt: rawDeliverAt, buyerDisplayName,
    } = session.metadata

    // Scheduled only if checkout validated all three. Anything else falls
    // back to the original behaviour: the link goes to the buyer.
    const deliverAtDate = rawDeliverAt ? new Date(rawDeliverAt) : null
    const scheduled =
      deliveryMode === 'scheduled' &&
      deliverAtDate && !Number.isNaN(deliverAtDate.getTime()) &&
      Boolean(recipientEmail)

    // ignoreDuplicates + the unique index on stripe_session_id: if Stripe
    // sends this webhook twice, the second insert returns no row and we
    // skip the emails, instead of creating a second gift and emailing twice.
    const { data: giftRows, error: giftError } = await supabaseAdmin
      .from('gift_purchases')
      .upsert({
        stripe_session_id:  session.id,
        product_key:        productKey,
        buyer_email:        buyerEmail,
        recipient_email:    recipientEmail || null,
        recipient_name:     recipientName,
        gift_message:       giftMessage,
        access_type:        accessType,
        variant,
        story_type:         giftStoryType,
        buyer_display_name: scheduled ? buyerDisplayName || null : null,
        deliver_at:         scheduled ? deliverAtDate.toISOString() : null,
      }, { onConflict: 'stripe_session_id', ignoreDuplicates: true })
      .select('token')

    const giftRecord = giftRows?.[0]

    if (giftError) {
      console.error('Gift record creation error:', giftError.message, session.id)
      stepFailed('gift record', session.id)
    } else if (!giftRecord) {
      console.log('Gift already recorded for this session, skipping emails:', session.id)
    } else {
      const redemptionUrl = redeemUrl(FRONTEND_URL, giftRecord.token)
      const sendingNow = scheduled && deliverAtDate.getTime() <= Date.now()

      // The buyer always hears straight away, with the link as a backup.
      // An email failure doesn't ask Stripe to retry: the gift is saved, and
      // a retry would find it and skip the emails anyway.
      try {
        await sendBuyerConfirmation({
          resend,
          to: buyerEmail,
          recipientName,
          giftMessage,
          redemptionUrl,
          schedule: scheduled ? { recipientEmail, deliverAt: deliverAtDate, sendingNow } : null,
        })
        console.log('Gift email sent:', session.id)
        await addToResendContacts(buyerEmail)
      } catch (emailErr) {
        console.error('Gift email error:', emailErr.message, session.id)
      }

      // The chosen time passed while they were paying: send it now. If
      // this fails, the delivery cron retries it on its next run.
      if (sendingNow) {
        try {
          const result = await deliverDueGifts({
            supabaseAdmin, resend, frontendUrl: FRONTEND_URL, token: giftRecord.token,
          })
          console.log('Immediate gift delivery:', JSON.stringify(result))
        } catch (deliverErr) {
          console.error('Immediate gift delivery error:', deliverErr.message, session.id)
        }
      }
    }
  }

  // ── Regular user purchase ──────────────────────────────────────────────
  else if (userId) {
    // Every paid tier can order a printed book, so each grant includes a
    // print row (premium interior for the image tiers and the Keepsake).
    const accessRows = payments.accessRowsFor(purchaseType, userId, storyType)

    // Add to Resend contacts. Not a step that retries: it's marketing only.
    try {
      const { data } = await supabaseAdmin.auth.admin.getUserById(userId)
      if (data?.user?.email) await addToResendContacts(data.user.email)
    } catch (err) {
      console.error('Resend contact add failed:', err.message, session.id)
    }

    if (accessRows.length > 0) {
      const accessError = await payments.grantAccessRows(supabaseAdmin, userId, accessRows)
      if (accessError) {
        console.error('Supabase access error:', accessError.message, session.id)
        stepFailed('access grant', session.id)
      } else {
        console.log('Access granted:', session.id)
      }
    }

    if (purchaseType === 'bundle_hardback') {
      const { error: creditError } = await supabaseAdmin
        .from('print_credits')
        .upsert(
          { user_id: userId, source: 'bundle', stripe_session_id: session.id },
          { onConflict: 'stripe_session_id', ignoreDuplicates: true },
        )
      if (creditError) {
        console.error('Print credit grant failed:', creditError.message, session.id)
        stepFailed('print credit', session.id)
      } else {
        console.log('Print credit granted:', session.id)
      }
    }
  }

  // ── Tribute video ──────────────────────────────────────────────────────
  if (session.metadata?.product === 'tribute-video') {
    console.log('Tribute video payment:', session.id)
  }
}




// ─── JSON middleware (after webhook raw handler) ───────────────────────────────
app.use(express.json())

mountPurchaseAdmin(app, { supabaseAdmin })

app.post('/register-contact', async (req, res) => {
  try {
    const { email, firstName } = req.body
    if (!email) return res.status(400).json({ error: 'Email required' })

    await addToResendContacts(email, firstName || '')

    // Only send welcome email to genuinely new users (created in last 2 mins)
    // This prevents Google OAuth re-logins from triggering repeat emails
    const { data: { users } } = await supabaseAdmin.auth.admin.listUsers({ perPage: 1000 })
    const user = users?.find(u => u.email === email)
    const isNewUser = user && (Date.now() - new Date(user.created_at).getTime() < 120_000)

    if (isNewUser) {
      try {
        await resend.emails.send({
          from:    'Mark at Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
          to:      email,
          subject: 'Welcome to Tell Me Your Story 💛',
          html: `
            <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
              <h1 style="font-size: 26px; color: #1C1917;">Welcome${firstName ? `, ${firstName}` : ''} 💛</h1>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                I'm really glad you're here.
              </p>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                This is a simple way to capture a life story, one question at a time. You can type your answers, or record your voice if that feels more natural — there's no right way to do it, and no rush.
              </p>
              <div style="background: #F5F0E8; border-radius: 16px; padding: 24px; margin: 24px 0;">
                <p style="font-size: 12px; color: #9C7C5C; margin-bottom: 12px; text-transform: uppercase; letter-spacing: 0.1em;">A few things that might help</p>
                <p style="font-size: 14px; color: #3C3530; line-height: 1.8; margin: 0;">
                  · Everything autosaves as you go, so you can dip in and out whenever you have time.<br>
                  · You can add photos alongside any answer.<br>
                  · If you record your voice, we'll include a QR code in any printed book so family can scan it and actually hear the voice behind the words.<br>
                  · Try 5 questions free — upgrade any time from £3.99 to unlock the full set and export your keepsake.
                </p>
              </div>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                If you ever get stuck on a question, our writing assistant can offer gentle prompts to help you think it through — it won't write it for you, just nudge you in the right direction.
              </p>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                If you have any questions at all, just reply to this email — I read every message myself.
              </p>
              <p style="font-size: 14px; color: #3C3530; margin-top: 28px;">
                Warm wishes,<br>
                Mark<br>
                Founder, Tell Me Your Story
              </p>
              <p style="font-size: 12px; color: #A8A29E; margin-top: 32px;">
                Tell Me Your Story · <a href="https://tellmeyourstory.uk" style="color: #7C5C3B;">tellmeyourstory.uk</a>
              </p>
            </div>
          `,
        })
        console.log('Welcome email sent to:', email)
      } catch (emailErr) {
        console.error('Welcome email error:', emailErr.message)
      }
    } else {
      console.log('Skipping welcome email (returning user):', email)
    }

    res.json({ success: true })
  } catch (err) {
    console.error('Register contact error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ─── Unsubscribe ──────────────────────────────────────────────────────────────

// Tokens are signed with UNSUBSCRIBE_SECRET, with no fallback (security.js).
// Without the secret a link carries no token, so the page asks them to reply.
function unsubscribeUrl(email) {
  const e = encodeURIComponent(email.toLowerCase())
  const t = security.unsubscribeToken(email)
  return `${process.env.SERVER_URL || 'https://tellmeyourstoryimproved.onrender.com'}/unsubscribe?e=${e}${t ? `&t=${t}` : ''}`
}

/** Marks the contact unsubscribed in Resend. Throws if Resend refuses. */
async function unsubscribeInResend(email) {
  const r = await fetch(`https://api.resend.com/contacts/${encodeURIComponent(String(email))}`, {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ unsubscribed: true }),
  })
  if (!r.ok && r.status !== 404) throw new Error(`Resend ${r.status}`)
}

// One-click unsubscribe (RFC 8058): Gmail and Apple Mail POST to the same URL
// as the link, with the e and t in the query string. No page, just a status.
app.post('/unsubscribe', async (req, res) => {
  const { e: email, t: token } = req.query
  if (!security.unsubscribeTokenValid(email, token)) return res.status(400).send('Link not valid')
  try {
    await unsubscribeInResend(email)
    console.log('Unsubscribed (one-click):', email)
    res.status(200).send('Unsubscribed')
  } catch (err) {
    console.error('One-click unsubscribe error:', err.message)
    res.status(500).send('Could not unsubscribe')
  }
})

app.get('/unsubscribe', async (req, res) => {
  const { e: email, t: token } = req.query

  const page = (heading, body) => `
    <!DOCTYPE html><html><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${heading}</title></head>
    <body style="font-family:Georgia,serif;background:#F5F0E8;margin:0;padding:60px 20px;">
      <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:20px;padding:40px;text-align:center;">
        <h1 style="font-size:22px;color:#1C1917;margin:0 0 14px;">${heading}</h1>
        <p style="font-size:15px;color:#5C534E;line-height:1.7;margin:0;">${body}</p>
        <a href="https://tellmeyourstory.uk" style="display:inline-block;margin-top:28px;background:#7C5C3B;color:#fff;padding:12px 28px;border-radius:100px;font-size:14px;text-decoration:none;">Back to Tell Me Your Story</a>
      </div>
    </body></html>`

  if (!security.unsubscribeTokenValid(email, token)) {
    return res.status(400).send(page('Link not valid', 'That unsubscribe link looks incomplete. Reply to any of my emails and I\'ll remove you manually.'))
  }

  try {
    await unsubscribeInResend(email)

    console.log('Unsubscribed:', email)
    res.send(page('You\'re unsubscribed', 'You won\'t hear from me again. If it was a mistake, just sign up again on the site.'))
  } catch (err) {
    console.error('Unsubscribe error:', err.message)
    res.status(500).send(page('Something went wrong', 'Reply to any of my emails and I\'ll remove you manually.'))
  }
})

// ─── Lead magnet: 50 questions PDF ────────────────────────────────────────────
app.post('/subscribe-questions', async (req, res) => {
  try {
    const { email, source } = req.body
    if (!email) return res.status(400).json({ error: 'Email required' })

    const trimmed = String(email).trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return res.status(400).json({ error: 'Invalid email' })
    }

    // Add to Resend contacts (idempotent — safe to call for existing contacts)
    await addToResendContacts(trimmed, '')

    // Record the signup so we can see which page converts
    try {
      await supabaseAdmin.from('lead_magnet_signups').insert({
        email: trimmed,
        source: source || 'unknown',
      })
    } catch (dbErr) {
      // Non-critical — don't fail the request over analytics
      console.log('Lead magnet log note:', dbErr.message)
    }

    // Send the PDF
    await resend.emails.send({
      from: 'Mark at Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
      to: trimmed,
      subject: 'Your 50 questions are here',
      html: `
        <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
          <h1 style="font-size: 24px; color: #1C1917; margin: 0 0 20px;">Your 50 questions</h1>

          <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
            Here they are — 50 questions to ask a parent or grandparent about their life.
          </p>

          <div style="background: #F5F0E8; border-radius: 16px; padding: 24px; margin: 24px 0; text-align: center;">
            <a href="https://tellmeyourstory.uk/downloads/50-questions.pdf"
               style="display: inline-block; background: #7C5C3B; color: white; padding: 13px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">
              Download the PDF
            </a>
            <p style="font-size: 12px; color: #8C847E; margin: 12px 0 0;">Print it, or keep it on your phone</p>
          </div>

          <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
            One suggestion: don't try to do all fifty. Pick one, ask it over a cup of tea, and see where it goes. The good stuff is almost always in the follow-up rather than the answer itself.
          </p>

          <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
            I'll send you a few more useful things over the next couple of weeks. If that's not what you want, unsubscribe at the bottom and no hard feelings.
          </p>

          <p style="font-size: 14px; color: #3C3530; margin-top: 28px;">
            Mark<br>
            <span style="color: #8C847E; font-size: 13px;">Founder, Tell Me Your Story</span>
          </p>

          <hr style="border: none; border-top: 1px solid #E8DDD0; margin: 32px 0 16px;">

          <p style="font-size: 11px; color: #A8A29E; line-height: 1.6;">
  You're getting this because you asked for the questions PDF at tellmeyourstory.uk.
  <a href="${unsubscribeUrl(trimmed)}" style="color: #9C7C5C;">Unsubscribe</a> ·
  <a href="https://tellmeyourstory.uk/privacy" style="color: #9C7C5C;">Privacy</a>
</p>
        </div>
      `,
      headers: {
  'List-Unsubscribe': `<${unsubscribeUrl(trimmed)}>`,
  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
},
    })

    console.log('Lead magnet sent to:', trimmed, '| source:', source)
    res.json({ success: true })
  } catch (err) {
    console.error('Subscribe questions error:', err.message)
    res.status(500).json({ error: 'Could not send. Please try again.' })
  }
})

// ─── Nurture: gate emails (cron) ──────────────────────────────────────────────
// Two emails to free users who answered 5+ questions but haven't paid:
//   gate_nudge    — 1–3 days after signup: shows one of their own answers back to them
//   gate_nudge_2  — 5–8 days after signup: short reminder that everything is saved
// Skips anyone who paid, opted out at signup, or unsubscribed.
// Call daily: GET /cron/nurture-gate-email?key=CRON_SECRET

const GATE_EMAILS = [
  { type: 'gate_nudge',   minHours: 24,  maxHours: 72 },
  { type: 'gate_nudge_2', minHours: 120, maxHours: 192 },
]

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function excerpt(text, max = 240) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max)
  return cut.slice(0, cut.lastIndexOf(' ')) + '…'
}

/** All auth users, paging through (listUsers returns at most 1000 at a time). */
async function listAllUsers() {
  const all = []
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    all.push(...data.users)
    if (data.users.length < 1000) break
  }
  return all
}

/** True if this address unsubscribed via any of our emails (stored on the Resend contact). */
async function isUnsubscribed(email) {
  try {
    const r = await fetch(`https://api.resend.com/contacts/${encodeURIComponent(email)}`, {
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    })
    if (!r.ok) return false
    const contact = await r.json()
    return contact?.unsubscribed === true || contact?.data?.unsubscribed === true
  } catch {
    return false
  }
}

function gateEmailFooter(email) {
  return `
    <hr style="border: none; border-top: 1px solid #E8DDD0; margin: 32px 0 16px;">
    <p style="font-size: 11px; color: #A8A29E; line-height: 1.6;">
      You're getting this because you started a story at tellmeyourstory.uk.
      <a href="${unsubscribeUrl(email)}" style="color: #9C7C5C;">Unsubscribe</a> ·
      <a href="https://tellmeyourstory.uk/privacy" style="color: #9C7C5C;">Privacy</a>
    </p>`
}

function gateEmailOne({ firstName, total, question, answerExcerpt, storyUrl, email }) {
  const quote = answerExcerpt
    ? `
      <div style="border-left: 3px solid #C4A882; padding: 4px 0 4px 18px; margin: 24px 0;">
        <p style="font-size: 13px; color: #9C7C5C; margin: 0 0 8px; font-style: italic;">${escapeHtml(question)}</p>
        <p style="font-size: 16px; color: #3C3530; line-height: 1.7; margin: 0;">“${escapeHtml(answerExcerpt)}”</p>
      </div>`
    : ''

  return {
    subject: `Your story is taking shape — ${total} questions answered`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <h1 style="font-size: 24px; color: #1C1917;">Your story is taking shape${firstName ? `, ${escapeHtml(firstName)}` : ''}</h1>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          You've answered ${total} questions so far — memories that weren't written down anywhere before. Here's one of them:
        </p>
        ${quote}
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          Everything is saved. There are 100+ more questions across every chapter of a life — childhood, family, work, love, and the lessons learned along the way.
        </p>
        <div style="background: #F5F0E8; border-radius: 16px; padding: 24px; margin: 24px 0; text-align: center;">
          <a href="${storyUrl}" style="display: inline-block; background: #7C5C3B; color: white; padding: 12px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">Carry on with the story</a>
          <p style="font-size: 13px; color: #8C847E; margin: 12px 0 0;">Unlock every question from £3.99 — a one-time payment</p>
        </div>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          If anything's holding you back, just reply — I read every message.
        </p>
        <p style="font-size: 14px; color: #3C3530; margin-top: 28px;">
          Warm wishes,<br>Mark<br>
          <span style="color: #8C847E; font-size: 13px;">Founder, Tell Me Your Story</span>
        </p>
        ${gateEmailFooter(email)}
      </div>`,
  }
}

function gateEmailTwo({ firstName, total, storyUrl, email }) {
  return {
    subject: 'Your answers are still saved',
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">Hi${firstName ? ` ${escapeHtml(firstName)}` : ''},</p>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          Just a quick note — the ${total} answers you wrote are safe, exactly where you left them.
        </p>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          When you're ready, you can unlock the rest of the questions from £3.99. It's a one-time payment — no subscription, and no deadline to finish.
          Every voice answer gets its own QR code in the printed book, so the family can hear it years from now.
        </p>
        <div style="margin: 28px 0; text-align: center;">
          <a href="${storyUrl}" style="display: inline-block; background: #7C5C3B; color: white; padding: 12px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">Open your story</a>
        </div>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          And if it's not for you, that's completely fine — reply and tell me why. It genuinely helps.
        </p>
        <p style="font-size: 14px; color: #3C3530; margin-top: 28px;">
          Mark<br><span style="color: #8C847E; font-size: 13px;">Founder, Tell Me Your Story</span>
        </p>
        ${gateEmailFooter(email)}
      </div>`,
  }
}

// ─── Cron heartbeat for jobs that reply in several places ────────────────────
/**
 * Records the run on the dashboard's cron panel once the reply has gone:
 * a 2xx reply counts as OK, anything else as failed. Preview runs (dry=1)
 * aren't recorded, the same as gift-deliveries and the others.
 */
function cronHeartbeat(req, res, job) {
  if (req.query.dry === '1') return
  res.on('finish', () => {
    const ok = res.statusCode < 400
    recordCronRun(supabaseAdmin, job, ok, ok ? null : `HTTP ${res.statusCode}`)
  })
}

app.get('/cron/nurture-gate-email', async (req, res) => {
  // Protect with a secret so only your cron service can call it
  if (!security.cronKeyOk(req, res)) return
  cronHeartbeat(req, res, 'nurture-gate-email')

  const dryRun = req.query.dry === '1' // ?dry=1 → report who WOULD be emailed, send nothing
  const report = []

  try {
    const now = Date.now()
    const oldest = Math.max(...GATE_EMAILS.map((g) => g.maxHours))
    const users = (await listAllUsers()).filter((u) => {
      const ageHours = (now - new Date(u.created_at).getTime()) / 3_600_000
      return u.email && ageHours >= 24 && ageHours <= oldest
    })

    let sentCount = 0

    for (const user of users) {
      const ageHours = (now - new Date(user.created_at).getTime()) / 3_600_000
      const due = GATE_EMAILS.find((g) => ageHours >= g.minHours && ageHours <= g.maxHours)
      if (!due) continue

      // Opted out of emails at signup
      if (user.user_metadata?.email_opt_in === false) continue

      // Already sent this one?
      const { data: alreadySent } = await supabaseAdmin
        .from('nurture_emails')
        .select('id')
        .eq('user_id', user.id)
        .eq('email_type', due.type)
        .maybeSingle()
      if (alreadySent) continue

      // Paid already?
      const { count: accessCount } = await supabaseAdmin
        .from('user_access')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)
      if ((accessCount || 0) > 0) continue

      // Their answers (story_answers is keyed by project, not user)
      const { data: projects } = await supabaseAdmin
        .from('story_projects')
        .select('id')
        .eq('user_id', user.id)
      const projectIds = (projects || []).map((p) => p.id)
      if (!projectIds.length) continue

      const { data: answerRows } = await supabaseAdmin
        .from('story_answers')
        .select('project_id, section_id, answer, question_text')
        .in('project_id', projectIds)
      const answered = (answerRows || []).filter((a) => a.answer && a.answer.trim())
      if (answered.length < 5) continue

      if (await isUnsubscribed(user.email)) continue

      // Their longest answer makes the best preview
      const best = answered.reduce((a, b) => (b.answer.length > a.answer.length ? b : a))
      // Quote it under the question it was asked, not a later rewrite.
      // (No saved wording: look it up, the owner's own questions included.)
      const section = {
        question: (best.question_text || '').trim() || await questionTextById(supabaseAdmin, best.section_id),
      }

      const firstName =
        user.user_metadata?.full_name?.split(' ')[0] || user.user_metadata?.name?.split(' ')[0] || ''
      const details = {
        firstName,
        total: answered.length,
        question: section?.question || '',
        answerExcerpt: excerpt(best.answer),
        storyUrl: `https://tellmeyourstory.uk/story/${best.project_id}`,
        email: user.email,
      }
      const message = due.type === 'gate_nudge' ? gateEmailOne(details) : gateEmailTwo(details)

      report.push({ email: user.email, type: due.type, answers: answered.length })
      if (dryRun) continue

      try {
        await resend.emails.send({
          from: 'Mark at Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
          to: user.email,
          subject: message.subject,
          html: message.html,
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrl(user.email)}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        })

        await supabaseAdmin.from('nurture_emails').insert({ user_id: user.id, email_type: due.type })

        console.log(`${due.type} sent to:`, user.email)
        sentCount++
      } catch (emailErr) {
        console.error('Gate email error:', user.email, emailErr.message)
      }
    }

    res.json({ sent: sentCount, checked: users.length, dryRun, ...(dryRun ? { wouldSend: report } : {}) })
  } catch (err) {
    console.error('Nurture cron error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ─── Nurture: Trustpilot review request (cron) ───────────────────────────────
// Asks engaged users (10+ answered questions, account at least 7 days old) for an
// honest review, once. Skips anyone who opted out at signup or unsubscribed.
// Call daily: GET /cron/trustpilot-ask?key=CRON_SECRET   (add &dry=1 to preview)
const REVIEW_MIN_ANSWERS = 10
const REVIEW_MIN_ACCOUNT_DAYS = 7

app.get('/cron/trustpilot-ask', async (req, res) => {
  if (!security.cronKeyOk(req, res)) return
  cronHeartbeat(req, res, 'trustpilot-ask')

  const dryRun = req.query.dry === '1'
  const report = []

  try {
    // story_answers has no user_id — count non-empty answers per story,
    // then map each story to its owner.
    // Supabase returns at most 1,000 rows per request, so page through
    const answerRows = []
    for (let from = 0; ; from += 1000) {
      const { data, error: answersErr } = await supabaseAdmin
        .from('story_answers')
        .select('project_id, answer')
        .not('answer', 'is', null)
        .range(from, from + 999)
      if (answersErr) throw answersErr
      answerRows.push(...(data || []))
      if (!data || data.length < 1000) break
    }

    const answersPerProject = {}
    for (const row of answerRows || []) {
      if (row.answer && row.answer.trim()) {
        answersPerProject[row.project_id] = (answersPerProject[row.project_id] || 0) + 1
      }
    }

    const projectIds = Object.keys(answersPerProject)
    if (!projectIds.length) return res.json({ sent: 0, message: 'No answers yet' })

    const answersPerUser = {}
    for (let i = 0; i < projectIds.length; i += 200) {
      const { data: projects } = await supabaseAdmin
        .from('story_projects')
        .select('id, user_id')
        .in('id', projectIds.slice(i, i + 200))
      for (const p of projects || []) {
        if (!p.user_id) continue
        answersPerUser[p.user_id] = (answersPerUser[p.user_id] || 0) + (answersPerProject[p.id] || 0)
      }
    }

    const qualifiedUserIds = Object.entries(answersPerUser)
      .filter(([, count]) => count >= REVIEW_MIN_ANSWERS)
      .map(([userId]) => userId)

    let sentCount = 0

    for (const userId of qualifiedUserIds) {
      const { data: alreadySent } = await supabaseAdmin
        .from('nurture_emails')
        .select('id')
        .eq('user_id', userId)
        .eq('email_type', 'trustpilot_ask')
        .maybeSingle()
      if (alreadySent) continue

      const { data: { user } } = await supabaseAdmin.auth.admin.getUserById(userId)
      if (!user?.email) continue

      const ageDays = (Date.now() - new Date(user.created_at).getTime()) / 86_400_000
      if (ageDays < REVIEW_MIN_ACCOUNT_DAYS) continue
      if (user.user_metadata?.email_opt_in === false) continue
      if (await isUnsubscribed(user.email)) continue

      report.push({ email: user.email, answers: answersPerUser[userId] })
      if (dryRun) continue

      const firstName = user.user_metadata?.full_name?.split(' ')[0]
        || user.user_metadata?.name?.split(' ')[0]
        || ''

      try {
        await resend.emails.send({
          from: 'Mark at Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
          to: user.email,
          subject: 'Could I ask a small favour?',
          html: `
            <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
              <h1 style="font-size: 24px; color: #1C1917;">Hi${firstName ? ` ${escapeHtml(firstName)}` : ''}</h1>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                It's Mark from Tell Me Your Story. You've answered ${answersPerUser[userId]} questions so far — thank you for trusting me with those memories.
              </p>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                I'm building this on my own, and honest reviews make a huge difference to a small business. They help other families decide whether it's right for them.
              </p>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                Would you share your honest experience on Trustpilot — whatever it has been? Even a sentence or two helps.
              </p>
              <div style="background: #F5F0E8; border-radius: 16px; padding: 24px; margin: 24px 0; text-align: center;">
                <a href="https://uk.trustpilot.com/evaluate/tellmeyourstory.uk" style="display: inline-block; background: #7C5C3B; color: white; padding: 12px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">Write a review on Trustpilot</a>
                <p style="font-size: 12px; color: #8C847E; margin-top: 10px;">Takes about a minute</p>
              </div>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                And if there's anything I could do better, just reply to this email. I read every message myself.
              </p>
              <p style="font-size: 14px; color: #3C3530; margin-top: 28px;">
                Warm wishes,<br>Mark<br>
                <span style="color: #8C847E; font-size: 13px;">Founder, Tell Me Your Story</span>
              </p>
              ${gateEmailFooter(user.email)}
            </div>
          `,
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrl(user.email)}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        })

        await supabaseAdmin
          .from('nurture_emails')
          .insert({ user_id: userId, email_type: 'trustpilot_ask' })

        console.log('Trustpilot ask sent to:', user.email)
        sentCount++
      } catch (emailErr) {
        console.error('Trustpilot ask error:', user.email, emailErr.message)
      }
    }

    res.json({ sent: sentCount, checked: qualifiedUserIds.length, dryRun, ...(dryRun ? { wouldSend: report } : {}) })
  } catch (err) {
    console.error('Trustpilot cron error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ─── Nurture: activation email (cron) ────────────────────────────────────────
// For people who signed up but never answered a question. In the last seven
// days, 6 of 7 new accounts did this and received nothing at all.
// Sends once, 1–3 days after signing up.
// Call daily: GET /cron/activation-email?key=CRON_SECRET   (add &dry=1 to preview)

const ACTIVATION_MIN_HOURS = 20
const ACTIVATION_MAX_HOURS = 96

app.get('/cron/activation-email', async (req, res) => {
  if (!security.cronKeyOk(req, res)) return
  cronHeartbeat(req, res, 'activation-email')

  const dryRun = req.query.dry === '1'
  const report = []

  try {
    const now = Date.now()
    const users = (await listAllUsers()).filter((u) => {
      if (!u.email) return false
      const ageHours = (now - new Date(u.created_at).getTime()) / 3_600_000
      return ageHours >= ACTIVATION_MIN_HOURS && ageHours <= ACTIVATION_MAX_HOURS
    })

    let sentCount = 0

    for (const user of users) {
      if (user.user_metadata?.email_opt_in === false) continue

      const { data: alreadySent } = await supabaseAdmin
        .from('nurture_emails')
        .select('id')
        .eq('user_id', user.id)
        .eq('email_type', 'activation_nudge')
        .maybeSingle()
      if (alreadySent) continue

      // Their stories, and whether anything has been answered yet
      const { data: projects } = await supabaseAdmin
        .from('story_projects')
        .select('id, title, story_type, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true })

      let answered = 0
      if (projects?.length) {
        const { data: answerRows } = await supabaseAdmin
          .from('story_answers')
          .select('answer')
          .in('project_id', projects.map((p) => p.id))
        answered = (answerRows || []).filter((a) => a.answer && a.answer.trim()).length
      }
      if (answered > 0) continue // they've started — the other emails cover them

      if (await isUnsubscribed(user.email)) continue

      // Give them an actual question to answer, not just a link
      const project = projects?.[0] || null
      let question = 'What did your childhood home smell like?'
      if (project) {
        // The story's next question: its first, or the one they chose to send next.
        const story = await loadQuestionList(supabaseAdmin, project.id)
        if (story?.next?.question) question = story.next.question
      }

      const firstName =
        user.user_metadata?.full_name?.split(' ')[0] || user.user_metadata?.name?.split(' ')[0] || ''
      const link = project
        ? `${SITE_URL}/story/${project.id}`
        : `${SITE_URL}/dashboard`

      report.push({ email: user.email, hasStory: !!project })
      if (dryRun) continue

      try {
        await resend.emails.send({
          from: 'Mark at Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
          to: user.email,
          subject: 'One question to start with',
          html: `
            <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">Hi${firstName ? ` ${escapeHtml(firstName)}` : ''},</p>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                You signed up to Tell Me Your Story the other day — thank you. Starting is the hard bit,
                so here's one question to get going:
              </p>
              <div style="border-left: 3px solid #C4A882; padding: 8px 0 8px 18px; margin: 24px 0;">
                <p style="font-size: 20px; color: #1C1917; line-height: 1.5; margin: 0; font-style: italic;">${escapeHtml(question)}</p>
              </div>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                You don't have to write it yourself. Tap the microphone and talk — we'll type it up and keep the
                recording, so the voice is saved too. Two minutes is enough to see how it feels.
              </p>
              <div style="margin: 28px 0; text-align: center;">
                <a href="${link}" style="display: inline-block; background: #7C5C3B; color: white; padding: 12px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">Answer this question</a>
              </div>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                Would they rather answer it themselves? From your dashboard you can send them the questions —
                we'll email them one a week, and they just tap and talk. No app or account needed.
              </p>
              <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
                If something got in the way, reply and tell me what — it genuinely helps me fix it.
              </p>
              <p style="font-size: 14px; color: #3C3530; margin-top: 28px;">
                Mark<br><span style="color: #8C847E; font-size: 13px;">Founder, Tell Me Your Story</span>
              </p>
              ${gateEmailFooter(user.email)}
            </div>`,
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrl(user.email)}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        })

        await supabaseAdmin.from('nurture_emails').insert({ user_id: user.id, email_type: 'activation_nudge' })
        console.log('activation_nudge sent to:', user.email)
        sentCount++
      } catch (emailErr) {
        console.error('Activation email error:', user.email, emailErr.message)
      }
    }

    res.json({ sent: sentCount, checked: users.length, dryRun, ...(dryRun ? { wouldSend: report } : {}) })
  } catch (err) {
    console.error('Activation cron error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ─── Nurture: milestone emails (cron) ────────────────────────────────────────
// When a story reaches 10, 25 or 40 answered questions, email the owner once:
// "you've got enough for a book — preview it". Skips stories that already have
// a print order, people who opted out at signup, and anyone unsubscribed.
// Only the highest milestone reached is sent (no catch-up spam).
// Call daily: GET /cron/milestone-emails?key=CRON_SECRET   (add &dry=1 to preview)

const MILESTONES = [40, 25, 10]           // highest first
const MILESTONE_PRINT_FROM = '£21.99'     // keep in sync with PRINTED_BOOK_FROM_PRICE
const CHRISTMAS_PRINT_CUTOFF = new Date('2026-12-03T23:59:59Z') // keep in sync with lib/christmas.ts
const CHRISTMAS_SEASON_START = new Date('2026-10-01T00:00:00Z')

function milestoneEmail({ firstName, total, milestone, storyTitle, storyUrl, email }) {
  const title = escapeHtml(storyTitle || 'your story')
  const hi = `Hi${firstName ? ` ${escapeHtml(firstName)}` : ''},`

  const christmasLine =
    new Date() >= CHRISTMAS_SEASON_START && new Date() <= CHRISTMAS_PRINT_CUTOFF
      ? `<p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
           Thinking of it for Christmas? Order the printed book by <strong>3 December</strong> to be sure it arrives in time.
         </p>`
      : ''

  const copy = {
    10: {
      subject: `${total} stories written — enough for a first book`,
      heading: `${total} stories in “${title}”`,
      body: `That's already enough for a small book. Have a look at how it reads on the page — it's a lovely moment, seeing the answers set out like a real book.`,
      button: 'Preview your book',
    },
    25: {
      subject: `“${storyTitle || 'Your story'}” is turning into a real book`,
      heading: `${total} stories — this is a real book now`,
      body: `With ${total} answers, “${title}” has the shape of a proper keepsake. Preview it, and when you're happy you can order a printed copy from ${MILESTONE_PRINT_FROM}, including UK delivery. Every voice answer gets its own QR code in the book.`,
      button: 'Preview your book',
    },
    40: {
      subject: `Your book is ready to print`,
      heading: `${total} stories — ready to hold`,
      body: `“${title}” now has ${total} answers. That's a book the family will keep. Preview it one more time, then order a printed copy from ${MILESTONE_PRINT_FROM}, including UK delivery — or keep adding stories, there's no deadline.`,
      button: 'Preview and print',
    },
  }[milestone]

  return {
    subject: copy.subject,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">${hi}</p>
        <h1 style="font-size: 24px; color: #1C1917; line-height: 1.3;">${copy.heading}</h1>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">${copy.body}</p>
        ${christmasLine}
        <div style="margin: 28px 0; text-align: center;">
          <a href="${storyUrl}" style="display: inline-block; background: #7C5C3B; color: white; padding: 12px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">${copy.button}</a>
        </div>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          If there's anything you'd like the book to do that it doesn't, just reply — I read every message.
        </p>
        <p style="font-size: 14px; color: #3C3530; margin-top: 28px;">
          Mark<br><span style="color: #8C847E; font-size: 13px;">Founder, Tell Me Your Story</span>
        </p>
        ${gateEmailFooter(email)}
      </div>`,
  }
}

app.get('/cron/milestone-emails', async (req, res) => {
  if (!security.cronKeyOk(req, res)) return
  cronHeartbeat(req, res, 'milestone-emails')

  const dryRun = req.query.dry === '1'
  const report = []

  try {
    // Count non-empty answers per story (paged — Supabase returns 1,000 rows max)
    const answersPerProject = {}
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabaseAdmin
        .from('story_answers')
        .select('project_id, answer')
        .not('answer', 'is', null)
        .range(from, from + 999)
      if (error) throw error
      for (const row of data || []) {
        if (row.answer && row.answer.trim()) {
          answersPerProject[row.project_id] = (answersPerProject[row.project_id] || 0) + 1
        }
      }
      if (!data || data.length < 1000) break
    }

    const candidates = Object.entries(answersPerProject).filter(([, n]) => n >= MILESTONES[MILESTONES.length - 1])
    let sentCount = 0
    const userCache = {}

    for (const [projectId, total] of candidates) {
      const milestone = MILESTONES.find((m) => total >= m)

      const { data: project } = await supabaseAdmin
        .from('story_projects')
        .select('id, user_id, title')
        .eq('id', projectId)
        .maybeSingle()
      if (!project?.user_id) continue

      // Already had this milestone (or a higher one) for this story?
      const types = MILESTONES.filter((m) => m >= milestone).map((m) => `milestone_${m}:${projectId}`)
      const { data: sent } = await supabaseAdmin
        .from('nurture_emails')
        .select('email_type')
        .eq('user_id', project.user_id)
        .in('email_type', types)
      if (sent && sent.length) continue

      // Already ordered a printed copy of this story?
      const { count: printCount } = await supabaseAdmin
        .from('print_orders')
        .select('*', { count: 'exact', head: true })
        .eq('story_id', projectId)
      if ((printCount || 0) > 0) continue

      if (!userCache[project.user_id]) {
        const { data } = await supabaseAdmin.auth.admin.getUserById(project.user_id)
        userCache[project.user_id] = data?.user || null
      }
      const user = userCache[project.user_id]
      if (!user?.email) continue
      if (user.user_metadata?.email_opt_in === false) continue
      if (await isUnsubscribed(user.email)) continue

      const firstName = user.user_metadata?.full_name?.split(' ')[0] || user.user_metadata?.name?.split(' ')[0] || ''
      const message = milestoneEmail({
        firstName,
        total,
        milestone,
        storyTitle: project.title,
        storyUrl: `https://tellmeyourstory.uk/story/${projectId}`,
        email: user.email,
      })

      report.push({ email: user.email, story: project.title, answers: total, milestone })
      if (dryRun) continue

      try {
        await resend.emails.send({
          from: 'Mark at Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
          to: user.email,
          subject: message.subject,
          html: message.html,
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrl(user.email)}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        })

        // Record this milestone and any lower ones, so they're never sent later
        // One insert per row, so an existing lower milestone can't block the new one
        for (const m of MILESTONES.filter((x) => x <= milestone)) {
          const { error: logErr } = await supabaseAdmin
            .from('nurture_emails')
            .insert({ user_id: project.user_id, email_type: `milestone_${m}:${projectId}` })
          if (logErr && m === milestone) console.error('Milestone log error:', logErr.message)
        }

        console.log(`milestone_${milestone} sent to:`, user.email, '| story:', projectId)
        sentCount++
      } catch (emailErr) {
        console.error('Milestone email error:', user.email, emailErr.message)
      }
    }

    res.json({ sent: sentCount, checked: candidates.length, dryRun, ...(dryRun ? { wouldSend: report } : {}) })
  } catch (err) {
    console.error('Milestone cron error:', err.message)
    res.status(500).json({ error: err.message })
  }
})


// ─── Gift buyers: progress + review ask (cron) ───────────────────────────────
// A gift buyer never creates an account — they pay, get a link, and vanish.
// No other cron can see them, so after the confirmation email they hear nothing,
// not even whether the gift was ever used. This one reads redeemed gifts, counts
// the recipient's answers, and tells the buyer their gift is being used, with a
// real line from the story.
//
// Dedup lives in nurture_emails keyed to the RECIPIENT's user_id (the buyer has
// none) with the gift's id in email_type, so no schema change is needed.
// Call daily: GET /cron/gift-progress?key=CRON_SECRET   (add &dry=1 to preview)

const GIFT_MILESTONES = [40, 25, 10]      // highest first
const GIFT_INCLUDE_EXCERPT = true         // set false to send counts only, no story text

function giftEmailFooter(email) {
  return `
    <hr style="border: none; border-top: 1px solid #E8DDD0; margin: 32px 0 16px;">
    <p style="font-size: 11px; color: #A8A29E; line-height: 1.6;">
      You're getting this because you bought a gift at tellmeyourstory.uk.
      <a href="${unsubscribeUrl(email)}" style="color: #9C7C5C;">Unsubscribe</a> ·
      <a href="https://tellmeyourstory.uk/privacy" style="color: #9C7C5C;">Privacy</a>
    </p>`
}

function giftProgressEmail({ email, recipientName, total, milestone, question, answerExcerpt }) {
  const name = recipientName ? escapeHtml(recipientName) : 'They'
  const theyHave = recipientName ? `${name} has` : 'They have'

  const copy = {
    10: {
      subject: `${recipientName || 'Your gift'} has started`,
      heading: `${theyHave} answered ${total} questions`,
      body: `Your gift is being used. ${theyHave} written ${total} answers so far — these are memories that weren't written down anywhere before you gave this.`,
    },
    25: {
      subject: `${recipientName ? `${recipientName}'s` : 'Their'} story is becoming a book`,
      heading: `${total} stories now`,
      body: `${theyHave} answered ${total} questions. That's past the point where it stops being a questionnaire and starts being a book — enough for a proper keepsake with real weight to it.`,
    },
    40: {
      subject: `${recipientName ? `${recipientName}'s` : 'Their'} story is ready to print`,
      heading: `${total} stories — a finished book`,
      body: `${theyHave} answered ${total} questions. That's a full book: childhood, work, love, the lot. Whenever they're ready, they can order a printed copy from their account — every voice answer gets its own QR code so you can hear them read it.`,
    },
  }[milestone]

  const excerptBlock =
    GIFT_INCLUDE_EXCERPT && answerExcerpt
      ? `
      <div style="background: #F5F0E8; border-radius: 16px; padding: 24px; margin: 26px 0;">
        ${question ? `<p style="font-size: 12px; color: #9C7C5C; margin: 0 0 10px; text-transform: uppercase; letter-spacing: 0.08em;">${escapeHtml(question)}</p>` : ''}
        <p style="font-size: 15px; color: #3C3530; line-height: 1.75; font-style: italic; margin: 0;">“${escapeHtml(answerExcerpt)}”</p>
      </div>`
      : ''

  const reviewBlock =
    milestone >= 25
      ? `
      <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
        If this has been worth it, would you share an honest review? I'm building this on my own, and it helps other families decide whether to start before it's too late.
      </p>
      <div style="margin: 24px 0; text-align: center;">
        <a href="https://uk.trustpilot.com/evaluate/tellmeyourstory.uk" style="display: inline-block; background: #7C5C3B; color: white; padding: 12px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">Write a review</a>
        <p style="font-size: 12px; color: #8C847E; margin-top: 10px;">Takes about a minute</p>
      </div>`
      : `
      <p style="font-size: 14px; color: #8C847E; line-height: 1.7;">
        If you've got a minute, an honest <a href="https://uk.trustpilot.com/evaluate/tellmeyourstory.uk" style="color: #7C5C3B;">review</a> helps other families more than you'd think.
      </p>`

  const printOffer =
    milestone >= 40
      ? `
      <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
        If you'd like to give the printed book as well, just reply to this email and I'll sort it out with you directly.
      </p>`
      : ''

  return {
    subject: copy.subject,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <h1 style="font-size: 24px; color: #1C1917; line-height: 1.3;">${copy.heading}</h1>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">${copy.body}</p>
        ${excerptBlock}
        ${printOffer}
        ${reviewBlock}
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          Anything you'd like changed, just reply — I read every message myself.
        </p>
        <p style="font-size: 14px; color: #3C3530; margin-top: 28px;">
          Mark<br><span style="color: #8C847E; font-size: 13px;">Founder, Tell Me Your Story</span>
        </p>
        ${giftEmailFooter(email)}
      </div>`,
  }
}

app.get('/cron/gift-progress', async (req, res) => {
  if (!security.cronKeyOk(req, res)) return
  cronHeartbeat(req, res, 'gift-progress')

  const dryRun = req.query.dry === '1'
  const report = []

  try {
    const { data: gifts, error: giftsErr } = await supabaseAdmin
      .from('gift_purchases')
      .select('*')
      .not('redeemed_at', 'is', null)
    if (giftsErr) throw giftsErr

    let sentCount = 0

    for (const gift of gifts || []) {
      const giftKey = gift.id || gift.token
      if (!gift.buyer_email || !gift.redeemed_by || !giftKey) continue

      // The recipient's story for the type that was gifted
      const { data: projects } = await supabaseAdmin
        .from('story_projects')
        .select('id')
        .eq('user_id', gift.redeemed_by)
        .eq('story_type', gift.story_type)
      if (!projects?.length) continue

      const { data: answers } = await supabaseAdmin
        .from('story_answers')
        .select('project_id, section_id, answer, question_text')
        .in('project_id', projects.map((p) => p.id))
        .not('answer', 'is', null)

      const answered = (answers || []).filter((a) => a.answer && a.answer.trim())
      const total = answered.length
      const milestone = GIFT_MILESTONES.find((m) => total >= m)
      if (!milestone) continue

      // Already had this milestone, or a higher one, for this gift?
      const types = GIFT_MILESTONES.filter((m) => m >= milestone).map((m) => `gift_progress_${m}:${giftKey}`)
      const { data: alreadySent } = await supabaseAdmin
        .from('nurture_emails')
        .select('email_type')
        .eq('user_id', gift.redeemed_by)
        .in('email_type', types)
      if (alreadySent && alreadySent.length) continue

      if (await isUnsubscribed(gift.buyer_email)) continue

      // Their longest answer makes the best excerpt
      let question = ''
      let answerExcerpt = ''
      if (GIFT_INCLUDE_EXCERPT) {
        const best = answered.reduce((a, b) => (b.answer.length > a.answer.length ? b : a))
        answerExcerpt = excerpt(best.answer)
        // Quote it under the question it was asked, not a later rewrite.
        question = (best.question_text || '').trim()
        if (!question) question = await questionTextById(supabaseAdmin, best.section_id)
      }

      report.push({
        buyer: gift.buyer_email,
        recipient: gift.recipient_name,
        answers: total,
        milestone,
      })
      if (dryRun) continue

      const message = giftProgressEmail({
        email: gift.buyer_email,
        recipientName: gift.recipient_name,
        total,
        milestone,
        question,
        answerExcerpt,
      })

      try {
        await resend.emails.send({
          from: 'Mark at Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
          to: gift.buyer_email,
          subject: message.subject,
          html: message.html,
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrl(gift.buyer_email)}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        })

        // Record this milestone and any lower ones, so they're never sent later
        for (const m of GIFT_MILESTONES.filter((x) => x <= milestone)) {
          const { error: logErr } = await supabaseAdmin
            .from('nurture_emails')
            .insert({ user_id: gift.redeemed_by, email_type: `gift_progress_${m}:${giftKey}` })
          if (logErr && m === milestone) console.error('Gift progress log error:', logErr.message)
        }

        console.log(`gift_progress_${milestone} sent to buyer:`, gift.buyer_email)
        sentCount++
      } catch (emailErr) {
        console.error('Gift progress email error:', gift.buyer_email, emailErr.message)
      }
    }

    res.json({ sent: sentCount, checked: (gifts || []).length, dryRun, ...(dryRun ? { wouldSend: report } : {}) })
  } catch (err) {
    console.error('Gift progress cron error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ─── Scheduled gifts: email the recipient at the chosen time (cron) ──────────
// Sends gifts whose deliver_at has passed and that haven't been delivered.
// Overlap-safe and send-once: see server/giftDelivery.js.
// Call every 10 minutes: GET /cron/gift-deliveries?key=CRON_SECRET   (add &dry=1 to preview)
// Success: 200 {"due":0,"sent":0,"failed":0}. "failed" > 0 still returns 200
// (those gifts are retried next run and shown on the admin purchases page);
// a 500 means the run itself broke, e.g. the database couldn't be reached.
app.get('/cron/gift-deliveries', async (req, res) => {
  if (!security.cronKeyOk(req, res)) return
  try {
    const result = await deliverDueGifts({
      supabaseAdmin, resend, frontendUrl: FRONTEND_URL, dryRun: req.query.dry === '1',
    })
    if (result.due) console.log('Gift deliveries:', JSON.stringify({ ...result, wouldSend: undefined }))
    res.json(result)
    // Heartbeat after the reply, not awaited: it can never delay or stop deliveries.
    if (req.query.dry !== '1') recordCronRun(supabaseAdmin, 'gift-deliveries', true)
  } catch (err) {
    console.error('Gift deliveries cron error:', err.message)
    res.status(500).json({ error: err.message })
    if (req.query.dry !== '1') recordCronRun(supabaseAdmin, 'gift-deliveries', false, err.message)
  }
})


// ─── Print orders still waiting for an address (cron) ────────────────────────
// Call every 15 minutes: GET /cron/print-address-reminders?key=CRON_SECRET
// (add &dry=1 to list what would be sent without sending). One reminder per
// order, an hour after paying, if the address screen was never finished.
app.get('/cron/print-address-reminders', async (req, res) => {
  if (!security.cronKeyOk(req, res)) return
  const dryRun = req.query.dry === '1'
  try {
    const result = await printOrders.sendAddressReminders({
      supabaseAdmin, resend, frontendUrl: FRONTEND_URL, dryRun,
    })
    if (result.due) console.log('Print address reminders:', JSON.stringify({ ...result, wouldSend: undefined }))
    res.json(result)
    if (!dryRun) recordCronRun(supabaseAdmin, 'print-address-reminders', true)
  } catch (err) {
    console.error('Print address reminders cron error:', err.message)
    res.status(500).json({ error: err.message })
    if (!dryRun) recordCronRun(supabaseAdmin, 'print-address-reminders', false, err.message)
  }
})


// ─── Dormant stories: re-engage, then clear out (cron) ───────────────────────
// 71% of stories ever created have never had a single answer. Those rows cost
// almost nothing (no answers means no recordings and no photos), so this is not
// really about disk — it is about the 170 people who signed up, chose whose
// story to capture, and then stopped.
//
// Lifecycle, for a story with ZERO answers whose owner has never paid:
//    30 days  → nudge email with their first question, and notice of the clear-out
//    83 days  → final warning, seven days left
//    90 days  → deleted
//
// Safety rules, deliberately conservative:
//  · A story with even one answer is NEVER touched, at any age.
//  · An owner with any user_access row (i.e. who has paid) is NEVER touched.
//  · Nothing is deleted unless BOTH emails actually sent. No notice, no delete.
//  · Answers are re-counted immediately before deleting, so a story answered
//    after the warning survives.
//  · Sends are capped per run — 170 cold emails in one burst from a young
//    domain is a deliverability problem, so it drips instead.
//
// Progress is tracked in nurture_emails (email_type carries the project id), so
// there is no schema change and nothing new to migrate.
//
// Call daily: GET /cron/dormant-stories?key=CRON_SECRET   (add &dry=1 to preview)
// Tune the batch with &max=40.

const DORMANT_NUDGE_DAYS  = 30   // story age before the first email
const DORMANT_FINAL_DAYS  = 83   // story age before the final warning
const DORMANT_DELETE_DAYS = 90   // story age before deletion
const DORMANT_MAX_PER_RUN = 40   // emails per run, to protect deliverability

// Gaps measured from when the emails actually SENT, not from the story's age.
// Without these, a story that is already 200 days old when this first runs
// would be nudged on Monday, warned on Tuesday and deleted on Wednesday —
// which is exactly the backlog this was built to work through.
const DORMANT_MIN_DAYS_AFTER_NUDGE = 30
const DORMANT_MIN_DAYS_AFTER_FINAL = 7

function dormantNudgeEmail({ firstName, storyTitle, question, storyUrl, email, daysLeft }) {
  const hi = `Hi${firstName ? ` ${escapeHtml(firstName)}` : ''},`
  const title = escapeHtml(storyTitle || 'your story')

  return {
    subject: `One question to start “${storyTitle || 'your story'}”`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">${hi}</p>
        <h1 style="font-size: 24px; color: #1C1917; line-height: 1.3;">You started “${title}” but haven't answered anything yet</h1>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          That's the hardest part done — deciding to do it at all. Here's the first question, and it takes about two minutes to answer. You can speak it instead of typing if that's easier.
        </p>
        <div style="background: #F5F0E8; border-radius: 16px; padding: 24px; margin: 26px 0;">
          <p style="font-size: 17px; color: #3C3530; line-height: 1.6; margin: 0; font-style: italic;">“${escapeHtml(question)}”</p>
        </div>
        <div style="margin: 28px 0; text-align: center;">
          <a href="${storyUrl}" style="display: inline-block; background: #7C5C3B; color: white; padding: 12px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">Answer this question</a>
        </div>
        <p style="font-size: 14px; color: #8C847E; line-height: 1.7;">
          If you've changed your mind that's completely fine — empty stories are cleared from our system after ${daysLeft} more days. Answer anything at all and it stays for good.
        </p>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          If something got in the way, reply and tell me — I read every message myself.
        </p>
        <p style="font-size: 14px; color: #3C3530; margin-top: 28px;">
          Mark<br><span style="color: #8C847E; font-size: 13px;">Founder, Tell Me Your Story</span>
        </p>
        ${gateEmailFooter(email)}
      </div>`,
  }
}

function dormantFinalEmail({ firstName, storyTitle, question, storyUrl, email }) {
  const hi = `Hi${firstName ? ` ${escapeHtml(firstName)}` : ''},`
  const title = escapeHtml(storyTitle || 'your story')

  return {
    subject: `“${storyTitle || 'Your story'}” will be cleared in 7 days`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">${hi}</p>
        <h1 style="font-size: 24px; color: #1C1917; line-height: 1.3;">Last chance to keep “${title}”</h1>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          It's still completely empty, so in seven days it'll be cleared from our system. Nothing is lost by that — there's nothing in it yet — but I didn't want it to happen without telling you.
        </p>
        <p style="font-size: 15px; color: #5C534E; line-height: 1.7;">
          Answering a single question keeps it, permanently:
        </p>
        <div style="background: #F5F0E8; border-radius: 16px; padding: 24px; margin: 26px 0;">
          <p style="font-size: 17px; color: #3C3530; line-height: 1.6; margin: 0; font-style: italic;">“${escapeHtml(question)}”</p>
        </div>
        <div style="margin: 28px 0; text-align: center;">
          <a href="${storyUrl}" style="display: inline-block; background: #7C5C3B; color: white; padding: 12px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">Keep my story</a>
        </div>
        <p style="font-size: 14px; color: #3C3530; margin-top: 28px;">
          Mark<br><span style="color: #8C847E; font-size: 13px;">Founder, Tell Me Your Story</span>
        </p>
        ${gateEmailFooter(email)}
      </div>`,
  }
}

app.get('/cron/dormant-stories', async (req, res) => {
  if (!security.cronKeyOk(req, res)) return
  cronHeartbeat(req, res, 'dormant-stories')

  const dryRun = req.query.dry === '1'
  const maxPerRun = Math.min(Math.max(parseInt(req.query.max, 10) || DORMANT_MAX_PER_RUN, 1), 200)
  const report = { nudged: [], warned: [], deleted: [], skipped: {} }
  const skip = (why) => { report.skipped[why] = (report.skipped[why] || 0) + 1 }

  try {
    // Answer counts per project (paged — Supabase returns 1,000 rows max)
    const answersPerProject = {}
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabaseAdmin
        .from('story_answers')
        .select('project_id, answer')
        .not('answer', 'is', null)
        .range(from, from + 999)
      if (error) throw error
      for (const row of data || []) {
        if (row.answer && row.answer.trim()) {
          answersPerProject[row.project_id] = (answersPerProject[row.project_id] || 0) + 1
        }
      }
      if (!data || data.length < 1000) break
    }

    const { data: projects, error: projErr } = await supabaseAdmin
      .from('story_projects')
      .select('id, user_id, title, story_type, created_at')
      .order('created_at', { ascending: true })
    if (projErr) throw projErr

    const empty = (projects || []).filter((p) => !answersPerProject[p.id])

    const userCache = {}
    const paidCache = {}
    const questionCache = {}
    let sent = 0

    for (const project of empty) {
      const ageDays = (Date.now() - new Date(project.created_at).getTime()) / 86_400_000
      if (ageDays < DORMANT_NUDGE_DAYS) { skip('too new'); continue }
      if (!project.user_id) { skip('no owner'); continue }

      // Never touch a paying customer's work.
      if (paidCache[project.user_id] === undefined) {
        const { count } = await supabaseAdmin
          .from('user_access')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', project.user_id)
        paidCache[project.user_id] = (count || 0) > 0
      }
      if (paidCache[project.user_id]) { skip('owner has paid'); continue }

      const nudgeType = `dormant_nudge:${project.id}`
      const finalType = `dormant_final:${project.id}`
      const { data: logged } = await supabaseAdmin
        .from('nurture_emails')
        .select('email_type, created_at')
        .eq('user_id', project.user_id)
        .in('email_type', [nudgeType, finalType])
      const sentAt = {}
      for (const r of logged || []) sentAt[r.email_type] = r.created_at
      const done = new Set(Object.keys(sentAt))

      // Days since each email went out. Null when we cannot tell, which is
      // treated as "not long enough" so nothing is deleted on a missing date.
      const daysSince = (type) => {
        const t = sentAt[type] ? new Date(sentAt[type]).getTime() : NaN
        return Number.isFinite(t) ? (Date.now() - t) / 86_400_000 : null
      }

      // ── Delete: warned, still empty, past the deadline ────────────────────
      const sinceFinal = daysSince(finalType)
      if (
        ageDays >= DORMANT_DELETE_DAYS &&
        done.has(nudgeType) && done.has(finalType) &&
        sinceFinal !== null && sinceFinal >= DORMANT_MIN_DAYS_AFTER_FINAL
      ) {
        // Re-count this one project right now — it may have been answered since.
        const { count: liveAnswers } = await supabaseAdmin
          .from('story_answers')
          .select('*', { count: 'exact', head: true })
          .eq('project_id', project.id)
          .not('answer', 'is', null)
        if ((liveAnswers || 0) > 0) { skip('answered after warning'); continue }

        report.deleted.push({ id: project.id, title: project.title, ageDays: Math.round(ageDays) })
        if (dryRun) continue

        try {
          await supabaseAdmin.from('storyteller_links').delete().eq('project_id', project.id)
          await supabaseAdmin.from('story_answers').delete().eq('project_id', project.id)
          const { error: delErr } = await supabaseAdmin.from('story_projects').delete().eq('id', project.id)
          if (delErr) throw delErr
          console.log('Dormant story deleted:', project.id, project.title)
        } catch (delErr) {
          console.error('Dormant delete error:', project.id, delErr.message)
        }
        continue
      }

      // Everything below sends an email, so respect the per-run cap.
      if (sent >= maxPerRun) { skip('over batch limit'); continue }

      const sinceNudge = daysSince(nudgeType)
      const stage =
        !done.has(nudgeType) ? 'nudge'
        : (!done.has(finalType)
           && ageDays >= DORMANT_FINAL_DAYS
           && sinceNudge !== null
           && sinceNudge >= DORMANT_MIN_DAYS_AFTER_NUDGE) ? 'final'
        : null
      if (!stage) { skip('waiting'); continue }

      if (!userCache[project.user_id]) {
        const { data } = await supabaseAdmin.auth.admin.getUserById(project.user_id)
        userCache[project.user_id] = data?.user || null
      }
      const user = userCache[project.user_id]
      if (!user?.email) { skip('no email address'); continue }
      if (user.user_metadata?.email_opt_in === false) { skip('opted out'); continue }
      if (await isUnsubscribed(user.email)) { skip('unsubscribed'); continue }

      // This story's next question (its first, unless they've customised it)
      // — something concrete to answer.
      if (!questionCache[project.id]) {
        const story = await loadQuestionList(supabaseAdmin, project.id)
        questionCache[project.id] = story?.next?.question || 'What did your childhood home smell like?'
      }

      const firstName = user.user_metadata?.full_name?.split(' ')[0]
        || user.user_metadata?.name?.split(' ')[0] || ''
      const details = {
        firstName,
        storyTitle: project.title,
        question: questionCache[project.id],
        storyUrl: `${SITE_URL}/story/${project.id}`,
        email: user.email,
        daysLeft: Math.max(1, Math.round(DORMANT_DELETE_DAYS - ageDays)),
      }

      report[stage === 'nudge' ? 'nudged' : 'warned'].push({
        email: user.email, title: project.title, ageDays: Math.round(ageDays),
      })
      if (dryRun) { sent++; continue }

      const message = stage === 'nudge' ? dormantNudgeEmail(details) : dormantFinalEmail(details)

      try {
        await resend.emails.send({
          from: 'Mark at Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
          to: user.email,
          subject: message.subject,
          html: message.html,
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrl(user.email)}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        })
        await supabaseAdmin
          .from('nurture_emails')
          .insert({ user_id: project.user_id, email_type: stage === 'nudge' ? nudgeType : finalType })
        console.log(`dormant_${stage} sent to:`, user.email, '| story:', project.id)
        sent++
      } catch (emailErr) {
        console.error('Dormant email error:', user.email, emailErr.message)
      }
    }

    res.json({
      dryRun,
      emptyStories: empty.length,
      nudged: report.nudged.length,
      warned: report.warned.length,
      deleted: report.deleted.length,
      skipped: report.skipped,
      ...(dryRun ? { detail: report } : {}),
    })
  } catch (err) {
    console.error('Dormant stories cron error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ─── Storyteller links ("Send Mum her questions") ────────────────────────────
// The storyteller answers from /tell/:token with no account. Every read and
// write for them goes through these endpoints using the secret token, with the
// service role — the browser never gets direct database access.

const STORYTELLER_FREE_LIMIT = 5
const SITE_URL = 'https://tellmeyourstory.uk'

async function getStorytellerLink(token) {
  if (!token || typeof token !== 'string' || token.length < 20) return null
  const { data } = await supabaseAdmin
    .from('storyteller_links')
    .select('*')
    .eq('token', token)
    .maybeSingle()
  return data || null
}

/** Same rule as the editor: story access for this type (or "all") AND export access. */
async function ownerHasPaidAccess(userId, storyType) {
  const { data } = await supabaseAdmin.from('user_access').select('*').eq('user_id', userId)
  const rows = data || []
  const all = rows.some((r) => r.access_type === 'story' && r.story_type === 'all')
  const story = all || rows.some((r) => r.access_type === 'story' && r.story_type === storyType)
  // 'all' and 'premium' are what gifts redeemed before December 2026 saved.
  const exp = rows.some((r) => r.access_type === 'export' && ['text_only', 'with_images', 'all', 'premium'].includes(r.variant))
  return story && exp
}

async function storytellerContext(link) {
  // The story's own question list (shared/questionList.mjs): the standard
  // questions for its type, minus hidden, with its rewording, plus its own
  // questions, in its order. Each question's `question` is already the right
  // wording: the one it was answered under if answered, else the current one.
  const story = await loadQuestionList(supabaseAdmin, link.project_id)
  const project = story?.project || null

  // Every non-empty answer counts towards the free limit, hidden questions
  // included, so hiding an answered question can't free up a slot.
  const answerBySection = {}
  for (const a of story?.answers || []) {
    if (a.answer && a.answer.trim()) answerBySection[a.section_id] = a.answer
  }
  const answeredCount = Object.keys(answerBySection).length
  const paid = project ? await ownerHasPaidAccess(project.user_id, project.story_type) : false
  return {
    project,
    sections: story?.visible || [],      // what can be asked, in order
    answerBySection,
    answeredCount,
    paid,
    next: story?.next || null,           // what the weekly email sends
    pinnedNext: story?.pinnedNext || null,
  }
}

function storytellerLimitReached(ctx, sectionId) {
  if (ctx.paid) return false
  if (sectionId && ctx.answerBySection[sectionId]) return false // editing an existing answer is fine
  return ctx.answeredCount >= STORYTELLER_FREE_LIMIT
}

// Tell the owner when their storyteller answers — at most once every 3 hours
async function notifyOwnerOfAnswer(link, ctx, sectionId, answer) {
  try {
    const last = link.last_owner_notified_at ? new Date(link.last_owner_notified_at).getTime() : 0
    if (Date.now() - last < 3 * 60 * 60 * 1000) return

    const { data } = await supabaseAdmin.auth.admin.getUserById(ctx.project.user_id)
    const owner = data?.user
    if (!owner?.email) return

    const section = ctx.sections.find((s) => s.id === sectionId)
    const askedQuestion = section?.question || ''
    const who = escapeHtml(storytellerDisplayName(link))
    await resend.emails.send({
      from: 'Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
      to: owner.email,
      subject: `${storytellerDisplayName(link)} just answered a question`,
      html: `
        <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
          <h1 style="font-size: 22px; color: #1C1917;">${who} just answered a question</h1>
          <div style="border-left: 3px solid #C4A882; padding: 4px 0 4px 18px; margin: 24px 0;">
            <p style="font-size: 13px; color: #86664A; margin: 0 0 8px; font-style: italic;">${escapeHtml(askedQuestion)}</p>
            <p style="font-size: 16px; color: #3C3530; line-height: 1.7; margin: 0;">“${escapeHtml(excerpt(answer, 280))}”</p>
          </div>
          <div style="margin: 28px 0; text-align: center;">
            <a href="${SITE_URL}/story/${ctx.project.id}?q=${encodeURIComponent(sectionId)}" style="display: inline-block; background: #7C5C3B; color: white; padding: 12px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">Read it in “${escapeHtml(ctx.project.title || 'your story')}”</a>
          </div>
          <p style="font-size: 12px; color: #8C847E;">You're getting this because you invited ${escapeHtml(storytellerDisplayName(link, 'your storyteller'))} to answer questions in your story.</p>
        </div>`,
    })
    await supabaseAdmin.from('storyteller_links').update({ last_owner_notified_at: new Date().toISOString() }).eq('id', link.id)
  } catch (err) {
    console.error('Owner notify error:', err.message)
  }
}

/** She / he / they, from the story type. Anything else (life, someone else) is "they". */
function storytellerPronoun(storyType) {
  if (storyType === 'mum' || storyType === 'grandma') return 'she'
  if (storyType === 'dad' || storyType === 'grandad') return 'he'
  return 'they'
}

/** The storyteller's name, or a neutral word when the family didn't give one. */
function storytellerDisplayName(link, fallback = 'Your storyteller') {
  const name = String(link.storyteller_name || '').trim()
  return name && name !== 'them' ? name : fallback
}

/**
 * Service email to the buyer, once per storyteller link, when the shared free
 * answers run out and the storyteller can't carry on. Never sent to the
 * storyteller, and sent whatever their marketing choice (it's about their
 * story, with no offer in it). The nurture_emails row is claimed before
 * sending so two answers at once can't send it twice.
 */
async function notifyOwnerOfFreeLimit(link, ctx) {
  const emailType = `storyteller_limit:${link.id}`
  try {
    if (ctx.paid || !ctx.project) return
    const userId = ctx.project.user_id
    const { data: sent } = await supabaseAdmin.from('nurture_emails').select('id')
      .eq('user_id', userId).eq('email_type', emailType).limit(1)
    if (sent && sent.length) return
    const { data: claimed, error: claimErr } = await supabaseAdmin.from('nurture_emails')
      .insert({ user_id: userId, email_type: emailType }).select('id').single()
    if (claimErr || !claimed) return

    const { data } = await supabaseAdmin.auth.admin.getUserById(userId)
    const owner = data?.user
    if (!owner?.email) return

    const name = storytellerDisplayName(link)
    const pronoun = storytellerPronoun(ctx.project.story_type)
    const subject = `${name} has used the free questions — unlock the rest so ${pronoun} can keep going`
    const who = escapeHtml(name)
    const whoMid = escapeHtml(storytellerDisplayName(link, 'your storyteller'))
    try {
      await resend.emails.send({
        from: 'Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
        to: owner.email,
        subject,
        html: `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin: 0;">
        <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
          <h1 style="font-size: 22px; color: #1C1917;">${who} has used the free questions</h1>
          <p style="font-size: 16px; color: #3C3530; line-height: 1.7;">
            ${who} has answered the ${STORYTELLER_FREE_LIMIT} free questions in “${escapeHtml(ctx.project.title || 'your story')}”.
            To let ${pronoun === 'they' ? 'them' : pronoun === 'she' ? 'her' : 'him'} carry on, unlock the rest of the questions.
            ${who}'s page says we've let you know, and ${pronoun} won't be asked to pay anything.
          </p>
          <div style="margin: 28px 0; text-align: center;">
            <a href="${SITE_URL}/story/${ctx.project.id}" style="display: inline-block; background: #7C5C3B; color: white; padding: 12px 32px; border-radius: 100px; font-size: 14px; text-decoration: none; font-weight: 500;">Unlock the rest</a>
          </div>
          <p style="font-size: 12px; color: #8C847E;">You're getting this because you invited ${whoMid} to answer questions in your story. We only send it once.</p>
        </div>
</body></html>`,
      })
    } catch (err) {
      // Not sent: free the claim so the next answer or visit tries again.
      await supabaseAdmin.from('nurture_emails').delete().eq('id', claimed.id)
      throw err
    }
  } catch (err) {
    console.error('Free-limit email error:', err.message)
  }
}

// Load the storyteller page
app.get('/storyteller/:token', async (req, res) => {
  try {
    const link = await getStorytellerLink(req.params.token)
    if (!link) return res.status(404).json({ error: 'Link not found' })

    const ctx = await storytellerContext(link)
    if (!ctx.project) return res.status(404).json({ error: 'Story not found' })

    const limitReached = storytellerLimitReached(ctx)
    if (limitReached) notifyOwnerOfFreeLimit(link, ctx) // once per link; don't make the page wait

    res.json({
      storytellerName: storytellerDisplayName(link, ''),
      fromName: link.from_name,
      storyTitle: ctx.project.title,
      paused: link.paused,
      hasEmail: !!link.storyteller_email,
      answeredCount: ctx.answeredCount,
      limitReached,
      freeLimit: ctx.paid ? null : STORYTELLER_FREE_LIMIT,
      questions: ctx.sections.map((s) => ({
        id: s.id,
        chapter: s.chapter,
        // Already answered? The wording they answered, not a later rewrite.
        question: s.question,
        answer: ctx.answerBySection[s.id] || '',
      })),
      // Set only when the owner chose "send this one next": the page opens on
      // it. Otherwise null and the page resumes where they left off, as before.
      nextQuestionId: ctx.pinnedNext?.id || null,
    })
  } catch (err) {
    console.error('Storyteller load error:', err.message)
    res.status(500).json({ error: 'Could not load the questions' })
  }
})

// Store a voice recording from the signed-in app, transcoded to MP3.
// The browser used to upload straight to Supabase, where RLS checked who it
// was. Doing the upload here would lose that, so it's checked explicitly.
app.post('/voice/store', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No audio file provided' })

    const { projectId, sectionId } = req.body
    if (!projectId || !sectionId) {
      return res.status(400).json({ error: 'Missing projectId or sectionId' })
    }

    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
    if (!token) return res.status(401).json({ error: 'Not signed in' })

    const { data: { user }, error: authErr } = await supabaseAdmin.auth.getUser(token)
    if (authErr || !user) return res.status(401).json({ error: 'Not signed in' })

    const { data: project } = await supabaseAdmin
      .from('story_projects')
      .select('user_id')
      .eq('id', projectId)
      .maybeSingle()

    if (!project || project.user_id !== user.id) {
      return res.status(403).json({ error: 'Not your story' })
    }

    const { publicUrl, transcoded } = await storeRecording({
      supabaseAdmin,
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      projectId,
      sectionId,
    })

    res.json({ audioUrl: publicUrl, transcoded })
  } catch (err) {
    console.error('Voice store error:', err.message)
    res.status(500).json({ error: 'Could not save the recording' })
  }
})

// Save a typed (or transcribed) answer
app.post('/storyteller/:token/answer', async (req, res) => {
  try {
    const link = await getStorytellerLink(req.params.token)
    if (!link) return res.status(404).json({ error: 'Link not found' })

    const { sectionId, answer, together } = req.body || {}
    const text = typeof answer === 'string' ? answer.trim().slice(0, 20000) : ''
    if (!sectionId || !text) return res.status(400).json({ error: 'Please write or record an answer first' })

    const ctx = await storytellerContext(link)
    const section = ctx.sections.find((s) => s.id === sectionId)
    if (!section) return res.status(400).json({ error: 'Unknown question' })
    if (storytellerLimitReached(ctx, sectionId)) {
      notifyOwnerOfFreeLimit(link, ctx)
      return res.status(402).json({ error: 'limit', limitReached: true })
    }

    // Store the question with the answer. section.question is already the
    // wording an existing answer was given under, if there is one.
    const questionText = section.question || null

    const { error } = await supabaseAdmin
      .from('story_answers')
      .upsert({ project_id: link.project_id, section_id: sectionId, answer: text, question_text: questionText, updated_at: new Date().toISOString() }, { onConflict: 'project_id,section_id' })
    if (error) throw error

    const wasNew = !ctx.answerBySection[sectionId]
    const answeredCount = ctx.answeredCount + (wasNew ? 1 : 0)
    ctx.answerBySection[sectionId] = text

    // "Answer together now": the family member is sitting with them, so no
    // "X just answered" email to that same person.
    if (together !== true) notifyOwnerOfAnswer(link, ctx, sectionId, text) // don't make the storyteller wait for it

    // First answer through this link (step 2's reminders stop on it). Its own
    // update, and errors ignored, so a missing column (SQL not yet run in
    // server/sql/storyteller_links_invite.sql) can never stop an answer saving.
    if (!link.first_answered_at) {
      supabaseAdmin.from('storyteller_links').update({ first_answered_at: new Date().toISOString() })
        .eq('id', link.id).is('first_answered_at', null)
        .then(({ error: e }) => { if (e) console.warn('first_answered_at not set:', e.message) })
    }

    const nowAtLimit = !ctx.paid && answeredCount >= STORYTELLER_FREE_LIMIT
    if (nowAtLimit) notifyOwnerOfFreeLimit(link, ctx)

    res.json({
      ok: true,
      answeredCount,
      limitReached: nowAtLimit,
    })
  } catch (err) {
    console.error('Storyteller answer error:', err.message)
    res.status(500).json({ error: "Sorry — your answer couldn't be saved. Please try again." })
  }
})

// Save a voice recording (the page transcribes via /transcribe first)
app.post('/storyteller/:token/recording', upload.single('audio'), async (req, res) => {
  try {
    const link = await getStorytellerLink(req.params.token)
    if (!link) return res.status(404).json({ error: 'Link not found' })
    if (!req.file) return res.status(400).json({ error: 'No recording received' })

    const { sectionId, transcript = '', durationSeconds = '0' } = req.body || {}
    const ctx = await storytellerContext(link)
    if (!ctx.sections.some((s) => s.id === sectionId)) return res.status(400).json({ error: 'Unknown question' })
    if (storytellerLimitReached(ctx, sectionId)) {
      notifyOwnerOfFreeLimit(link, ctx)
      return res.status(402).json({ error: 'limit', limitReached: true })
    }

    const type = req.file.mimetype || 'audio/mp4'
       const { publicUrl } = await storeRecording({
     supabaseAdmin,
     buffer: req.file.buffer,
     mimeType: type,
     projectId: link.project_id,
     sectionId,
   })

    const { data: rec, error: dbErr } = await supabaseAdmin
      .from('voice_recordings')
      .upsert({
        section_id: sectionId,
        project_id: link.project_id,
        audio_url: publicUrl,
        transcript: String(transcript).slice(0, 20000),
        duration_seconds: Math.max(1, parseInt(durationSeconds, 10) || 1),
      }, { onConflict: 'section_id,project_id' })
      .select()
      .single()
    if (dbErr) throw dbErr

    res.json({ ok: true, recordingId: rec.id })
  } catch (err) {
    console.error('Storyteller recording error:', err.message)
    res.status(500).json({ error: "Sorry — your recording couldn't be saved. Please try again." })
  }
})

// Storyteller turns weekly emails off (link in every email)
/** Stops the weekly questions. Returns false if the database refused. */
async function stopStorytellerEmails(link) {
  const { error } = await supabaseAdmin.from('storyteller_links').update({ paused: true }).eq('id', link.id)
  if (error) {
    console.error('Storyteller stop error:', error.message)
    return false
  }
  // Mark it as the storyteller's own choice, which the family can't undo
  // (see storyteller_links_invite.sql). Separate update so `paused` above still
  // works before that SQL has been run.
  const { error: stopErr } = await supabaseAdmin.from('storyteller_links')
    .update({ emails_stopped_at: new Date().toISOString() }).eq('id', link.id)
  if (stopErr) console.warn('emails_stopped_at not set:', stopErr.message)
  return true
}

/** A plain page for a storyteller who opened the unsubscribe link directly. */
function storytellerStopPage(heading, body, button = '') {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${heading}</title></head>
    <body style="font-family:Georgia,serif;background:#F5F0E8;margin:0;padding:60px 20px;">
      <div style="max-width:480px;margin:0 auto;background:#fff;border-radius:20px;padding:40px 28px;text-align:center;">
        <h1 style="font-size:24px;color:#1C1917;margin:0 0 14px;">${heading}</h1>
        <p style="font-size:17px;color:#5C534E;line-height:1.7;margin:0;">${body}</p>
        ${button}
      </div>
    </body></html>`
}

// Mail apps' own "Unsubscribe" button POSTs here (one-click). The "Stop these
// emails" page posts here too, with ?page=1, and gets a page back.
app.post('/storyteller/:token/stop-emails', async (req, res) => {
  const asPage = req.query.page === '1'
  const link = await getStorytellerLink(req.params.token)
  if (!link) {
    return asPage
      ? res.status(404).send(storytellerStopPage('Link not found', 'This link has expired. The emails may already have stopped.'))
      : res.status(404).json({ error: 'Link not found' })
  }
  const ok = await stopStorytellerEmails(link)
  if (asPage) {
    return ok
      ? res.send(storytellerStopPage("That's done", "You won't get any more questions by email. Your answers are all kept safe."))
      : res.status(500).send(storytellerStopPage('Something went wrong', 'Please try again in a minute.'))
  }
  if (!ok) return res.status(500).json({ error: 'Could not stop the emails' })
  res.json({ ok: true })
})

// Opening the unsubscribe link directly (a mail app without one-click). It
// asks first rather than stopping on a GET, because link checkers open links
// in emails and would otherwise stop the questions without anyone choosing to.
app.get('/storyteller/:token/stop-emails', async (req, res) => {
  const link = await getStorytellerLink(req.params.token)
  if (!link) return res.status(404).send(storytellerStopPage('Link not found', 'This link has expired. The emails may already have stopped.'))
  const action = `/storyteller/${encodeURIComponent(req.params.token)}/stop-emails?page=1`
  res.send(storytellerStopPage(
    'Stop the weekly questions?',
    `You won't get any more questions from ${escapeHtml(link.from_name || 'your family')} by email. Your answers are all kept safe.`,
    `<form method="post" action="${action}" style="margin:28px 0 0;">
       <button type="submit" style="background:#7C5C3B;color:#fff;border:0;padding:14px 32px;border-radius:100px;font-size:17px;font-family:inherit;cursor:pointer;">Stop these emails</button>
     </form>`,
  ))
})

/**
 * Headers for every email sent to a storyteller, so mail apps show their own
 * "Unsubscribe" button. One-click (RFC 8058): the mail app POSTs to the same
 * stop endpoint as the "Stop these emails" link.
 */
function storytellerUnsubscribeHeaders(link) {
  const server = process.env.SERVER_URL || 'https://tellmeyourstoryimproved.onrender.com'
  return {
    'List-Unsubscribe': `<${server}/storyteller/${encodeURIComponent(link.token)}/stop-emails>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  }
}

function storytellerPromptEmail(link, ctx, section, isInvite) {
  const url = `${SITE_URL}/tell/${link.token}?q=${encodeURIComponent(section.id)}`
  const stopUrl = `${SITE_URL}/tell/${link.token}?stop=1`
  const name = escapeHtml(storytellerDisplayName(link, ''))
  const from = escapeHtml(link.from_name)
  const intro = isInvite
    ? `<p style="font-size: 16px; color: #5C534E; line-height: 1.7;">${from} would love to hear your stories, and has set up a little book of questions for you. There's nothing to download and no password — just tap the button, then talk or type your answer.</p>`
    : `<p style="font-size: 16px; color: #5C534E; line-height: 1.7;">Here's this week's question from ${from}. Take as long as you like — there's no right or wrong answer.</p>`

  return {
    subject: isInvite ? `${link.from_name} has a question for you` : `This week's question from ${link.from_name}`,
    html: `
      <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
        <p style="font-size: 16px; color: #5C534E; line-height: 1.7;">${name ? `Hello ${name},` : 'Hello,'}</p>
        ${intro}
        <div style="background: #F5F0E8; border-radius: 16px; padding: 28px 24px; margin: 28px 0; text-align: center;">
          <p style="font-size: 13px; color: #86664A; letter-spacing: 0.12em; text-transform: uppercase; margin: 0 0 12px;">${escapeHtml(section.chapter || 'Your story')}</p>
          <p style="font-size: 22px; color: #1C1917; line-height: 1.4; margin: 0 0 24px;">${escapeHtml(section.question)}</p>
          <a href="${url}" style="display: inline-block; background: #7C5C3B; color: white; padding: 14px 34px; border-radius: 100px; font-size: 16px; text-decoration: none; font-weight: 600;">Answer this question</a>
          <p style="font-size: 13px; color: #8C847E; margin: 14px 0 0;">You can speak your answer out loud — we'll type it up.</p>
        </div>
        <p style="font-size: 12px; color: #8C847E; line-height: 1.6;">
          ${from} asked Tell Me Your Story to send you these questions.
          <a href="${stopUrl}" style="color: #86664A;">Stop these emails</a>
        </p>
      </div>`,
  }
}

/** The owner's "send next" choice if still open, else the first unanswered question. */
function nextUnanswered(ctx) {
  return ctx.next
}

// Owner sends the invite email now (from the dashboard)
app.post('/storyteller-links/:id/invite', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || ''
    const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
    if (!accessToken) return res.status(401).json({ error: 'Please sign in' })
    const { data: authData } = await supabaseAdmin.auth.getUser(accessToken)
    const userId = authData?.user?.id
    if (!userId) return res.status(401).json({ error: 'Please sign in' })

    const { data: link } = await supabaseAdmin.from('storyteller_links').select('*').eq('id', req.params.id).maybeSingle()
    if (!link) return res.status(404).json({ error: 'Link not found' })

    const ctx = await storytellerContext(link)
    if (!ctx.project || ctx.project.user_id !== userId) return res.status(403).json({ error: 'Not your story' })
    if (!link.storyteller_email) return res.status(400).json({ error: 'Add their email address first' })
    // They tapped "Stop these emails" themselves: the family can't override that.
    if (link.emails_stopped_at) {
      return res.status(409).json({ error: `${storytellerDisplayName(link, 'They')} asked us to stop emailing, so we can't send this. You can still send them the link yourself.` })
    }

    // Guard against repeated clicks
    if (link.last_prompted_at && Date.now() - new Date(link.last_prompted_at).getTime() < 10 * 60 * 1000) {
      return res.status(429).json({ error: 'We sent it a moment ago — give it a few minutes to arrive.' })
    }

    const section = nextUnanswered(ctx) || ctx.sections[0]
    if (!section) return res.status(400).json({ error: 'This story has no questions yet' })

    const message = storytellerPromptEmail(link, ctx, section, true)
    await resend.emails.send({
      from: `${link.from_name} via Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>`,
      to: link.storyteller_email,
      replyTo: authData.user.email,
      subject: message.subject,
      html: message.html,
      headers: storytellerUnsubscribeHeaders(link),
    })
    await supabaseAdmin.from('storyteller_links').update({ last_prompted_at: new Date().toISOString(), paused: false }).eq('id', link.id)
    res.json({ ok: true })
  } catch (err) {
    console.error('Storyteller invite error:', err.message)
    res.status(500).json({ error: "Couldn't send the email. Please try again." })
  }
})

// Weekly question emails. Call daily: GET /cron/storyteller-prompts?key=CRON_SECRET (&dry=1 to preview)
// &link=<storyteller_links.id> limits the run to that one invite (for testing,
// or re-sending one by hand). It only narrows the run: the day, paused and
// once-a-week checks still apply.
app.get('/cron/storyteller-prompts', async (req, res) => {
  if (!security.cronKeyOk(req, res)) return
  const dryRun = req.query.dry === '1'
  const onlyLink = typeof req.query.link === 'string' ? req.query.link : null
  if (onlyLink && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(onlyLink)) {
    return res.status(400).json({ error: 'link must be a storyteller link id' })
  }
  const report = []

  try {
    // Today's weekday in the UK (0 = Sunday)
    const ukDay = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
      new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'Europe/London' }).format(new Date()),
    )

    let linksQuery = supabaseAdmin
      .from('storyteller_links')
      .select('*')
      .eq('prompt_day', ukDay)
      .eq('paused', false)
      .not('storyteller_email', 'is', null)
    if (onlyLink) linksQuery = linksQuery.eq('id', onlyLink)
    const { data: links, error } = await linksQuery
    if (error) throw error

    let sent = 0
    for (const link of links || []) {
      if (link.emails_stopped_at) continue // they stopped the emails themselves
      if (link.last_prompted_at && Date.now() - new Date(link.last_prompted_at).getTime() < 6 * 24 * 60 * 60 * 1000) continue

      const ctx = await storytellerContext(link)
      if (!ctx.project) continue
      if (storytellerLimitReached(ctx)) continue // owner needs to unlock more first
      const section = nextUnanswered(ctx)
      if (!section) continue // every question answered

      report.push({ to: link.storyteller_email, story: ctx.project.title, question: section.question })
      if (dryRun) continue

      try {
        const message = storytellerPromptEmail(link, ctx, section, false)
        await resend.emails.send({
          from: `${link.from_name} via Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>`,
          to: link.storyteller_email,
          subject: message.subject,
          html: message.html,
          headers: storytellerUnsubscribeHeaders(link),
        })
        await supabaseAdmin.from('storyteller_links').update({ last_prompted_at: new Date().toISOString() }).eq('id', link.id)
        sent++
      } catch (emailErr) {
        console.error('Storyteller prompt error:', link.storyteller_email, emailErr.message)
      }
    }

    res.json({ sent, checked: (links || []).length, dryRun, ...(dryRun ? { wouldSend: report } : {}) })
    if (!dryRun && !onlyLink) recordCronRun(supabaseAdmin, 'storyteller-prompts', true)
  } catch (err) {
    console.error('Storyteller cron error:', err.message)
    res.status(500).json({ error: err.message })
    if (!dryRun && !onlyLink) recordCronRun(supabaseAdmin, 'storyteller-prompts', false, err.message)
  }
})

// ─── Transcribe ───────────────────────────────────────────────────────────────
/** Sends an uploaded recording to Groq Whisper and answers with the text. */
async function transcribeUpload(req, res) {
  try {
    if (!req.file) return res.status(400).json({ error: 'No audio file provided' })
    if (!process.env.GROQ_API_KEY) return res.status(500).json({ error: 'Transcription not configured' })

    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })
    const ext  = req.file.mimetype.includes('webm') ? 'webm'
      : req.file.mimetype.includes('ogg')  ? 'ogg'
      : req.file.mimetype.includes('mp4')  ? 'mp4' : 'webm'

    const file = new File([req.file.buffer], `recording.${ext}`, { type: req.file.mimetype })
    const transcription = await groq.audio.transcriptions.create({
      file, model: 'whisper-large-v3-turbo', language: 'en', response_format: 'json',
    })

    res.json({ transcript: transcription.text || '' })
  } catch (err) {
    console.error('Transcribe error:', err.message)
    res.status(500).json({ error: 'Transcription failed' })
  }
}

// Signed-in users (the editor and onboarding). Sign-in is checked before the
// upload is read, so an anonymous caller can't even send the file.
app.post('/transcribe', async (req, res, next) => {
  const user = await security.requireSignedIn(supabaseAdmin, req, res)
  if (!user) return
  if (security.rateLimited(res, 'transcribe', user.id)) return
  next()
}, upload.single('audio'), transcribeUpload)

// The storyteller page has no account: a valid storyteller link is the key.
app.post('/storyteller/:token/transcribe', async (req, res, next) => {
  const link = await getStorytellerLink(req.params.token)
  if (!link) return res.status(404).json({ error: 'Link not found' })
  if (security.rateLimited(res, 'storyteller-transcribe', link.id)) return
  next()
}, upload.single('audio'), transcribeUpload)

// ─── Writing assist ───────────────────────────────────────────────────────────
const WRITING_ASSIST_SORRY = "We couldn't come up with suggestions just now. Please try again in a moment."

app.post('/writing-assist', async (req, res) => {
  try {
    const user = await security.requireSignedIn(supabaseAdmin, req, res)
    if (!user) return
    if (security.rateLimited(res, 'writing-assist', user.id)) return

    const { question, answer, mode } = req.body

    if (!question) return res.status(400).json({ error: 'Question is required' })
    if (mode !== 'start' && (!answer || answer.trim().length < 5)) {
      return res.status(400).json({ error: 'Answer is required for expand mode' })
    }
    if (!process.env.GROQ_API_KEY) return res.status(500).json({ error: 'Writing assist not configured' })

    const prompt = mode === 'start'
      ? `You are a gentle, warm writing coach helping someone write their life story.
They are answering this question in their keepsake book: "${question}"
They haven't written anything yet. Give them 3 short, specific prompts to help them get started — but NOT to write it for them.
Rules: Each prompt is a gentle question or memory jogger, 1 sentence max. Keep the tone warm and personal. Do NOT write their answer for them. Return ONLY a JSON array of 3 strings, no other text.`
      : `You are a gentle, warm writing coach helping someone write their life story.
The person is answering this question: "${question}"
Their answer so far: "${answer}"
Give them 3 short, specific prompts to help them add more in their own words. Reference something specific from their answer. Do NOT rewrite it for them.
Rules: Each prompt is a gentle question or suggestion, 1 sentence max. Warm and personal tone. Return ONLY a JSON array of 3 strings, no other text.`

    // Retries once if the reply is cut off or unreadable (server/writingAssist.js).
    const result = await writingAssist.getSuggestions({ prompt, apiKey: process.env.GROQ_API_KEY })
    if (result.suggestions) return res.json({ suggestions: result.suggestions })
    res.status(503).json({ error: WRITING_ASSIST_SORRY })
  } catch (err) {
    console.error('Writing assist error:', err.message)
    res.status(500).json({ error: WRITING_ASSIST_SORRY })
  }
})

// ─── Turnstile ────────────────────────────────────────────────────────────────
app.post('/verify-turnstile', async (req, res) => {
  try {
    const { token } = req.body
    if (!token) return res.status(400).json({ success: false, error: 'Missing token' })

    const result = await verifyTurnstileToken(token, req.ip)
    if (!result.success) {
      return res.status(400).json({ success: false, error: 'Turnstile verification failed', details: result['error-codes'] || [] })
    }
    res.json({ success: true })
  } catch (error) {
    console.error('Turnstile error:', error)
    res.status(500).json({ success: false, error: 'Verification failed' })
  }
})

// ─── Site-wide sale (Black Friday) ────────────────────────────────────────────
// One switch for a sale across every checkout: plans, the £79 Keepsake, printed
// books, tribute videos and gifts. The discount is applied HERE, by Stripe
// coupon or server-side price, never by the browser. Change the dates or set
// percent to 0 to turn it off. Dates are UK (GMT in November).
const SITE_SALE = {
  label:    'Black Friday',
  percent:  20,
  start:    '2026-11-25T00:00:00Z',
  end:      '2026-11-30T23:59:59Z',   // Cyber Monday, end of day
  couponId: 'BLACKFRIDAY2026',
}

function siteSalePercent() {
  if (!SITE_SALE.percent) return 0
  const now = new Date()
  return now >= new Date(SITE_SALE.start) && now <= new Date(SITE_SALE.end) ? SITE_SALE.percent : 0
}

// The banner asks this; it can't set anything.
app.get('/site-sale', (req, res) => {
  const percent = siteSalePercent()
  res.json(percent ? { percent, label: SITE_SALE.label, endsAt: SITE_SALE.end } : { percent: 0 })
})

// Creates the Stripe coupon the first time it's needed, then reuses it.
let saleCouponReady = null
function ensureSaleCoupon() {
  if (!saleCouponReady) {
    saleCouponReady = stripe.coupons.retrieve(SITE_SALE.couponId).catch(() =>
      stripe.coupons.create({
        id:          SITE_SALE.couponId,
        percent_off: SITE_SALE.percent,
        duration:    'once',
        name:        `${SITE_SALE.label} ${SITE_SALE.percent}% off`,
      })
    ).catch((err) => { saleCouponReady = null; throw err })
  }
  return saleCouponReady
}

// Stripe won't take a fixed discount and a promo-code box on the same checkout,
// so during the sale the coupon goes on automatically and the box is hidden.
// If the coupon can't be made, checkout still works at full price with the box.
async function checkoutDiscountFields() {
  if (!siteSalePercent()) return { allow_promotion_codes: true }
  try {
    await ensureSaleCoupon()
    return { discounts: [{ coupon: SITE_SALE.couponId }] }
  } catch (err) {
    console.error('Sale coupon unavailable, charging full price:', err.message)
    return { allow_promotion_codes: true }
  }
}

// ─── Checkout sessions ────────────────────────────────────────────────────────
// What each Stripe price unlocks. The webhook grants access from this, so the
// browser can't pay for the £3.99 plan and claim the £17.99 one.
// Keep in sync with src/composables/useStoryCheckout.ts.
const PRICE_PURCHASE_TYPES = {
  'price_1TJvcYR13CJL70CCXAigFPLP': 'single_text',
  'price_1TJvd3R13CJL70CCmOGoDDVT': 'single_images',
  'price_1TJvdJR13CJL70CCrdpt1bg0': 'all_text',
  'price_1TJvdiR13CJL70CCqAqRBjZq': 'all_images',
  'price_1UUCwsR13CJL70CCsfJvdFlr': 'bundle_hardback',
}

// The Keepsake (£79) includes a printed hardback, and print orders only go to
// UK addresses. Shown on Stripe's page above the Pay button, for the £79 plan
// and the Keepsake gift only. Same wording as PRINT_DELIVERY_NOTE in
// src/lib/printPricing.ts; the refund promise is in the pricing FAQ.
const KEEPSAKE_CHECKOUT_TEXT = {
  custom_text: { submit: { message: 'Printed books are delivered to UK addresses only.' } },
}

app.post('/create-checkout-session', async (req, res) => {
  try {
    const { priceId, userId, storyType, projectId } = req.body
    if (!priceId || !userId || !projectId) return res.status(400).json({ error: 'Missing required checkout data' })

    const purchaseType = PRICE_PURCHASE_TYPES[priceId]
    if (!purchaseType) return res.status(400).json({ error: 'Unknown plan' })

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      ...(await checkoutDiscountFields()),
      line_items: [{ price: priceId, quantity: 1 }],
      ...(purchaseType === 'bundle_hardback' ? KEEPSAKE_CHECKOUT_TEXT : {}),
      // plan=keepsake lets the editor say the hardback is included, rather
      // than only that image export is unlocked.
      success_url: `${FRONTEND_URL}/story/${projectId}?payment=success${purchaseType === 'bundle_hardback' ? '&plan=keepsake' : ''}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${FRONTEND_URL}/story/${projectId}?payment=cancelled`,
      metadata: { userId, storyType: storyType || '', projectId: projectId || '', purchaseType: purchaseType || '' },
    })

    res.json({ url: session.url })
  } catch (error) {
    console.error('Checkout session error:', error)
    res.status(500).json({ error: 'Failed to create checkout session' })
  }
})

// Printed book prices (pence, UK delivery included), by page count.
// Keep in sync with BINDING_CONFIGS in src/lib/printPricing.ts. Only books
// listed here can be ordered — the browser can no longer set its own price.
//
// December 2026: softcover moved to 80# coated paper (less show-through) and
// hardcover to a matte finish. Same prices. Orders started before the change
// keep the package ID in their own metadata, so they print as they were sold.
const PRINT_PRODUCTS = {
  '0600X0900.FC.STD.PB.080CW444.MXX': {
    label: 'Softcover',
    includesPhotoBook: false,
    brackets: [
      { maxPages: 80,  amount: 2199 },
      { maxPages: 180, amount: 3499 },
      { maxPages: 280, amount: 4399 },
    ],
  },
  '0600X0900.FC.PRE.CW.080CW444.MXX': {
    label: 'Hardcover',
    includesPhotoBook: false,
    // Keep in sync with BINDING_CONFIGS in src/lib/printPricing.ts.
    brackets: [
      { maxPages: 80,  amount: 2999 },
      { maxPages: 180, amount: 4299 },
      { maxPages: 280, amount: 5299 },
    ],
  },
  // Dust jacket (…PRE.LW…) and the photo-book bundle stay out until a cover
  // for them has been checked against Lulu — see printPricing.ts.
}
const PHOTO_BOOK_POD_ID = '0600X0900.FC.PRE.PB.080CW444.MXX'

/**
 * What the customer chose for the book's text in the print modal, carried in
 * the order's metadata so the files built after payment match what they saw:
 * the cover/title-page subtitle (or none) and whether to include quote pages.
 * Stripe drops empty metadata values, so "no subtitle" is its own flag.
 */
function printBookChoices(body) {
  const choices = { quotePages: body?.quotePages === true ? 'true' : 'false' }
  if (body?.noSubtitle === true) {
    choices.coverNoSubtitle = 'true'
  } else if (typeof body?.coverSubtitle === 'string') {
    const subtitle = body.coverSubtitle.replace(/\s+/g, ' ').trim().slice(0, 120)
    if (subtitle) choices.coverSubtitle = subtitle
  }
  return choices
}

/**
 * The cover design sent with a print job, if it's a small plain object
 * (src/lib/coverDesign.ts defines its shape). Anything else is dropped.
 */
function coverDesignSnapshot(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  try {
    const json = JSON.stringify(value)
    return json.length <= 8000 ? JSON.parse(json) : null
  } catch {
    return null
  }
}

app.post('/create-print-checkout', async (req, res) => {
  try {
    const { userId, storyId, storyTitle, podId, pageCount } = req.body
    if (!userId || !storyId) return res.status(400).json({ error: 'Missing required fields' })

    const product = PRINT_PRODUCTS[podId]
    if (!product) return res.status(400).json({ error: 'That book format is not available' })

    const pages = parseInt(pageCount, 10)
    const bracket = product.brackets.find((b) => pages > 0 && pages <= b.maxPages)
    if (!bracket) {
      return res.status(400).json({ error: 'This book is longer than we can print online — please get in touch and we will sort it out.' })
    }

    const quantity        = Math.min(Math.max(parseInt(req.body.quantity, 10) || 1, 1), 10)
    const bookAmount      = bracket.amount
    const selectedPodId   = podId
    const selectedBinding = product.label
    const includesPhotoBook = product.includesPhotoBook
    console.log('Print checkout:', { podId, pages, bookAmount, quantity })

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      ...(await checkoutDiscountFields()),
      line_items: [
        {
          price_data: {
            currency: 'gbp',
            unit_amount: bookAmount,
            product_data: {
              name: `${storyTitle || 'Keepsake Book'} — ${selectedBinding}`,
              description: 'Professionally printed and bound · UK shipping included',
            },
          },
          quantity,
        },
      ],
      success_url: `${FRONTEND_URL}/dashboard?print=success&story=${storyId}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${FRONTEND_URL}/dashboard?print=cancelled`,
      metadata: {
        userId,
        storyId,
        purchaseType: 'printed_book',
        quantity:     String(quantity),
        podId:        selectedPodId,
        binding:      selectedBinding,
        amount:       String(bookAmount),
        pageCount:    String(pages),
        maxPages:     String(bracket.maxPages),
        includesPhotoBook: String(includesPhotoBook),
        ...printBookChoices(req.body),
      },
    })

    res.json({ url: session.url })
  } catch (err) {
    console.error('Print checkout error:', err)
    res.status(500).json({ error: 'Failed to create checkout' })
  }
})

// ─── Redeem a print credit ────────────────────────────────────────────────────
//
// The Keepsake (£79) includes one printed hardback. This is how it gets ordered
// without a second payment. It deliberately mirrors /create-print-checkout —
// same page-count validation, same bracket lookup, same metadata shape — so the
// dashboard's existing post-payment flow works unchanged.
//
// The credit is NOT marked used here. That happens in /lulu-print-job, only
// once Lulu has accepted the order, so a failed print never costs them their
// book. Two tabs or a double click still can't print twice: /lulu-print-job
// claims the print_orders row before it calls Lulu.
app.post('/redeem-print-credit', async (req, res) => {
  try {
    const auth = req.headers.authorization || ''
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null
    if (!token) return res.status(401).json({ error: 'Not signed in' })

    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
    if (authError || !user) return res.status(401).json({ error: 'Not signed in' })

    const { storyId, podId, pageCount } = req.body
    if (!storyId) return res.status(400).json({ error: 'Missing story' })

    // The story must belong to them.
    const { data: story } = await supabaseAdmin
      .from('story_projects')
      .select('id, title')
      .eq('id', storyId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!story) return res.status(403).json({ error: 'Not your story' })

    const product = PRINT_PRODUCTS[podId]
    if (!product) return res.status(400).json({ error: 'That book format is not available' })

    const pages = parseInt(pageCount, 10)
    const bracket = product.brackets.find((b) => pages > 0 && pages <= b.maxPages)
    if (!bracket) {
      return res.status(400).json({
        error: 'This book is longer than we can print online — please get in touch and we will sort it out.',
      })
    }

    // An included book that hasn't been printed yet. Not marked used here.
    const { data: credit, error: creditError } = await supabaseAdmin
      .from('print_credits')
      .select('id, created_at')
      .eq('user_id', user.id)
      .is('used_at', null)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()

    if (creditError) {
      console.error('Credit lookup failed:', creditError.message)
      return res.status(500).json({ error: 'Could not start your print order' })
    }
    if (!credit) {
      return res.status(402).json({ error: 'No print credit available' })
    }

    const printSessionId = `credit_${credit.id}`

    // Already on its way to Lulu from another tab: don't start it again.
    const { data: existingOrder } = await supabaseAdmin
      .from('print_orders')
      .select('status')
      .eq('payment_ref', printSessionId)
      .maybeSingle()
    if (existingOrder && ![printOrders.STATUS.AWAITING_ADDRESS, printOrders.STATUS.FAILED].includes(existingOrder.status)) {
      return res.status(409).json({ error: 'Your included book is already being sent to print. Please wait a minute, then refresh the page.' })
    }

    const metadata = {
      userId:   user.id,
      storyId,
      purchaseType: 'printed_book_credit',
      quantity: '1',
      podId,
      binding:  product.label,
      amount:   String(bracket.amount),
      pageCount: String(pages),
      // maxPages is what /lulu-print-job checks the submitted book against, so
      // a credit cannot be used to print something longer than it covers.
      // Without it that check silently passes and the guard is weaker than the
      // paid path.
      maxPages: String(bracket.maxPages),
      includesPhotoBook: String(!!product.includesPhotoBook),
      creditId: credit.id,
      ...printBookChoices(req.body),
    }

    // One session per credit. Starting again (another story, another cover)
    // replaces the details of the order that hasn't been sent yet.
    const { error: sessionError } = await supabaseAdmin
      .from('print_sessions')
      .upsert({ id: printSessionId, user_id: user.id, story_id: storyId, metadata }, { onConflict: 'id' })

    if (sessionError) {
      console.error('Print session save failed:', sessionError.message)
      return res.status(500).json({ error: 'Could not start your print order' })
    }

    // Written down now, so it shows in admin and gets an address reminder if
    // they leave before giving one. created_at (kept on later upserts) starts
    // the reminder clock; paid_at is when they bought the Keepsake.
    const { error: orderError } = await supabaseAdmin
      .from('print_orders')
      .upsert({
        payment_ref:    printSessionId,
        user_id:        user.id,
        story_id:       storyId,
        story_title:    story.title || null,
        pod_id:         podId,
        binding:        product.label,
        page_count:     pages,
        quantity:       1,
        amount_charged: 0,
        paid_at:        credit.created_at,
        credit_id:      credit.id,
        status:         printOrders.STATUS.AWAITING_ADDRESS,
        lulu_error:     null,
        updated_at:     new Date().toISOString(),
      }, { onConflict: 'payment_ref' })
    if (orderError) console.error('Print order record failed:', orderError.message, printSessionId)

    console.log('Print credit order started:', credit.id, 'for story', storyId)

    res.json({
      url: `${FRONTEND_URL}/dashboard?print=success&story=${storyId}&session_id=${printSessionId}`,
    })
  } catch (err) {
    console.error('Print credit redemption error:', err)
    res.status(500).json({ error: 'Could not start your print order' })
  }
})

app.get('/stripe-session/:sessionId', async (req, res) => {
  try {
    // Credit redemptions are not Stripe sessions — same metadata shape, our
    // own table. Checked first so the dashboard's success flow is unchanged.
    if (req.params.sessionId.startsWith('credit_')) {
      const { data, error } = await supabaseAdmin
        .from('print_sessions')
        .select('metadata')
        .eq('id', req.params.sessionId)
        .maybeSingle()
      if (error || !data) return res.status(404).json({ error: 'Session not found' })
      return res.json({ metadata: data.metadata })
    }

    const session = await stripe.checkout.sessions.retrieve(req.params.sessionId)
    res.json({ metadata: session.metadata })
  } catch (err) {
    console.error('Session fetch error:', err)
    res.status(500).json({ error: 'Failed to fetch session' })
  }
})

// ─── Tribute video checkout ───────────────────────────────────────────────────
// TributePaymentModal.vue has always POSTed here, but the route was never
// implemented — so every attempt to buy a tribute video 404'd and the modal
// showed "Failed to create checkout session". Nobody has ever been able to pay
// for one.
//
// Returned URLs are built here from FRONTEND_URL rather than taken from the
// request body. The modal sends successUrl/cancelUrl, but trusting a
// client-supplied redirect target is an open-redirect waiting to happen, and
// every other checkout in this file builds its own.
//
// session_id is appended because /tribute reads it on return and passes it to
// /verify-tribute-payment before it will generate the video.

const TRIBUTE_PRICE = 1999 // £19.99 — keep in sync with TributePaymentModal.vue

app.post('/create-tribute-checkout', async (req, res) => {
  try {
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : ''
    const subjectName = rawName || 'your tribute'

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      ...(await checkoutDiscountFields()),
      line_items: [
        {
          price_data: {
            currency: 'gbp',
            unit_amount: TRIBUTE_PRICE,
            product_data: {
              name: `Tribute video — ${subjectName}`,
              description: 'Full HD 1920×1080 MP4 · no watermark · yours to keep',
            },
          },
          quantity: 1,
        },
      ],
      success_url: `${FRONTEND_URL}/tribute?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${FRONTEND_URL}/tribute?payment=cancelled`,
      metadata: {
        product:      'tribute-video',   // /verify-tribute-payment checks this exact value
        subject_name: subjectName,
        purchaseType: 'tribute_video',
        amount:       String(TRIBUTE_PRICE),
      },
    })

    res.json({ url: session.url })
  } catch (error) {
    console.error('Tribute checkout error:', error.message)
    res.status(500).json({ error: 'Failed to create checkout session' })
  }
})



app.post('/verify-tribute-payment', async (req, res) => {
  try {
    const { sessionId } = req.body
    if (!sessionId) return res.status(400).json({ verified: false, error: 'Missing session ID' })

    const session = await stripe.checkout.sessions.retrieve(sessionId)
    if (session.payment_status === 'paid' && session.metadata?.product === 'tribute-video') {
      return res.json({ verified: true })
    }
    res.json({ verified: false })
  } catch (error) {
    console.error('Payment verification error:', error)
    res.status(500).json({ verified: false, error: 'Verification failed' })
  }
})



// ─── Gift endpoints ───────────────────────────────────────────────────────────
// ─── Gift campaign discounts ──────────────────────────────────────────────────
// Discounts are decided HERE, never by the browser. (Previously the page sent a
// discount percentage and the server trusted it, so anyone could edit the
// request and buy a gift for a few pence.)
// A campaign only applies between its start and end dates — update each year.
// publicFrom: from this date the campaign applies to EVERY gift checkout, with
// or without the ?campaign= link, because the site banner advertises it to
// everyone from then (DISCOUNT_START in src/lib/christmas.ts). Before it, the
// discount is only for people who arrive on the campaign link.
const GIFT_CAMPAIGNS = {
  'christmas':   { percent: 20, start: '2026-09-01', end: '2026-12-31', publicFrom: '2026-11-25' },
  'mothers-day': { percent: 25, start: '2027-02-01', end: '2027-03-31' },
  'fathers-day': { percent: 25, start: '2027-05-15', end: '2027-06-30' },
}

function activeCampaignPercent(key) {
  const c = key && GIFT_CAMPAIGNS[String(key)]
  if (!c) return 0
  const now = new Date()
  const start = new Date(`${c.start}T00:00:00Z`)
  const end = new Date(`${c.end}T23:59:59Z`)
  return now >= start && now <= end ? c.percent : 0
}

/**
 * The gift discount checkout charges, and the campaign it's recorded under:
 * the link's campaign, any campaign that is currently public, or the site
 * sale, whichever is biggest. They never stack.
 */
function giftDiscount(key) {
  let best = { percent: siteSalePercent(), campaign: 'site-sale' }
  const isPublic = (k) => GIFT_CAMPAIGNS[k].publicFrom && new Date() >= new Date(`${GIFT_CAMPAIGNS[k].publicFrom}T00:00:00Z`)
  for (const k of [key, ...Object.keys(GIFT_CAMPAIGNS).filter(isPublic)]) {
    const percent = activeCampaignPercent(k)
    if (percent > best.percent) best = { percent, campaign: String(k) }
  }
  return best
}

// The gift page asks this to display the discount; it can't set it.
app.get('/gift-campaign/:key', (req, res) => {
  res.json({ percent: giftDiscount(req.params.key).percent })
})

app.post('/create-gift-checkout', async (req, res) => {
  try {
    const { productKey, buyerEmail, recipientName, giftMessage, campaign } = req.body

    if (!productKey || !GIFT_PRODUCTS[productKey]) return res.status(400).json({ error: 'Invalid product' })

    // "Send the link to me" (default, as before) or "email it to them on a
    // date I choose". Validated here in UK time; the browser's check is only
    // for convenience. A request without deliveryMode behaves exactly as before.
    const delivery = parseGiftDelivery(req.body)
    if (!delivery.ok) return res.status(400).json({ error: delivery.error })
    const recipientEmail = delivery.scheduled ? delivery.recipientEmail : (req.body.recipientEmail || '')

    const product         = GIFT_PRODUCTS[productKey]
    // Gift campaign, public campaign or site sale, whichever is bigger. They never stack.
    const { percent: discountPercent, campaign: discountCampaign } = giftDiscount(campaign)
    const unitAmount      = discountPercent
      ? Math.round(product.amount * (1 - discountPercent / 100))
      : product.amount

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      allow_promotion_codes: true,
      customer_email: buyerEmail || undefined,
      line_items: [{
        price_data: {
          currency: 'gbp',
          product_data: {
            name:        `🎁 Gift: ${product.label}`,
            description: `A gift for ${recipientName || 'your loved one'} — ${product.description}`,
          },
          unit_amount: unitAmount,
        },
        quantity: 1,
      }],
      ...(productKey === 'keepsake' ? KEEPSAKE_CHECKOUT_TEXT : {}),
      success_url: `${FRONTEND_URL}/gift?success=true${delivery.scheduled ? '&scheduled=1' : ''}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${FRONTEND_URL}/gift?cancelled=true`,
      metadata: {
        purchaseType:    'gift',
        productKey,
        buyerEmail:      buyerEmail || '',
        recipientEmail:  recipientEmail || '',
        recipientName:   recipientName || '',
        giftMessage:     giftMessage || '',
        accessType:      product.accessType,
        variant:         product.variant,
        storyType:       product.storyType,
        discountPercent: String(discountPercent),
        campaign:        discountPercent ? discountCampaign : '',
        // Each value is well under Stripe's 500-character limit (the message
        // is capped at 500 by parseGiftDelivery).
        deliveryMode:     delivery.scheduled ? 'scheduled' : 'buyer',
        deliverAt:        delivery.scheduled ? delivery.deliverAt.toISOString() : '',
        buyerDisplayName: delivery.scheduled ? delivery.buyerDisplayName : '',
      },
    })

        // After gift record is created
await addToResendContacts(buyerEmail)
    res.json({ url: session.url })

  } catch (err) {
    console.error('Gift checkout error:', err)
    res.status(500).json({ error: 'Failed to create gift checkout' })
  }
})

// ─── Payment status (success pages) ──────────────────────────────────────────
// The editor and gift success pages ask this every couple of seconds after
// Stripe sends the customer back, and only say "Payment successful" once
// what they bought has actually been saved by the webhook.
// Answers { ready: true | false } and nothing else. A session that doesn't
// exist is just "not yet", so the answer can't be used to probe Stripe.
// Story purchases need the buyer's login; gift buyers are often signed out,
// so a gift session id (unguessable, only in their own success URL) is enough.
const CHECKOUT_SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{10,200}$/

app.get('/payment-status', async (req, res) => {
  const sessionId = String(req.query.session_id || '')
  if (!CHECKOUT_SESSION_ID.test(sessionId)) return res.status(400).json({ error: 'Missing or invalid session id' })
  if (security.rateLimited(res, 'payment-status', req.ip || 'unknown')) return

  let session
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId)
  } catch (err) {
    if (err?.code === 'resource_missing') return res.json({ ready: false })
    console.error('Payment status: Stripe lookup failed:', err.message)
    return res.status(502).json({ error: 'Could not check the payment just now' })
  }

  const kind = payments.sessionKind(session)
  if (kind === 'story' || kind === 'printed_book') {
    const user = await security.requireSignedIn(supabaseAdmin, req, res)
    if (!user) return
    if (session.metadata?.userId !== user.id) return res.json({ ready: false })
  } else if (kind !== 'gift') {
    return res.json({ ready: false })
  }

  if (!payments.isSettled(session)) return res.json({ ready: false })
  try {
    const missing = await payments.missingForSession(supabaseAdmin, session)
    res.json({ ready: missing.length === 0 })
  } catch (err) {
    console.error('Payment status check failed:', err.message, sessionId)
    res.status(500).json({ error: 'Could not check the payment just now' })
  }
})

// ─── Daily payment check (cron) ──────────────────────────────────────────────
// Call daily: GET /cron/payment-reconcile?key=CRON_SECRET   (add &dry=1 to
// see the result without emailing). Reads only. Compares Stripe's paid
// sessions from the last 48 hours with what the database granted, and emails
// Mark only when something is missing. Skips fully refunded sessions, tribute
// videos (nothing is saved for them), the last 30 minutes (webhook may still
// be on its way) and anything paid before payments.RECONCILE_FROM.
const RECONCILE_ALERT_TO = process.env.RECONCILE_ALERT_TO || 'mark-griffiths@tellmeyourstory.uk'

app.get('/cron/payment-reconcile', async (req, res) => {
  if (!security.cronKeyOk(req, res)) return
  const dryRun = req.query.dry === '1'
  try {
    const result = await payments.reconcilePayments({ stripe, supabaseAdmin })
    let emailed = false
    if (result.problems.length && !dryRun) {
      const { error } = await resend.emails.send({
        from: 'Tell Me Your Story <hello@tellmeyourstory.uk>',
        to: RECONCILE_ALERT_TO,
        subject: `Payment check: ${result.problems.length} paid order${result.problems.length === 1 ? '' : 's'} missing access`,
        text: payments.reconcileEmailText(result),
      })
      if (error) throw new Error(`alert email failed: ${error.message}`)
      emailed = true
    }
    console.log('Payment reconcile:', JSON.stringify({ checked: result.checked, problems: result.problems.length, emailed }))
    res.json({ ...result, emailed, dryRun })
    if (!dryRun) recordCronRun(supabaseAdmin, 'payment-reconcile', true)
  } catch (err) {
    console.error('Payment reconcile error:', err.message)
    res.status(500).json({ error: err.message })
    if (!dryRun) recordCronRun(supabaseAdmin, 'payment-reconcile', false, err.message)
  }
})

/**
 * Where to send someone reopening a gift they redeemed themselves: their
 * story of the type the gift unlocked, else the dashboard to start one.
 */
async function giftRevisitPath(gift, userId) {
  let type = gift.story_type === 'all' ? null : gift.story_type
  if (type) {
    // The recipient chose whose story when redeeming; that choice is the
    // story access row written at the time.
    const { data: rows } = await supabaseAdmin
      .from('user_access').select('story_type, created_at')
      .eq('user_id', userId).eq('access_type', 'story').neq('story_type', 'all')
    const at = new Date(gift.redeemed_at).getTime()
    const nearest = (rows || [])
      .filter((r) => r.story_type)
      .sort((a, b) => Math.abs(new Date(a.created_at) - at) - Math.abs(new Date(b.created_at) - at))[0]
    if (nearest) type = nearest.story_type
  }
  let query = supabaseAdmin.from('story_projects').select('id').eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(1)
  if (type) query = query.eq('story_type', type)
  const { data: stories } = await query
  if (stories?.[0]) return `/story/${stories[0].id}`
  return type ? `/dashboard?type=${encodeURIComponent(type)}` : '/dashboard'
}

app.get('/gift/:token', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('gift_purchases')
      .select('*')
      .eq('token', req.params.token)
      .maybeSingle()

    if (error || !data) return res.status(404).json({ error: 'Gift not found' })
    if (data.redeemed_at) {
      // The person who redeemed it (tapping the gift email again, say) goes
      // to their story. Anyone else gets the "already redeemed" message.
      const user = data.redeemed_by ? await security.signedInUser(supabaseAdmin, req) : null
      if (user && user.id === data.redeemed_by) {
        return res.json({ valid: false, redeemedByYou: true, next: await giftRevisitPath(data, user.id) })
      }
      return res.status(400).json({ error: 'Gift already redeemed' })
    }

    res.json({ valid: true, productKey: data.product_key, recipientName: data.recipient_name, giftMessage: data.gift_message, buyerEmail: data.buyer_email })
  } catch (err) {
    console.error('Gift validation error:', err)
    res.status(500).json({ error: 'Validation failed' })
  }
})

app.post('/redeem-gift', async (req, res) => {
  try {
    const { token, storyType: chosenType } = req.body
    if (chosenType !== undefined && !GIFT_STORY_TYPES.includes(chosenType)) {
      return res.status(400).json({ error: 'Please choose whose story it is' })
    }

    // Who is redeeming comes from their login token, not from the request body
    // (previously any userId could be sent, and access granted to that account).
    const authHeader = req.headers.authorization || ''
    const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
    if (!token || !accessToken) return res.status(400).json({ error: 'Please sign in to redeem your gift' })

    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(accessToken)
    if (authError || !authData?.user) return res.status(401).json({ error: 'Please sign in to redeem your gift' })
    const userId = authData.user.id

    // Claim the gift in one step, so two clicks can't redeem it twice
    const { data: gift, error: giftError } = await supabaseAdmin
      .from('gift_purchases')
      .update({ redeemed_by: userId, redeemed_at: new Date().toISOString() })
      .eq('token', token)
      .is('redeemed_at', null)
      .select('*')
      .maybeSingle()

    if (giftError) return res.status(500).json({ error: 'Redemption failed' })
    if (!gift) {
      const { data: existing } = await supabaseAdmin.from('gift_purchases').select('id').eq('token', token).maybeSingle()
      return existing
        ? res.status(400).json({ error: 'Gift already redeemed' })
        : res.status(404).json({ error: 'Gift not found' })
    }

    // A gift grants the same access the buyer paid for. The print row was
    // missing entirely until October 2026, so no gift recipient could order a
    // printed book however much the giver spent. `variant` also had
    // gift.story_type copied into it, which is what created the story/dad/dad
    // row in user_access.
    //
    // December 2026: a single-story gift unlocks the story the recipient
    // chose, not the 'dad' stored on the gift (that is kept only as the
    // fallback for a page that loaded before this change). 'all' and
    // 'premium' are saved as the paid variants the editor recognises.
    const storyType = gift.story_type === 'all' ? 'all' : (chosenType || gift.story_type)
    const exportVariant = GIFT_EXPORT_VARIANT[gift.variant] || gift.variant
    const accessRows = [
      { user_id: userId, access_type: 'story',  story_type: storyType },
      { user_id: userId, access_type: 'export', story_type: storyType, variant: exportVariant },
      { user_id: userId, access_type: 'print',  variant: exportVariant === 'with_images' ? 'premium' : 'standard' },
    ]

    const { error: accessError } = await supabaseAdmin
      .from('user_access')
      .upsert(accessRows, { onConflict: 'user_id,access_type,story_type,variant' })

    if (accessError) {
      console.error('Access grant error:', accessError)
      // Release the claim so they can try again
      await supabaseAdmin
        .from('gift_purchases')
        .update({ redeemed_by: null, redeemed_at: null })
        .eq('token', token)
      return res.status(500).json({ error: 'Failed to grant access' })
    }

    // The Keepsake gift includes the printed hardback. The credit is what lets
    // the recipient order it without ever being shown a price — which is the
    // whole point of giving it.
    //
    // The gift was claimed atomically above, so this runs at most once per
    // gift. The token is used as the idempotency key rather than the buyer's
    // Stripe session, so a buyer who buys one bundle and gifts another gets
    // two distinct credits.
    if (gift.product_key === 'keepsake') {
      const { error: creditError } = await supabaseAdmin
        .from('print_credits')
        .upsert(
          { user_id: userId, source: 'gift', stripe_session_id: `gift_${token}` },
          { onConflict: 'stripe_session_id' },
        )
      if (creditError) console.error('Gift print credit grant failed:', creditError.message, token)
      else console.log('Gift print credit granted to', userId)
    }

      // After successful redemption
await addToResendContacts(gift.recipient_email, gift.recipient_name)

    res.json({ success: true, storyType, productKey: gift.product_key })
  } catch (err) {
    console.error('Gift redemption error:', err)
    res.status(500).json({ error: 'Redemption failed' })
  }
})

// ─── Lulu endpoints ───────────────────────────────────────────────────────────
// Every Lulu call needs a signed-in user and counts towards their hourly limit.
// (The unused shipping-cost, shipping-options, validate-interior and
// validate-cover proxies were removed in December 2026.)
app.post('/lulu-print-job', async (req, res) => {
  try {
    const user = await security.requireSignedIn(supabaseAdmin, req, res)
    if (!user) return
    if (security.rateLimited(res, 'lulu', user.id)) return

    const body  = req.body || {}

    // Every print job must be backed by a paid print checkout that hasn't been
    // used yet. (Previously anyone could call this and print at our expense.)
    //
    // Two kinds of payment qualify. A Stripe checkout, as before. Or a print
    // credit from The Keepsake (£79), which was paid for at the bundle's
    // checkout and redeemed at /redeem-print-credit — those carry an
    // external_id of credit_<uuid> and live in print_sessions, not Stripe.
    // Every check below is applied identically to both.
    const externalId = String(body.external_id || '')
    const isCredit = externalId.startsWith('credit_')

    let session = null
    let creditRow = null
    let meta

    if (isCredit) {
      const { data: row } = await supabaseAdmin
        .from('print_sessions')
        .select('id, metadata, lulu_job_id')
        .eq('id', externalId)
        .maybeSingle()
      if (!row) return res.status(402).json({ error: 'Payment not found' })

      creditRow = row
      meta = row.metadata || {}
      if (meta.purchaseType !== 'printed_book_credit') {
        return res.status(402).json({ error: 'Payment not found' })
      }
      if (row.lulu_job_id) {
        return res.status(409).json({ error: 'This order has already been sent to print', id: row.lulu_job_id })
      }
    } else {
      try {
        session = await stripe.checkout.sessions.retrieve(externalId)
      } catch {
        return res.status(402).json({ error: 'Payment not found' })
      }
      meta = session.metadata || {}
      // 'no_payment_required' = a 100% promo code (e.g. your own test orders)
      const settled = session.payment_status === 'paid' || session.payment_status === 'no_payment_required'
      if (session.status !== 'complete' || !settled || meta.purchaseType !== 'printed_book') {
        return res.status(402).json({ error: 'Payment not found' })
      }
      if (meta.luluJobId) {
        return res.status(409).json({ error: 'This order has already been sent to print', id: meta.luluJobId })
      }
    }

    // Only the person who paid can send their book to print.
    if (!meta.userId || meta.userId !== user.id) {
      return res.status(403).json({ error: 'This order belongs to a different account. Please sign in as the person who paid.' })
    }

    const items = Array.isArray(body.line_items) ? body.line_items : []
    const paidQty = parseInt(meta.quantity, 10) || 1
    const maxPages = parseInt(meta.maxPages, 10) || 0
    const itemsOk =
      items.length >= 1 &&
      items.length <= 2 &&
      items[0].pod_package_id === meta.podId &&
      (items.length === 1 || (meta.includesPhotoBook === 'true' && items[1].pod_package_id === PHOTO_BOOK_POD_ID)) &&
      items.every((it) => (parseInt(it.quantity, 10) || 1) <= paidQty) &&
      (!maxPages || !items[0].page_count || parseInt(items[0].page_count, 10) <= maxPages)
    if (!itemsOk) return res.status(400).json({ error: "The order doesn't match what was paid for" })

    // Claim the order before calling Lulu, so a double click or a second tab
    // can't print twice, and a failure stays visible in admin as FAILED.
    const claim = await printOrders.claimForSending({
      supabaseAdmin,
      paymentRef: externalId,
      base: {
        user_id:        meta.userId,
        story_id:       meta.storyId,
        pod_id:         meta.podId || null,
        binding:        meta.binding || null,
        page_count:     parseInt(meta.pageCount, 10) || null,
        quantity:       paidQty,
        amount_charged: isCredit ? 0 : (session.amount_total || 0) / 100,
        paid_at:        isCredit ? null : new Date((session.created || Date.now() / 1000) * 1000).toISOString(),
        credit_id:      isCredit ? meta.creditId || null : null,
      },
    })
    if (!claim.ok) return res.status(claim.status).json({ error: claim.error, ...(claim.id ? { id: claim.id } : {}) })

    const markFailed = async (reason) => {
      const { error: failError } = await supabaseAdmin
        .from('print_orders')
        .update({ status: printOrders.STATUS.FAILED, lulu_error: String(reason).slice(0, 500), updated_at: new Date().toISOString() })
        .eq('payment_ref', externalId)
      if (failError) console.error('Could not mark print order failed:', failError.message)
    }

    let response
    let data
    try {
      const token = await getLuluAccessToken()
      const transformedBody = {
        contact_email:    body.contact_email,
        external_id:      body.external_id,
        production_delay: body.production_delay || 120,
        shipping_address: body.shipping_address,
        shipping_level:   body.shipping_level,
        line_items: body.line_items.map((item) => ({
          title:    item.title,
          quantity: item.quantity,
          printable_normalization: {
            cover:    { source_url: item.cover.source_url },
            interior: { source_url: item.interior.source_url },
            pod_package_id: item.pod_package_id,
          },
        })),
      }

      response = await fetch(`${LULU_API_URL}/print-jobs/`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(transformedBody),
      })
      const text = await response.text()
      try { data = JSON.parse(text) } catch { data = { raw: text.slice(0, 300) } }
    } catch (err) {
      console.error('Lulu print job error:', err.message)
      await markFailed(err.message)
      return res.status(502).json({ error: printOrders.printFailedMessage(isCredit) })
    }

    if (!response.ok) {
      console.error('Lulu print job rejected:', JSON.stringify(data))
      await markFailed(`Lulu ${response.status}: ${JSON.stringify(data)}`)
      return res.status(502).json({ error: printOrders.printFailedMessage(isCredit) })
    }

    const jobId = String(data.id)
    const nowIso = new Date().toISOString()
    console.log('Lulu print job created:', jobId)

    const addr = body.shipping_address || {}
    const { error: orderError } = await supabaseAdmin
      .from('print_orders')
      .update({
        status:            printOrders.STATUS.CREATED,
        lulu_print_job_id: jobId,
        lulu_error:        null,
        shipping_name:     addr.name || null,
        shipping_street1:  addr.street1 || null,
        shipping_street2:  addr.street2 || null,
        shipping_city:     addr.city || null,
        shipping_postcode: addr.postcode || null,
        shipping_country:  addr.country_code || 'GB',
        contact_email:     body.contact_email || null,
        updated_at:        nowIso,
      })
      .eq('payment_ref', externalId)
    if (orderError) console.error('Could not record sent print order:', orderError.message, externalId)

    // A copy of the cover design the files were made from, so a reprint
    // matches. Written on its own: if the column isn't there yet (SQL not
    // run), the order still goes through.
    const coverDesign = coverDesignSnapshot(body.cover_design)
    if (coverDesign) {
      const { error: designError } = await supabaseAdmin
        .from('print_orders')
        .update({ cover_design: coverDesign })
        .eq('payment_ref', externalId)
      if (designError) console.error('Could not save the cover design snapshot:', designError.message, externalId)
    }

    // Mark the payment as used so it can't print a second book.
    if (isCredit) {
      // Only now, with the job accepted, is the included book used up.
      if (meta.creditId) {
        const { error: creditError } = await supabaseAdmin
          .from('print_credits')
          .update({ used_at: nowIso, used_for_story: meta.storyId || null, print_session_id: externalId })
          .eq('id', meta.creditId)
          .is('used_at', null)
        if (creditError) console.error('Could not mark print credit used:', creditError.message, meta.creditId)
      }
      const { error: markError } = await supabaseAdmin
        .from('print_sessions')
        .update({ lulu_job_id: jobId })
        .eq('id', creditRow.id)
      if (markError) console.error('Could not mark credit session as printed:', markError.message)
    } else {
      await stripe.checkout.sessions.update(session.id, { metadata: { ...meta, luluJobId: jobId } })
        .catch((e) => console.error('Could not mark session as printed:', e.message))
    }

    await printOrders.sendOrderConfirmation({ supabaseAdmin, resend, paymentRef: externalId })
    res.status(response.status).json(data)
  } catch (err) {
    console.error('Lulu print job error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

app.get('/lulu-print-job-status/:id', async (req, res) => {
  try {
    const user = await security.requireSignedIn(supabaseAdmin, req, res)
    if (!user) return
    if (security.rateLimited(res, 'lulu', user.id)) return

    // Only the person who ordered the book can ask about it.
    const { data: order } = await supabaseAdmin
      .from('print_orders')
      .select('id')
      .eq('lulu_print_job_id', String(req.params.id))
      .eq('user_id', user.id)
      .maybeSingle()
    if (!order) return res.status(404).json({ error: 'Order not found' })

    const token    = await getLuluAccessToken()
    const response = await fetch(`${LULU_API_URL}/print-jobs/${req.params.id}/`, {
      headers: { 'Authorization': `Bearer ${token}` },
    })
    const data = await response.json()
    res.status(response.status).json({
      status:                  data.status?.name || 'UNKNOWN',
      tracking_id:             data.tracking_id,
      tracking_url:            data.tracking_url,
      estimated_shipping_date: data.estimated_shipping_date,
    })
  } catch (err) {
    console.error('Lulu status error:', err.message)
    res.status(500).json({ error: 'Failed to get print job status' })
  }
})

app.post('/lulu-print-job-cancel/:id', async (req, res) => {
  try {
    const authHeader = req.headers.authorization || ''
    const accessToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
    const { data: authData } = accessToken ? await supabaseAdmin.auth.getUser(accessToken) : { data: null }
    const userId = authData?.user?.id
    if (!userId) return res.status(401).json({ error: 'Please sign in' })

    const { data: order } = await supabaseAdmin
      .from('print_orders')
      .select('id')
      .eq('lulu_print_job_id', req.params.id)
      .eq('user_id', userId)
      .maybeSingle()
    if (!order) return res.status(403).json({ error: 'Not your order' })

    const token    = await getLuluAccessToken()
    const response = await fetch(`${LULU_API_URL}/print-jobs/${req.params.id}/`, {
      method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` },
    })
    res.status(response.status).json({ cancelled: response.ok })
  } catch (err) {
    console.error('Lulu cancel error:', err.message)
    res.status(500).json({ error: 'Failed to cancel print job' })
  }
})

app.post('/lulu-cover-dimensions', async (req, res) => {
  try {
    const user = await security.requireSignedIn(supabaseAdmin, req, res)
    if (!user) return
    if (security.rateLimited(res, 'lulu', user.id)) return

    const token    = await getLuluAccessToken()
    const response = await fetch(`${LULU_API_URL}/cover-dimensions/`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pod_package_id:      req.body.pod_package_id || '0600X0900.FC.STD.PB.080CW444.MXX',
        interior_page_count: req.body.interior_page_count || 28,
        unit:                'mm',
      }),
    })
    const text = await response.text()
    res.status(response.status).send(text)
  } catch (err) {
    console.error('Cover dimensions error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// ─── Error handler ────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Express error:', err.message)
  res.status(500).json({ error: err.message })
})

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => console.log(`Server running on port ${PORT}`))

// ─── Helpers ──────────────────────────────────────────────────────────────────
async function verifyTurnstileToken(token, remoteIp) {
  const formData = new URLSearchParams()
  formData.append('secret', process.env.TURNSTILE_SECRET_KEY)
  formData.append('response', token)
  if (remoteIp) formData.append('remoteip', remoteIp)

  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: formData.toString(),
  })
  return response.json()
}

// ============================================================================
// ADD THIS to server.js
//
// Where: anywhere among the other public routes. Directly above
//        app.post('/voice/store', ...)  (currently line 1913) is a sensible home.
//
// Why: ListenView.vue currently reads voice_recordings, story_projects and
//      story_sections straight from Supabase with the anon key. That is only
//      possible because of the "Public can read voice recordings" policy with
//      USING true, which hands every recording and transcript in the database
//      to anyone who asks.
//
//      This route does the same reads with the service role, so the anon key
//      needs no access to those tables at all and the policy can be dropped.
// ============================================================================

// Public: everything the /listen QR page needs for one recording.
app.get('/listen/:id', async (req, res) => {
  try {
    const { id } = req.params

    // Cheap guard so a malformed QR scan never reaches the database.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return res.status(404).json({ error: 'Recording not found' })
    }

    const { data: rec } = await supabaseAdmin
      .from('voice_recordings')
      .select('id, project_id, section_id, audio_url, transcript, duration_seconds')
      .eq('id', id)
      .maybeSingle()

    if (!rec) return res.status(404).json({ error: 'Recording not found' })

    // The story's question list (hidden questions included: a QR code may
    // already be printed). Each question's wording is the one it was answered
    // under, so the page matches the printed book, not a later rewrite.
    const story = rec.project_id ? await loadQuestionList(supabaseAdmin, rec.project_id) : null
    const list = story?.list || []
    const position = new Map(list.map((q, i) => [q.id, i]))
    const item = rec.section_id ? list.find((q) => q.id === String(rec.section_id)) : null
    const question = item?.question || (await questionTextById(supabaseAdmin, rec.section_id))

    // The other recordings in this story that are set to show a QR code,
    // in the order their questions appear in the book.
    let playlist = []
    if (rec.project_id) {
      const { data: siblings } = await supabaseAdmin
        .from('voice_recordings')
        .select('id, section_id, show_qr')
        .eq('project_id', rec.project_id)

      const visible = (siblings || []).filter((r) => r.show_qr !== false)
      playlist = visible
        .map((r) => ({ id: r.id, order: position.get(String(r.section_id)) ?? Number.MAX_SAFE_INTEGER }))
        .sort((a, b) => a.order - b.order)
        .map((r) => r.id)
    }

    res.json({
      recording: {
        id: rec.id,
        audio_url: rec.audio_url,
        transcript: rec.transcript,
        duration_seconds: rec.duration_seconds,
      },
      storyTitle: story?.project?.title || '',
      question,
      playlist,
    })
  } catch (err) {
    console.error('Listen error:', err.message)
    res.status(500).json({ error: 'Could not load the recording' })
  }
})

// ----------------------------------------------------------------------------
// NOTE ON BEHAVIOUR
//
// This deliberately does NOT 404 a recording whose show_qr is false when it is
// fetched directly by id. Your current ListenView does not check that either,
// and a QR code may already be printed in somebody's book. show_qr is still
// honoured for the next/previous playlist, exactly as before.
//
// If you would rather a recording with show_qr = false stopped resolving,
// add this after the `if (!rec)` line — but only if you are confident no
// printed book contains such a code:
//
//   if (rec.show_qr === false) return res.status(404).json({ error: 'Recording not found' })
//
// (You would also need to add show_qr back to the select above.)
// ----------------------------------------------------------------------------

// ============================================================================
// ADD THIS to server.js — the share page, done server-side.
//
// Where: next to the /listen route.
//
// This replaces four anonymous client-side reads and one unvalidated write
// with two routes that check the token properly.
//
// It also fixes two bugs that are in the current page:
//
//   1. expires_at is never checked. An "expired" share link works forever.
//   2. Comments are inserted with a project_id supplied by the browser and a
//      token nothing validates — so anyone can post a comment onto any
//      project in your database by sending a request with its id.
// ============================================================================

// Public: a shared story, by its share token.
app.get('/share/:token', async (req, res) => {
  try {
    const token = req.params.token
    if (!token || token.length > 128) return res.status(404).json({ error: 'Story not found' })

    const { data: share } = await supabaseAdmin
      .from('story_shares')
      .select('id, project_id, expires_at')
      .eq('token', token)
      .maybeSingle()

    if (!share) return res.status(404).json({ error: 'Story not found' })

    // The current page ignores this entirely, so expired links still work.
    if (share.expires_at && new Date(share.expires_at) < new Date()) {
      return res.status(404).json({ error: 'This link has expired' })
    }

    // What the book contains: the story's answered questions, hidden ones
    // left out, its own questions included, each under the wording it was
    // answered with (shared/questionList.mjs).
    const story = await loadQuestionList(supabaseAdmin, share.project_id)
    if (!story) return res.status(404).json({ error: 'Story not found' })
    const project = story.project

    const sections = story.book.map((q) => ({
      id: q.id,
      chapter: q.chapter,
      question: q.question,
      answer: q.answer,
    }))

    const { data: commentRows } = await supabaseAdmin
      .from('story_comments')
      .select('id, section_id, author_name, comment, created_at')
      .eq('project_id', share.project_id)
      .order('created_at', { ascending: true })

    res.json({
      title: project.title || '',
      storyType: project.story_type || '',
      sections,
      comments: commentRows || [],
    })
  } catch (err) {
    console.error('Share load error:', err.message)
    res.status(500).json({ error: 'Could not load the story' })
  }
})

// Public: leave a comment on a shared story.
// project_id comes from the token, never from the browser.
app.post('/share/:token/comment', async (req, res) => {
  try {
    const token = req.params.token
    const { sectionId, authorName, comment } = req.body || {}

    if (!token || token.length > 128) return res.status(404).json({ error: 'Story not found' })
    if (!sectionId || !authorName || !comment) {
      return res.status(400).json({ error: 'Missing name or comment' })
    }

    const name = String(authorName).trim().slice(0, 80)
    const body = String(comment).trim().slice(0, 2000)
    if (!name || !body) return res.status(400).json({ error: 'Missing name or comment' })

    const { data: share } = await supabaseAdmin
      .from('story_shares')
      .select('project_id, expires_at')
      .eq('token', token)
      .maybeSingle()

    if (!share) return res.status(404).json({ error: 'Story not found' })
    if (share.expires_at && new Date(share.expires_at) < new Date()) {
      return res.status(404).json({ error: 'This link has expired' })
    }

    // The section must belong to a question that's actually in this story.
    const { data: answer } = await supabaseAdmin
      .from('story_answers')
      .select('section_id')
      .eq('project_id', share.project_id)
      .eq('section_id', String(sectionId))
      .maybeSingle()

    if (!answer) return res.status(400).json({ error: 'Unknown section' })

    const { data, error } = await supabaseAdmin
      .from('story_comments')
      .insert({
        project_id: share.project_id,
        section_id: sectionId,
        token,
        author_name: name,
        comment: body,
      })
      .select('id, section_id, author_name, comment, created_at')
      .single()

    if (error) throw new Error(error.message)

    res.json({ comment: data })
  } catch (err) {
    console.error('Share comment error:', err.message)
    res.status(500).json({ error: 'Could not post the comment' })
  }
})

async function getLuluAccessToken() {
  const response = await fetch(`${LULU_API_URL}/auth/realms/glasstree/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type:    'client_credentials',
      client_id:     process.env.LULU_CLIENT_KEY,
      client_secret: process.env.LULU_CLIENT_SECRET,
    }).toString(),
  })

  const text = await response.text()
  if (!response.ok) throw new Error(`Lulu auth failed: ${response.status} ${text.slice(0, 200)}`)
  return JSON.parse(text).access_token
}
// ============================================================================
// ADMIN CRM
//
// One page that answers "who are these people and what should I do about it",
// so it stops being a SQL editor session every time.
//
// Design notes, because they matter:
//
//   1. Everything here runs with the service role and is gated on YOUR user id
//      (ADMIN_USER_IDS on Render). The browser never gets a list of users, and
//      the anon key needs no new access to anything. This is deliberate — a
//      CRM built as a client-side page reading auth.users is exactly the hole
//      that was just closed on five other tables.
//
//   2. Nothing in here sends email on a schedule. Every send is a button press
//      by you, logged to nurture_emails as manual_<template> so the same person
//      can't be sent the same thing twice by accident.
//
//   3. Opt-out is checked at send time, not list time — checking 300 Resend
//      contacts to draw a table would be slow and pointless.
//
// Env on Render:
//   ADMIN_USER_IDS — comma-separated auth user ids allowed to use these routes
// ============================================================================

const ADMIN_USER_IDS = (process.env.ADMIN_USER_IDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)

const CRM_DORMANT_DAYS = 14

// Your own accounts. They stay in the list, flagged, but are kept out of the
// totals — one test account with 220 answers makes every average a fiction.
// Env on Render: CRM_EXCLUDE_EMAILS=a@b.com,c@d.com
const CRM_TEST_EMAILS = (process.env.CRM_EXCLUDE_EMAILS || '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean)

/** Verifies the bearer token belongs to an admin. Responds and returns null if not. */
async function requireAdmin(req, res) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) {
    res.status(401).json({ error: 'Not signed in' })
    return null
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token)
  const user = data?.user
  if (error || !user) {
    res.status(401).json({ error: 'Not signed in' })
    return null
  }

  if (!ADMIN_USER_IDS.length) {
    console.error('CRM: ADMIN_USER_IDS is not set — refusing every request')
    res.status(503).json({ error: 'CRM is not configured' })
    return null
  }

  if (!ADMIN_USER_IDS.includes(user.id)) {
    res.status(403).json({ error: 'Not allowed' })
    return null
  }

  return user
}

// Dashboard (/admin/today): one summary route, layouts and tasks. Its routes
// also accept DASHBOARD_USER_IDS, which open nothing else.
mountDashboard(app, { supabaseAdmin, testEmails: CRM_TEST_EMAILS, stripe, giftProducts: GIFT_PRODUCTS, getLuluAccessToken })

// Dashboard inbox (Fasthosts IMAP/SMTP): ADMIN_USER_IDS only, never dashboard-only users.
mountMail(app, { requireAdmin })

/**
 * Reads a whole table in pages. Supabase caps a single select at 1,000 rows.
 *
 * orderBy matters more than it looks: paging with .range() and no ORDER BY
 * lets Postgres return rows in any order it likes, so the same row can appear
 * on two pages while another is never returned at all. Any table that can
 * exceed 1,000 rows is ordered on a unique key.
 */
async function crmSelectAll(table, columns, orderBy = []) {
  const out = []
  for (let from = 0; from < 200000; from += 1000) {
    let query = supabaseAdmin.from(table).select(columns)
    for (const col of orderBy) query = query.order(col, { ascending: true })

    const { data, error } = await query.range(from, from + 999)
    if (error) throw error
    out.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return out
}

/**
 * Tries each column set in turn and uses the first that works, so one missing
 * column costs that column rather than the whole table.
 *
 * Whatever it falls back to is recorded in `warnings` and shown on the page.
 * A silent fallback is how a board ends up quietly reporting zeros that look
 * exactly like real zeros.
 */
async function crmSelectAllSafe(table, columnSets, { orderBy = [], warnings } = {}) {
  const sets = Array.isArray(columnSets) ? columnSets : [columnSets]

  for (let i = 0; i < sets.length; i++) {
    try {
      const rows = await crmSelectAll(table, sets[i], i === 0 ? orderBy : [])
      if (i > 0 && warnings) {
        warnings.push(`${table}: fell back to "${sets[i]}" — some columns are missing, so dates on this table may be blank.`)
      }
      return rows
    } catch (err) {
      console.warn(`CRM: ${table} "${sets[i]}" failed — ${err.message}`)
      if (i === sets.length - 1) {
        if (warnings) warnings.push(`${table}: could not be read at all (${err.message}). Every number drawn from it is wrong, not zero.`)
        return []
      }
    }
  }
  return []
}

function crmFirstName(user) {
  const meta = user.user_metadata || {}
  const full = meta.full_name || meta.name || ''
  return String(full).trim().split(/\s+/)[0] || ''
}

function crmDaysSince(value) {
  if (!value) return null
  const t = new Date(value).getTime()
  if (Number.isNaN(t)) return null
  return Math.floor((Date.now() - t) / 86400000)
}

/**
 * The stage ladder.
 *
 * Ordered by what needs doing about it, not by how far along they are — the
 * first match wins, so each person sits in exactly one stage. The ordering is
 * the opinion here: someone who paid and hasn't started outranks everything
 * else, because that is the most expensive silence in the business.
 */
const CRM_PRINT_PAUSE_DAYS = 7

function crmStage(u) {
  if (u.printed)                               return 'printed'
  if (u.paid && u.answers < 3)                 return 'paid_idle'
  // Still answering this week? Leave them in Answering well; a "ready to
  // print" nudge mid-flow interrupts them. Ready once they've paused 7+ days.
  if (u.paid && u.answers >= 20 && (u.daysSinceAnswer === null || u.daysSinceAnswer >= CRM_PRINT_PAUSE_DAYS)) return 'ready_to_print'
  if (u.answers > 0 && u.daysSinceAnswer !== null && u.daysSinceAnswer >= CRM_DORMANT_DAYS) return 'dormant'
  if (u.answers >= 10)                         return 'engaged'
  if (u.answers >= 1)                          return 'writing'
  if (u.projectCount > 0)                      return 'empty'
  return 'new'
}

const CRM_STAGES = [
  { id: 'paid_idle',      label: 'Paid, not started',  note: 'Money taken, nothing written. Write to these by hand, today.' },
  { id: 'ready_to_print', label: 'Ready to print',     note: 'Paid, 20+ answers, nothing new for 7+ days. They may not know it is ready.' },
  { id: 'printed',        label: 'Printed',            note: 'Got the book. Ask for a review, nothing else.' },
  { id: 'engaged',        label: 'Answering well',     note: '10+ answers, or paid and still answering this week. Leave them alone unless they stall.' },
  { id: 'writing',        label: 'Started',            note: '1-9 answers. The free limit is where most of these stop.' },
  { id: 'dormant',        label: 'Gone quiet',         note: 'Had answers, silent 14+ days. Automated already.' },
  { id: 'empty',          label: 'Story, no answers',  note: 'The biggest group. A template will not fix this one.' },
  { id: 'new',            label: 'No story yet',       note: 'Signed up and stopped at the first decision.' },
]

/** Headline numbers, over real customers only. */
function crmTotals(rows) {
  return {
    users:       rows.length,
    paid:        rows.filter((r) => r.paid).length,
    withAnswers: rows.filter((r) => r.answers > 0).length,
    withVoice:   rows.filter((r) => r.voiceCount > 0).length,
    everInvited: rows.filter((r) => r.invited).length,
  }
}

/** Assembles the whole board in a handful of queries, joined in memory. */
async function crmBoard() {
  // Anything that degraded is reported on the page rather than hidden.
  const warnings = []
  const safe = (table, sets, orderBy = []) => crmSelectAllSafe(table, sets, { orderBy, warnings })

  const [users, projects, answers, access, credits, links, recordings, emails] = await Promise.all([
    listAllUsers(),

    safe('story_projects', [
      'id, user_id, title, story_type, created_at',
      'id, user_id, title, story_type',
    ], ['id']),

    // story_answers has updated_at but no created_at — confirmed 11 Nov.
    // (project_id, section_id) is the upsert conflict target, so it is unique
    // and safe to page on.
    safe('story_answers', [
      'project_id, section_id, answer, updated_at',
      'project_id, section_id, answer',
      'project_id, answer',
    ], ['project_id', 'section_id']),

    safe('user_access', [
      'user_id, access_type, story_type, variant',
      'user_id, access_type, story_type',
      'user_id, access_type',
    ]),

    safe('print_credits', ['user_id, used_at', 'user_id']),

    safe('storyteller_links', [
      'project_id, storyteller_email, created_at',
      'project_id, storyteller_email',
      'project_id',
    ]),

    // section_id lets us count answers that were spoken, not just recordings.
    safe('voice_recordings', ['project_id, section_id', 'project_id']),

    // No created_at on this one either — only the list of types is used.
    safe('nurture_emails', ['user_id, email_type'], ['user_id', 'email_type']),
  ])

  // project id -> owner, so project-keyed tables can be rolled up per user
  const ownerOf = new Map()
  const projectsByUser = new Map()
  for (const p of projects) {
    ownerOf.set(p.id, p.user_id)
    if (!projectsByUser.has(p.user_id)) projectsByUser.set(p.user_id, [])
    projectsByUser.get(p.user_id).push(p)
  }

  // Which (project, section) pairs have a recording. section_id is uuid on
  // voice_recordings and text on story_answers; both arrive as the same string.
  const recordedSections = new Set()
  for (const r of recordings) {
    if (r.section_id) recordedSections.add(`${r.project_id}|${r.section_id}`)
  }

  const answersByUser = new Map()   // user -> count of non-empty answers
  const voicedAnswersByUser = new Map() // user -> answers that have a recording
  const lastAnswerByUser = new Map()
  for (const a of answers) {
    if (!a.answer || !a.answer.trim()) continue
    const uid = ownerOf.get(a.project_id)
    if (!uid) continue
    answersByUser.set(uid, (answersByUser.get(uid) || 0) + 1)
    if (a.section_id && recordedSections.has(`${a.project_id}|${a.section_id}`)) {
      voicedAnswersByUser.set(uid, (voicedAnswersByUser.get(uid) || 0) + 1)
    }
    const when = a.updated_at || a.created_at
    if (when && (!lastAnswerByUser.get(uid) || when > lastAnswerByUser.get(uid))) {
      lastAnswerByUser.set(uid, when)
    }
  }

  const voiceByUser = new Map()
  for (const r of recordings) {
    const uid = ownerOf.get(r.project_id)
    if (!uid) continue
    voiceByUser.set(uid, (voiceByUser.get(uid) || 0) + 1)
  }

  const invitedUsers = new Set()
  for (const l of links) {
    const uid = ownerOf.get(l.project_id)
    if (uid) invitedUsers.add(uid)
  }

  const accessByUser = new Map()
  for (const row of access) {
    if (!accessByUser.has(row.user_id)) accessByUser.set(row.user_id, [])
    accessByUser.get(row.user_id).push(row)
  }

  const creditsByUser = new Map()
  for (const c of credits) {
    if (!creditsByUser.has(c.user_id)) creditsByUser.set(c.user_id, [])
    creditsByUser.get(c.user_id).push(c)
  }

  const emailsByUser = new Map()
  for (const e of emails) {
    if (!emailsByUser.has(e.user_id)) emailsByUser.set(e.user_id, [])
    emailsByUser.get(e.user_id).push(e)
  }

  const rows = users.map((user) => {
    const theirProjects = projectsByUser.get(user.id) || []
    const theirAccess   = accessByUser.get(user.id) || []
    const theirCredits  = creditsByUser.get(user.id) || []
    const theirEmails   = emailsByUser.get(user.id) || []

    const answerCount    = answersByUser.get(user.id) || 0
    const lastAnswerAt   = lastAnswerByUser.get(user.id) || null
    const voiceCount     = voiceByUser.get(user.id) || 0
    const voicedAnswers  = voicedAnswersByUser.get(user.id) || 0

    const hasStory  = theirAccess.some((a) => a.access_type === 'story')
    const hasExport = theirAccess.some((a) => a.access_type === 'export')

    const u = {
      id:              user.id,
      email:           user.email || '',
      firstName:       crmFirstName(user),
      createdAt:       user.created_at,
      lastSignInAt:    user.last_sign_in_at || null,
      emailOptIn:      (user.user_metadata || {}).email_opt_in !== false,

      projectCount:    theirProjects.length,
      projects:        theirProjects.map((p) => ({
                         id: p.id, title: p.title, storyType: p.story_type, createdAt: p.created_at,
                       })),
      answers:         answerCount,
      lastAnswerAt,
      daysSinceAnswer: crmDaysSince(lastAnswerAt),
      daysSinceSignIn: crmDaysSince(user.last_sign_in_at),

      paid:            hasStory && hasExport,
      accessTypes:     [...new Set(theirAccess.map((a) => a.variant || a.story_type || a.access_type))],
      creditsUnused:   theirCredits.filter((c) => !c.used_at).length,
      printed:         theirCredits.some((c) => !!c.used_at),

      voiceCount,
      voicedAnswers,
      typedAnswers:    Math.max(0, answerCount - voicedAnswers),
      invited:         invitedUsers.has(user.id),
      emailsSent:      theirEmails.map((e) => e.email_type),
    }

    u.stage  = crmStage(u)
    u.isTest = CRM_TEST_EMAILS.includes(u.email.toLowerCase()) || ADMIN_USER_IDS.includes(user.id)

    // Orthogonal to stage — things worth a nudge whatever stage they are in.
    u.flags = []
    if (u.projectCount > 0 && !u.invited)        u.flags.push('never_invited')
    // Mostly typing: 5+ answers and under a fifth of them spoken. Catches the
    // people who made one recording (e.g. in onboarding) then typed the rest.
    if (u.answers >= 5 && u.voicedAnswers < Math.max(1, Math.ceil(u.answers * 0.2))) u.flags.push('no_voice')
    if (!u.emailOptIn)                           u.flags.push('opted_out')
    if (u.creditsUnused > 0)                     u.flags.push('book_unclaimed')
    if (u.isTest)                                u.flags.push('test_account')

    return u
  })

  // Most urgent first, then by how much they have written.
  const order = CRM_STAGES.map((s) => s.id)
  rows.sort((a, b) => {
    const d = order.indexOf(a.stage) - order.indexOf(b.stage)
    return d !== 0 ? d : b.answers - a.answers
  })

  const counts = {}
  for (const s of CRM_STAGES) counts[s.id] = 0
  for (const r of rows) counts[r.stage] = (counts[r.stage] || 0) + 1

  return {
    generatedAt: new Date().toISOString(),
    warnings,
    stages: CRM_STAGES,
    counts,
    totals: crmTotals(rows.filter((r) => !r.isTest)),
    testAccountsExcluded: rows.filter((r) => r.isTest).length,
    users: rows,
  }
}

// ─── Templates ──────────────────────────────────────────────────────────────
// Short. Says why they are getting it. One link that works.
//
// These are the hand-sent ones. Anything that can be decided by a clock is
// already a /cron route — these are the states where a template alone would be
// the wrong answer and the email is really just an opener for a reply.

function crmEmailShell({ heading, body, ctaLabel, ctaUrl, whyLine, email }) {
  return `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto; padding: 40px 20px;">
      <h1 style="font-size: 22px; color: #1C1917; margin: 0 0 20px; line-height: 1.4;">${heading}</h1>
      ${body}
      ${ctaUrl ? `
      <div style="margin: 30px 0; text-align: center;">
        <a href="${ctaUrl}" style="display: inline-block; background: #7C5C3B; color: white; padding: 13px 32px; border-radius: 100px; font-size: 15px; text-decoration: none; font-weight: 500;">${ctaLabel}</a>
      </div>` : ''}
      <p style="font-size: 15px; color: #3C3530; line-height: 1.7; margin: 24px 0 0;">Mark<br>
        <span style="font-size: 13px; color: #8C847E;">Tell Me Your Story</span>
      </p>
      <p style="font-size: 12px; color: #8C847E; line-height: 1.6; margin: 24px 0 0;">${whyLine}</p>
      ${gateEmailFooter(email)}
    </div>`
}

const P = 'style="font-size: 15px; color: #3C3530; line-height: 1.7; margin: 0 0 16px;"'

// Midnight at the start of Christmas Day, UK time (GMT in December, so the same
// as UTC). Christmas emails can't be sent from this moment on. Update each year.
const CHRISTMAS_SEND_BEFORE = '2026-12-25T00:00:00Z'

const CRM_TEMPLATES = [
  {
    id: 'welcome',
    label: 'Welcome',
    appliesTo: ['new', 'empty'],
    subject: () => 'Welcome — start with one question',
    build: (c) => ({
      heading: `Welcome${c.firstName ? `, ${c.firstName}` : ''}`,
      body: `
        <p ${P}>You don't have to plan anything. Open the first question, answer it however it comes out, and that's a page of the book done.</p>
        <p ${P}>If typing feels like hard work, tap the microphone instead and talk. It types it up for you and keeps the recording, so their voice ends up in the printed book behind a QR code.</p>`,
      ctaLabel: 'Answer the first question',
      ctaUrl: c.storyUrl || `${SITE_URL}/dashboard`,
      whyLine: 'You\'re getting this because you created an account at tellmeyourstory.uk.',
    }),
  },
  {
    id: 'paid_not_started',
    label: 'Paid, not started',
    appliesTo: ['paid_idle'],
    subject: () => 'Your Keepsake is ready whenever you are',
    build: (c) => ({
      heading: 'Can I give you a hand with this?',
      body: `
        <p ${P}>${c.firstName ? `Hi ${c.firstName}` : 'Hi'} — you bought the Keepsake and the story hasn't been started yet. That's completely fine, there's no deadline on it at all.</p>
        <p ${P}>But if something got in the way, I'd rather know. It's far more likely to be my fault than yours, and I can fix it.</p>
        <p ${P}>If it's easier, I can send the questions straight to them instead — one a week, by email, answered in their own time, nothing for you to chase. Just reply and say the word.</p>`,
      ctaLabel: 'Open your story',
      ctaUrl: c.storyUrl || `${SITE_URL}/dashboard`,
      whyLine: `You're getting this because you bought a Keepsake and I keep an eye on the ones that haven't got going yet.`,
    }),
  },
  {
    id: 'ready_to_print',
    label: 'Ready to print',
    appliesTo: ['ready_to_print', 'engaged'],
    subject: (c) => `${c.answers} answers — it's ready to print`,
    build: (c) => ({
      heading: `There's a book in there now`,
      body: `
        <p ${P}>${c.firstName ? `${c.firstName}, y` : 'Y'}ou've answered ${c.answers} questions in ${c.storyTitleSafe}. That's past the point where it stops being a form and starts being a book.</p>
        <p ${P}>You can see every page exactly as it will be printed before you pay anything${c.creditsUnused > 0 ? ', and your printed hardback is already included in what you paid — there is nothing more to pay' : ''}.</p>`,
      ctaLabel: 'Preview your book',
      ctaUrl: `${SITE_URL}/dashboard`,
      whyLine: `You're getting this because you've answered ${c.answers} questions in a story you started.`,
    }),
  },
  {
    id: 'never_invited',
    label: 'You don\'t have to write it yourself',
    appliesTo: ['empty', 'writing', 'dormant'],
    subject: () => 'You don\'t have to write it all yourself',
    build: (c) => ({
      heading: 'Let them answer it',
      body: `
        <p ${P}>Most people assume they have to sit down and write someone else's life story for them. You don't.</p>
        <p ${P}>You can send the questions straight to them. They get one a week by email, answer it by typing or just talking into their phone, and it lands in your story automatically. No account, no app, nothing to set up at their end.</p>
        <p ${P}>It also tends to come out better, because the words are actually theirs.</p>`,
      ctaLabel: 'Send them the questions',
      ctaUrl: `${SITE_URL}/dashboard`,
      whyLine: 'You\'re getting this because you started a story at tellmeyourstory.uk.',
    }),
  },
  {
    id: 'no_voice',
    label: 'The voice bit',
    appliesTo: ['writing', 'engaged', 'ready_to_print'],
    subject: () => 'The part most people skip',
    build: (c) => ({
      heading: 'You can record their voice',
      body: `
        <p ${P}>${c.firstName ? `${c.firstName}, y` : 'Y'}ou've written ${c.answers} answers, all typed. There's a microphone button on every question, and it's the bit that matters most.</p>
        <p ${P}>Record the answer instead of typing it and two things happen: it types it up for you, and the recording gets a QR code printed next to that question in the book. Someone can scan it in twenty years and hear them say it.</p>
        <p ${P}>It's worth going back and re-recording even one answer you've already written.</p>`,
      ctaLabel: 'Open your story',
      ctaUrl: c.storyUrl || `${SITE_URL}/dashboard`,
      whyLine: `You're getting this because you've answered ${c.answers} questions without recording any of them.`,
    }),
  },
  {
    id: 'black_friday',
    label: 'Black Friday sale',
    // Fits everyone: it's an offer, not a nudge about where they're up to.
    appliesTo: ['paid_idle', 'ready_to_print', 'printed', 'engaged', 'writing', 'dormant', 'empty', 'new'],
    // Can only be sent while SITE_SALE is running, so it never promises an
    // offer that checkout has stopped applying.
    needsSale: true,
    subject: () => `${SITE_SALE.percent}% off everything until Monday`,
    build: (c) => ({
      heading: `${SITE_SALE.label}: ${SITE_SALE.percent}% off everything`,
      body: `
        <p ${P}>${c.firstName ? `Hi ${c.firstName}, j` : 'J'}ust a short one. Until the end of Monday 30 November, everything on Tell Me Your Story is ${SITE_SALE.percent}% off: every plan, the Keepsake with its printed hardback, printed books, tribute videos and gifts.</p>
        <p ${P}>If it's for Christmas, order the Keepsake by 3 December so the book arrives in time. After that, a gift still works: they get their link straight away and can start on Christmas Day.</p>
        <p ${P}>The discount comes off automatically at checkout. No code needed.</p>`,
      ctaLabel: `See the prices`,
      ctaUrl: `${SITE_URL}/pricing`,
      whyLine: `You're getting this because you have an account at tellmeyourstory.uk and said yes to emails.`,
    }),
  },
  {
    id: 'xmas_scheduled_gift',
    label: 'Christmas: schedule the gift (launch)',
    appliesTo: ['paid_idle', 'ready_to_print', 'printed', 'engaged', 'writing', 'dormant', 'empty', 'new'],
    // Only makes sense before Christmas Day; refuses to send from midnight UK time.
    sendBefore: CHRISTMAS_SEND_BEFORE,
    subject: () => 'Too late for the post? Schedule it for Christmas morning',
    build: (c) => {
      // Read live, so the email can only mention a discount checkout applies.
      const off = activeCampaignPercent('christmas')
      return {
        heading: 'Their gift can arrive at 7am on Christmas Day',
        body: `
        <p ${P}>${c.firstName ? `Hi ${c.firstName}, t` : 'T'}he last safe date for posting a printed book has gone, so this week I added something for anyone still sorting out Christmas.</p>
        <p ${P}>When you buy a Tell Me Your Story gift now, you can choose the date and time we email it to them. Pick 7am on Christmas Day and it will be waiting when they wake up, with your message and a button to open it. You get a confirmation straight away, with a copy of the link in case you'd rather hand it over yourself.</p>
        <p ${P}>If you choose the Keepsake, the printed hardback is still included. It's printed once their stories are written, so the post doesn't matter.</p>
        <p ${P}>The other new thing came from two of you asking for it. You can now add your own questions, reword mine, hide any that don't fit, and choose which question goes to them next. It's under Customise questions on each story.</p>
        ${off ? `<p ${P}>Gifts are ${off}% off until 31 December through the button below.</p>` : ''}`,
        ctaLabel: 'Schedule a gift',
        ctaUrl: `${SITE_URL}/gift?campaign=christmas`,
        whyLine: `You're getting this because you have an account at tellmeyourstory.uk and said yes to emails.`,
      }
    },
  },
  {
    id: 'xmas_last_chance',
    label: 'Christmas: last chance to schedule (22 Dec)',
    appliesTo: ['paid_idle', 'ready_to_print', 'printed', 'engaged', 'writing', 'dormant', 'empty', 'new'],
    sendBefore: CHRISTMAS_SEND_BEFORE,
    subject: () => 'There is still time to give it for Christmas morning',
    build: (c) => {
      const off = activeCampaignPercent('christmas')
      return {
        heading: 'Three days left to schedule it',
        body: `
        <p ${P}>${c.firstName ? `Hi ${c.firstName}, a` : 'A'} short one. If you're still missing a present for a parent or grandparent, you can buy a Tell Me Your Story gift today and have it emailed to them at 7am on Christmas Day.</p>
        <p ${P}>It takes a couple of minutes. Choose the gift, add their email address and your message, then pick the date and time. You'll get a confirmation straight away.</p>
        <p ${P}>You can schedule it right up to Christmas Eve. After that you can still buy one and pass the link on yourself the moment you've paid.</p>
        ${off ? `<p ${P}>Gifts are ${off}% off until 31 December through the button below.</p>` : ''}`,
        ctaLabel: 'Schedule their gift',
        ctaUrl: `${SITE_URL}/gift?campaign=christmas`,
        whyLine: `You're getting this because you have an account at tellmeyourstory.uk and said yes to emails.`,
      }
    },
  },
]

/**
 * Why a template can't be sent right now, or '' if it can.
 *  needsSale:  only while SITE_SALE is running, so it never promises a discount
 *              checkout has stopped applying.
 *  sendBefore: only before this moment (ISO string), e.g. the Christmas emails.
 */
function crmTemplateBlockedReason(tpl) {
  if (tpl.needsSale && !siteSalePercent()) return 'The sale is not running, so this email cannot be sent'
  if (tpl.sendBefore && Date.now() >= new Date(tpl.sendBefore).getTime()) {
    return 'This email was only for before Christmas, so it can no longer be sent'
  }
  return ''
}

/** Everything a template needs about one person. */
async function crmUserContext(userId) {
  const { data: userData, error: userErr } = await supabaseAdmin.auth.admin.getUserById(userId)
  const user = userData?.user
  if (userErr || !user) throw new Error('User not found')

  const [{ data: projects }, { data: access }, { data: credits }] = await Promise.all([
    supabaseAdmin.from('story_projects').select('id, title, story_type, created_at').eq('user_id', userId),
    supabaseAdmin.from('user_access').select('access_type, story_type, variant').eq('user_id', userId),
    supabaseAdmin.from('print_credits').select('used_at').eq('user_id', userId),
  ])

  const theirProjects = projects || []
  const ids = theirProjects.map((p) => p.id)

  let answers = []
  if (ids.length) {
    const { data } = await supabaseAdmin
      .from('story_answers')
      .select('project_id, answer')
      .in('project_id', ids)
    answers = (data || []).filter((a) => a.answer && a.answer.trim())
  }

  // Whichever story they have put the most into is the one to link to.
  const perProject = {}
  for (const a of answers) perProject[a.project_id] = (perProject[a.project_id] || 0) + 1
  const main = theirProjects.slice().sort((a, b) => (perProject[b.id] || 0) - (perProject[a.id] || 0))[0] || null

  return {
    user,
    email:          user.email || '',
    firstName:      crmFirstName(user),
    answers:        answers.length,
    projectCount:   theirProjects.length,
    storyUrl:       main ? `${SITE_URL}/story/${main.id}` : `${SITE_URL}/dashboard`,
    storyTitleSafe: escapeHtml(main?.title || 'your story'),
    creditsUnused:  (credits || []).filter((c) => !c.used_at).length,
    accessTypes:    (access || []).map((a) => a.variant || a.story_type || a.access_type),
  }
}

function crmRenderTemplate(templateId, ctx) {
  const tpl = CRM_TEMPLATES.find((t) => t.id === templateId)
  if (!tpl) throw new Error('Unknown template')
  const blocked = crmTemplateBlockedReason(tpl)
  if (blocked) throw Object.assign(new Error(blocked), { blocked: true })

  const parts = tpl.build(ctx)
  return {
    templateId,
    label:   tpl.label,
    subject: tpl.subject(ctx),
    html:    crmEmailShell({ ...parts, email: ctx.email }),
  }
}

// ─── Routes ─────────────────────────────────────────────────────────────────

// The board.
app.get('/admin/crm', async (req, res) => {
  const admin = await requireAdmin(req, res)
  if (!admin) return

  try {
    const board = await crmBoard()
    res.json({ ...board, templates: CRM_TEMPLATES.map((t) => ({ id: t.id, label: t.label, appliesTo: t.appliesTo })) })
  } catch (err) {
    console.error('CRM board error:', err.message)
    res.status(500).json({ error: 'Could not build the board' })
  }
})

// What an email would look like, without sending it.
app.get('/admin/crm/preview', async (req, res) => {
  const admin = await requireAdmin(req, res)
  if (!admin) return

  try {
    const { userId, templateId } = req.query
    if (!userId || !templateId) return res.status(400).json({ error: 'Need userId and templateId' })

    const ctx = await crmUserContext(String(userId))
    const rendered = crmRenderTemplate(String(templateId), ctx)

    // Say up front whether the send would actually be allowed.
    const optedOut     = (ctx.user.user_metadata || {}).email_opt_in === false
    const unsubscribed = await isUnsubscribed(ctx.email)

    res.json({
      ...rendered,
      to: ctx.email,
      sendable: !optedOut && !unsubscribed,
      blockedReason: optedOut ? 'They opted out of email when they signed up'
                   : unsubscribed ? 'They unsubscribed'
                   : null,
    })
  } catch (err) {
    console.error('CRM preview error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// One real send to one person, with every consent and duplicate check.
// Returns { status: 'sent' | 'skipped', reason?, to? }. Never throws for a
// person being ineligible; only for something actually broken.
// allowTestAccounts: a one-to-one send may go to your own test accounts (that's
// how you check an email for real); a bulk send never does.
async function crmSendOne(userId, templateId, { allowTestAccounts = false } = {}) {
  const ctx = await crmUserContext(String(userId))
  const email = (ctx.email || '').toLowerCase()

  if (!allowTestAccounts && (CRM_TEST_EMAILS.includes(email) || ADMIN_USER_IDS.includes(ctx.user.id))) {
    return { status: 'skipped', reason: 'test_account', to: ctx.email }
  }
  if ((ctx.user.user_metadata || {}).email_opt_in === false) {
    return { status: 'skipped', reason: 'opted_out', to: ctx.email }
  }
  if (await isUnsubscribed(ctx.email)) {
    return { status: 'skipped', reason: 'unsubscribed', to: ctx.email }
  }

  const emailType = `manual_${templateId}`
  const { data: already } = await supabaseAdmin
    .from('nurture_emails')
    .select('id')
    .eq('user_id', ctx.user.id)
    .eq('email_type', emailType)
    .maybeSingle()
  if (already) return { status: 'skipped', reason: 'already_sent', to: ctx.email }

  const rendered = crmRenderTemplate(String(templateId), ctx)

  // Resend reports most failures (bad address, rate limit, unverified domain) in
  // { error } rather than by throwing. Only record the send once Resend has
  // accepted it, so a failed email isn't marked as sent and skipped next time.
  const { error: sendError } = await resend.emails.send({
    from: 'Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
    to: ctx.email,
    replyTo: 'mark-griffiths@tellmeyourstory.uk',
    subject: rendered.subject,
    html: rendered.html,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl(ctx.email)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  })
  if (sendError) {
    throw new Error(`Resend refused the email to ${ctx.email}: ${sendError.message || sendError.name || 'unknown error'}`)
  }

  await supabaseAdmin.from('nurture_emails').insert({ user_id: ctx.user.id, email_type: emailType })
  console.log('CRM manual send:', emailType, '->', ctx.email)
  return { status: 'sent', to: ctx.email, emailType }
}

const CRM_SKIP_MESSAGES = {
  test_account: 'That is a test account',
  opted_out:    'They opted out of email when they signed up',
  unsubscribed: 'They unsubscribed',
  already_sent: 'They have already had this one',
}

// Send one email, by hand, to one person.
app.post('/admin/crm/email', async (req, res) => {
  const admin = await requireAdmin(req, res)
  if (!admin) return

  try {
    const { userId, templateId, test } = req.body || {}
    if (!userId || !templateId) return res.status(400).json({ error: 'Need userId and templateId' })

    const ctx = await crmUserContext(String(userId))
    const rendered = crmRenderTemplate(String(templateId), ctx)

    // A test goes to you, never to them.
    if (test) {
      // Same check as crmSendOne: Resend reports most failures in { error }
      // rather than by throwing, so a refused test must not look like it went.
      const { error: testError } = await resend.emails.send({
        from: 'Tell Me Your Story <mark-griffiths@tellmeyourstory.uk>',
        to: admin.email,
        subject: `[TEST] ${rendered.subject}`,
        html: rendered.html,
      })
      if (testError) {
        const why = testError.message || testError.name || 'unknown error'
        console.error('CRM test send refused by Resend:', why)
        return res.status(502).json({ error: `The test email failed: ${why}` })
      }
      return res.json({ ok: true, test: true, to: admin.email })
    }

    // Consent, both ways round: what they chose at signup, and any unsubscribe
    // since. Neither is overridable from the CRM — there is no force flag here
    // on purpose.
    const result = await crmSendOne(userId, templateId, { allowTestAccounts: true })
    if (result.status === 'skipped') {
      const code = result.reason === 'already_sent' ? 409 : 403
      return res.status(code).json({ error: CRM_SKIP_MESSAGES[result.reason] || 'Not sent' })
    }
    res.json({ ok: true, to: result.to, emailType: result.emailType })
  } catch (err) {
    console.error('CRM send error:', err.message)
    res.status(err.blocked ? 400 : 500).json({ error: err.blocked ? err.message : 'Could not send it' })
  }
})

// Send one template to a list of people (everyone currently shown on the
// board). Same checks as a single send, person by person: opted out,
// unsubscribed, test accounts and anyone who has already had it are skipped.
// Because "already had it" is recorded per person, running it twice is safe.
// Paced at about two a second to stay inside Resend's rate limit.
const CRM_BULK_MAX = 1000
let crmBulkRunning = false

app.post('/admin/crm/email-bulk', async (req, res) => {
  const admin = await requireAdmin(req, res)
  if (!admin) return

  const { userIds, templateId } = req.body || {}
  if (!Array.isArray(userIds) || !userIds.length || !templateId) {
    return res.status(400).json({ error: 'Need userIds and templateId' })
  }
  if (userIds.length > CRM_BULK_MAX) {
    return res.status(400).json({ error: `At most ${CRM_BULK_MAX} people at once` })
  }
  const tpl = CRM_TEMPLATES.find((t) => t.id === templateId)
  if (!tpl) return res.status(400).json({ error: 'Unknown template' })
  const blocked = crmTemplateBlockedReason(tpl)
  if (blocked) return res.status(400).json({ error: blocked })
  if (crmBulkRunning) return res.status(409).json({ error: 'A bulk send is already running' })

  crmBulkRunning = true
  const summary = { sent: 0, skipped: {}, failed: 0, failures: [] }
  try {
    for (const userId of [...new Set(userIds.map(String))]) {
      try {
        const r = await crmSendOne(userId, templateId)
        if (r.status === 'sent') {
          summary.sent++
          await new Promise((resolve) => setTimeout(resolve, 600))
        } else {
          summary.skipped[r.reason] = (summary.skipped[r.reason] || 0) + 1
        }
      } catch (err) {
        summary.failed++
        if (summary.failures.length < 20) summary.failures.push(err.message)
        console.error('CRM bulk send failed for', userId, err.message)
      }
    }
    console.log('CRM bulk send:', templateId, summary)
    res.json({ ok: true, templateId, ...summary })
  } finally {
    crmBulkRunning = false
  }
})
// ============================================================================
// ADMIN OUTREACH
//
// Organisations, writers and journalists you might email about the site —
// charities, hospices, gift-guide writers, local press. Rows come from a
// research batch you paste in (/admin/outreach → Import). Table and RLS:
// server/sql/outreach_prospects.sql.
//
// The rules, on purpose:
//   1. Nothing is sent automatically and there is no bulk send. Every email is
//      read, approved and sent by you, one at a time. Cold email to people who
//      never signed up is judged one message at a time — by them and by their
//      spam filters.
//   2. Only an APPROVED row can be sent, and only once. Sending stamps sent_at;
//      a second press is refused.
//   3. "Do not contact" can never be sent to, and anyone who unsubscribed from
//      any of our emails is skipped too.
//   4. Opt-out is by reply (the last line of every outreach email says so).
//      Mark the row "do_not_contact" when someone asks.
// ============================================================================

const OUTREACH_FROM = 'Mark Griffiths <mark-griffiths@tellmeyourstory.uk>'
const OUTREACH_REPLY_TO = 'mark-griffiths@tellmeyourstory.uk'
const OUTREACH_STATUSES = ['draft', 'approved', 'sent', 'replied', 'declined', 'do_not_contact']
const OUTREACH_CATEGORIES = ['dementia_care', 'bereavement', 'gift_guides', 'local_press', 'other']
const OUTREACH_EDITABLE = ['org_name', 'contact_name', 'email', 'subject', 'body', 'notes', 'status', 'pitch_page']
const OUTREACH_IMPORT_MAX = 200

function outreachEmailOk(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim())
}

/** Plain text → simple HTML: paragraphs, line breaks and clickable links. */
function outreachHtml(body) {
  const paras = String(body).trim().split(/\n{2,}/).map((p) => {
    const safe = escapeHtml(p).replace(/\n/g, '<br>')
    const linked = safe.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" style="color:#7C5C3B;">$1</a>')
    return `<p style="margin:0 0 14px;">${linked}</p>`
  })
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1C1917;max-width:600px;">${paras.join('')}</div>`
}

app.get('/admin/outreach', async (req, res) => {
  const admin = await requireAdmin(req, res)
  if (!admin) return
  try {
    const { data, error } = await supabaseAdmin
      .from('outreach_prospects')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    res.json({ rows: data, statuses: OUTREACH_STATUSES, categories: OUTREACH_CATEGORIES })
  } catch (err) {
    console.error('Outreach list error:', err.message)
    const missing = /outreach_prospects/i.test(err.message) && /does not exist|could not find/i.test(err.message)
    res.status(500).json({
      error: missing
        ? 'The outreach_prospects table does not exist yet — run server/sql/outreach_prospects.sql in Supabase'
        : 'Could not load outreach',
    })
  }
})

// Paste in a research batch (JSON array). Rows whose address is already in the
// table are skipped, so importing the same batch twice is harmless.
app.post('/admin/outreach/import', async (req, res) => {
  const admin = await requireAdmin(req, res)
  if (!admin) return
  try {
    const { rows, batch } = req.body || {}
    if (!Array.isArray(rows) || !rows.length) return res.status(400).json({ error: 'Need a non-empty array of rows' })
    if (rows.length > OUTREACH_IMPORT_MAX) return res.status(400).json({ error: `At most ${OUTREACH_IMPORT_MAX} rows at once` })

    const { data: existing, error: exErr } = await supabaseAdmin.from('outreach_prospects').select('email')
    if (exErr) throw exErr
    const have = new Set((existing || []).map((r) => r.email.toLowerCase()))

    const clean = []
    const skipped = []
    for (const r of rows) {
      const email = String(r.email || '').trim()
      if (!r.org_name || !outreachEmailOk(email) || !r.subject || !r.body || !r.source_url) {
        skipped.push({ org_name: r.org_name || '(no name)', reason: 'missing org, valid email, subject, body or source_url' })
        continue
      }
      if (have.has(email.toLowerCase())) {
        skipped.push({ org_name: r.org_name, reason: 'already in the list' })
        continue
      }
      have.add(email.toLowerCase())
      clean.push({
        org_name: String(r.org_name).slice(0, 200),
        category: OUTREACH_CATEGORIES.includes(r.category) ? r.category : 'other',
        contact_name: r.contact_name || null,
        email,
        website: r.website || null,
        source_url: String(r.source_url),
        email_verified: r.email_verified === true,
        why_fit: r.why_fit || null,
        pitch_page: r.pitch_page || null,
        offer: r.offer || null,
        subject: String(r.subject).slice(0, 300),
        body: String(r.body).slice(0, 10000),
        batch: batch ? String(batch).slice(0, 100) : null,
        status: 'draft',
      })
    }

    if (clean.length) {
      const { error } = await supabaseAdmin.from('outreach_prospects').insert(clean)
      if (error) throw error
    }
    console.log('Outreach import:', clean.length, 'added,', skipped.length, 'skipped')
    res.json({ ok: true, added: clean.length, skipped })
  } catch (err) {
    console.error('Outreach import error:', err.message)
    res.status(500).json({ error: 'Could not import' })
  }
})

// Edit a row: the email text, the address, notes or its status.
app.post('/admin/outreach/:id/update', async (req, res) => {
  const admin = await requireAdmin(req, res)
  if (!admin) return
  try {
    const patch = {}
    for (const key of OUTREACH_EDITABLE) {
      if (req.body && key in req.body) patch[key] = req.body[key]
    }
    if ('status' in patch && !OUTREACH_STATUSES.includes(patch.status)) {
      return res.status(400).json({ error: 'Unknown status' })
    }
    // "Sent" is only ever set by actually sending.
    if (patch.status === 'sent') return res.status(400).json({ error: 'Use Send to mark a row as sent' })
    if ('email' in patch && !outreachEmailOk(patch.email)) {
      return res.status(400).json({ error: 'That email address does not look valid' })
    }

    const { data: row, error: getErr } = await supabaseAdmin
      .from('outreach_prospects').select('*').eq('id', req.params.id).maybeSingle()
    if (getErr) throw getErr
    if (!row) return res.status(404).json({ error: 'Not found' })
    if (row.sent_at && ['subject', 'body', 'email'].some((k) => k in patch)) {
      return res.status(409).json({ error: 'This one has already been sent — the email can no longer be edited' })
    }
    // A changed address is no longer the one they published.
    if ('email' in patch) {
      patch.email = String(patch.email).trim()
      if (patch.email.toLowerCase() !== row.email.toLowerCase()) patch.email_verified = false
    }
    // Editing an approved email sends it back to draft, so you approve exactly what goes out.
    if (row.status === 'approved' && ['subject', 'body', 'email'].some((k) => k in patch) && !('status' in patch)) {
      patch.status = 'draft'
    }

    patch.updated_at = new Date().toISOString()
    const { data, error } = await supabaseAdmin
      .from('outreach_prospects').update(patch).eq('id', req.params.id).select().single()
    if (error) throw error
    res.json({ ok: true, row: data })
  } catch (err) {
    console.error('Outreach update error:', err.message)
    res.status(500).json({ error: /duplicate key/i.test(err.message) ? 'Another row already uses that address' : 'Could not save' })
  }
})

// Send one. { test: true } sends it to you instead, marked [TEST].
app.post('/admin/outreach/:id/send', async (req, res) => {
  const admin = await requireAdmin(req, res)
  if (!admin) return
  try {
    const { data: row, error } = await supabaseAdmin
      .from('outreach_prospects').select('*').eq('id', req.params.id).maybeSingle()
    if (error) throw error
    if (!row) return res.status(404).json({ error: 'Not found' })

    if (req.body?.test) {
      await resend.emails.send({
        from: OUTREACH_FROM,
        to: admin.email,
        replyTo: OUTREACH_REPLY_TO,
        subject: `[TEST] ${row.subject}`,
        text: row.body,
        html: outreachHtml(row.body),
      })
      return res.json({ ok: true, test: true, to: admin.email })
    }

    if (row.status === 'do_not_contact') return res.status(403).json({ error: 'Marked do not contact' })
    if (row.sent_at) {
      return res.status(409).json({ error: `Already sent on ${new Date(row.sent_at).toLocaleDateString('en-GB')}` })
    }
    if (row.status !== 'approved') return res.status(400).json({ error: 'Approve it first' })
    if (await isUnsubscribed(row.email)) {
      return res.status(403).json({ error: 'That address has unsubscribed from our emails' })
    }

    const sent = await resend.emails.send({
      from: OUTREACH_FROM,
      to: row.email,
      replyTo: OUTREACH_REPLY_TO,
      subject: row.subject,
      text: row.body,
      html: outreachHtml(row.body),
    })
    if (sent?.error) throw new Error(sent.error.message || 'Resend refused the email')

    const now = new Date().toISOString()
    const { data: updated, error: upErr } = await supabaseAdmin
      .from('outreach_prospects')
      .update({ status: 'sent', sent_at: now, updated_at: now, resend_id: sent?.data?.id || null })
      .eq('id', row.id)
      .select()
      .single()
    if (upErr) console.error('Outreach: sent but could not mark as sent:', row.id, upErr.message)
    console.log('Outreach sent:', row.org_name, '->', row.email)
    res.json({ ok: true, row: updated || { ...row, status: 'sent', sent_at: now } })
  } catch (err) {
    console.error('Outreach send error:', err.message)
    res.status(500).json({ error: 'Could not send it' })
  }
})
