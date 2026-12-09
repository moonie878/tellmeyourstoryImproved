/*
 * mail.js — the dashboard's inbox widget (Fasthosts mailbox), ADMINS ONLY.
 *
 * Reads with IMAP (imapflow), replies with SMTP (nodemailer). Env vars, read
 * only here and never logged or sent to the browser:
 *   MAIL_USER, MAIL_PASSWORD
 *   MAIL_IMAP_HOST (default mail.livemail.co.uk, 993, TLS)
 *   MAIL_SMTP_HOST (default smtp.livemail.co.uk, 465, TLS)
 *   MAIL_IMAP_PORT / MAIL_SMTP_PORT only if Fasthosts ever changes them
 *
 * Every request opens a connection, does its work and closes it, within 15 s.
 * The inbox list is cached for 5 minutes (one IMAP login per 5 minutes however
 * many tabs are open); a failure keeps the last list and waits 2 minutes.
 * Message bodies are fetched only when opened, never cached, never logged.
 * Replies: max 10,000 characters, max 10 sends an hour, recipient taken from
 * the original message (never from the browser), no attachments.
 */

const { ImapFlow } = require('imapflow')
const nodemailer = require('nodemailer')
const MailComposer = require('nodemailer/lib/mail-composer')
const { simpleParser } = require('mailparser')
const sanitizeHtml = require('sanitize-html')

const LIMIT_MS = 15000
const INBOX_MS = 5 * 60 * 1000
const FAIL_WAIT_MS = 2 * 60 * 1000
const LIST_SIZE = 10
const MAX_REPLY = 10000
const SENDS_PER_HOUR = 10
const MAX_MESSAGE_BYTES = 5 * 1024 * 1024

const MSG = {
  missing: 'Not connected — add MAIL_* on Render',
  login: 'Login failed — check MAIL_PASSWORD',
  down: 'Mail server not responding',
}

class MailError extends Error {
  constructor(kind) { super(MSG[kind]); this.kind = kind }
}

/** Sort an error into one of the three messages, without logging details. */
function kindOf(err) {
  if (err instanceof MailError) return err.kind
  const code = String(err?.code || err?.responseCode || '')
  if (err?.authenticationFailed || code === 'EAUTH' || code === '535' || /AUTHENTICATIONFAILED|Invalid credentials|authentication failed/i.test(String(err?.responseText || err?.response || ''))) return 'login'
  return 'down'
}

function withLimit(promise, onTimeout) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, no) => { timer = setTimeout(() => { onTimeout?.(); no(new MailError('down')) }, LIMIT_MS) }),
  ]).finally(() => clearTimeout(timer))
}

const addr = (a) => (a ? { name: a.name || '', address: a.address || '' } : null)

function makeMail({ env = process.env, Imap = ImapFlow, createTransport = nodemailer.createTransport } = {}) {
  const configured = () => Boolean(env.MAIL_USER && env.MAIL_PASSWORD)
  const imapHost = () => env.MAIL_IMAP_HOST || 'mail.livemail.co.uk'
  const smtpHost = () => env.MAIL_SMTP_HOST || 'smtp.livemail.co.uk'

  /** Connect, run fn(client), always close. 15 s for the whole thing. */
  async function withImap(fn) {
    if (!configured()) throw new MailError('missing')
    const client = new Imap({
      host: imapHost(),
      port: Number(env.MAIL_IMAP_PORT) || 993,
      secure: true,
      auth: { user: env.MAIL_USER, pass: env.MAIL_PASSWORD },
      logger: false, // never log the conversation (it holds addresses and bodies)
      connectionTimeout: LIMIT_MS,
      greetingTimeout: LIMIT_MS,
      socketTimeout: LIMIT_MS,
      disableAutoIdle: true,
    })
    client.on('error', () => {}) // a dropped socket must not crash the server
    const work = (async () => {
      await client.connect()
      try { return await fn(client) } finally { await client.logout().catch(() => client.close()) }
    })()
    try {
      return await withLimit(work, () => client.close())
    } catch (err) {
      work.catch(() => {})
      throw new MailError(kindOf(err))
    }
  }

  // ─── Inbox list (cached) ────────────────────────────────────────────────────

  let cache = null // { data, at }
  let failedAt = 0
  let lastError = ''
  let pending = null

  async function buildInbox() {
    return withImap(async (client) => {
      const lock = await client.getMailboxLock('INBOX', { readOnly: true })
      try {
        const total = client.mailbox.exists || 0
        const st = await client.status('INBOX', { unseen: true })
        const messages = []
        if (total > 0) {
          const from = Math.max(1, total - LIST_SIZE + 1)
          for await (const m of client.fetch(`${from}:*`, { uid: true, envelope: true, flags: true, internalDate: true })) {
            messages.push({
              uid: m.uid,
              from: addr(m.envelope?.from?.[0]),
              subject: m.envelope?.subject || '(no subject)',
              at: (m.envelope?.date || m.internalDate || new Date()).toISOString(),
              unread: !m.flags?.has('\\Seen'),
            })
          }
        }
        messages.sort((a, b) => b.uid - a.uid)
        return { connected: true, unread: st.unseen || 0, total, messages: messages.slice(0, LIST_SIZE) }
      } finally { lock.release() }
    })
  }

  /** The cached list; force = after a reply or a manual refresh. */
  async function inbox({ force = false } = {}) {
    if (!configured()) return { data: { connected: false, message: MSG.missing } }
    const fresh = cache && Date.now() - cache.at < INBOX_MS
    const waiting = failedAt && Date.now() - failedAt < FAIL_WAIT_MS
    if ((fresh && !force) || (waiting && !force && cache)) {
      return { data: cache.data, at: cache.at, error: waiting ? lastError : '' }
    }
    if (waiting && !force) return { error: lastError, retryAfter: Math.ceil((FAIL_WAIT_MS - (Date.now() - failedAt)) / 1000) }
    if (!pending) {
      pending = buildInbox()
        .then((data) => { cache = { data, at: Date.now() }; failedAt = 0; lastError = '' })
        .catch((err) => { failedAt = Date.now(); lastError = err.message || MSG.down; console.error('[mail] inbox:', err.kind || 'down') })
        .finally(() => { pending = null })
    }
    await pending
    if (lastError) {
      // Login problems need Mark, not a retry: show them as the widget's message.
      if (lastError === MSG.login && !cache) return { data: { connected: false, message: MSG.login } }
      return cache ? { data: cache.data, at: cache.at, error: lastError } : { error: lastError, retryAfter: FAIL_WAIT_MS / 1000 }
    }
    return { data: cache.data, at: cache.at, error: '' }
  }

  // ─── One message (never cached) ─────────────────────────────────────────────

  async function readRaw(client, uid) {
    const meta = await client.fetchOne(String(uid), { uid: true, size: true }, { uid: true })
    if (!meta) return null
    if (meta.size > MAX_MESSAGE_BYTES) return { tooBig: true }
    // `source` uses BODY.PEEK[], so opening a message doesn't mark it read.
    const m = await client.fetchOne(String(uid), { uid: true, source: true, flags: true }, { uid: true })
    return m ? { source: m.source, unread: !m.flags?.has('\\Seen') } : null
  }

  async function message(uid, { images = false } = {}) {
    return withImap(async (client) => {
      const lock = await client.getMailboxLock('INBOX', { readOnly: true })
      try {
        const raw = await readRaw(client, uid)
        if (!raw) return null
        if (raw.tooBig) return { uid, tooBig: true, text: 'This message is over 5 MB — open it in webmail.' }
        const p = await simpleParser(raw.source, { skipImageLinks: true, skipTextToHtml: true })
        let html = null
        let blockedImages = 0
        if (p.html) {
          html = sanitizeHtml(p.html, {
            allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'center', 'font', 'span']),
            allowedAttributes: { a: ['href', 'title', 'target', 'rel'], img: ['src', 'alt', 'width', 'height'], '*': ['style', 'align'] },
            allowedSchemes: ['https', 'http', 'mailto'],
            allowedSchemesByTag: { img: images ? ['https', 'http', 'data'] : ['data'] },
            transformTags: {
              a: (tag, attribs) => ({ tagName: 'a', attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer nofollow' } }),
              img: (tag, attribs) => {
                if (!images && /^https?:/i.test(attribs.src || '')) { blockedImages++; return { tagName: 'span', attribs: {}, text: '' } }
                return { tagName: 'img', attribs }
              },
            },
          })
          // CSS can fetch images too (background: url(...)): drop those styles
          // unless images were asked for. The page's frame blocks them as well.
          if (!images) html = html.replace(/\sstyle="[^"]*url\([^"]*"/gi, () => { blockedImages++; return '' })
        }
        return {
          uid,
          from: addr(p.from?.value?.[0]),
          to: (p.to?.value || []).map(addr),
          subject: p.subject || '(no subject)',
          at: (p.date || new Date()).toISOString(),
          unread: raw.unread,
          text: p.text || '',
          html,
          blockedImages,
          attachments: (p.attachments || []).length, // count only; v1 doesn't open them
        }
      } finally { lock.release() }
    })
  }

  // ─── Reply ──────────────────────────────────────────────────────────────────

  const sendTimes = []
  function sendsLeft() {
    const hourAgo = Date.now() - 60 * 60 * 1000
    while (sendTimes.length && sendTimes[0] < hourAgo) sendTimes.shift()
    return SENDS_PER_HOUR - sendTimes.length
  }

  async function sentFolder(client) {
    const boxes = await client.list()
    return (boxes.find((b) => b.specialUse === '\\Sent') || boxes.find((b) => /^(INBOX[./])?Sent( Items| Messages)?$/i.test(b.path)) || {}).path || null
  }

  /**
   * Reply to INBOX message `uid` with plain `text`. The recipient, subject and
   * threading come from the original on the server. Returns { ok, sentSaved }.
   */
  async function reply(uid, text) {
    if (!configured()) throw new MailError('missing')
    if (sendsLeft() <= 0) return { ok: false, status: 429, error: `Reply limit reached (${SENDS_PER_HOUR} an hour) — try again later` }
    sendTimes.push(Date.now()) // counted on attempt, so a stuck button can't loop

    // 1. Read the original (headers only matter) and build the reply.
    const original = await withImap(async (client) => {
      const lock = await client.getMailboxLock('INBOX', { readOnly: true })
      try {
        const raw = await readRaw(client, uid)
        if (!raw || raw.tooBig) return raw
        return simpleParser(raw.source, { skipHtmlToText: true, skipImageLinks: true, skipTextToHtml: true })
      } finally { lock.release() }
    })
    if (!original) return { ok: false, status: 404, error: 'That message is no longer in the inbox' }
    if (original.tooBig) return { ok: false, status: 413, error: 'That message is too big to reply to here — use webmail' }

    const to = original.replyTo?.value?.[0] || original.from?.value?.[0]
    if (!to?.address) return { ok: false, status: 422, error: 'That message has no address to reply to' }
    const subject = /^re:/i.test(original.subject || '') ? original.subject : `Re: ${original.subject || ''}`.trim()
    const refs = [].concat(original.references || []).filter(Boolean)
    if (original.messageId) refs.push(original.messageId)

    const raw = await new MailComposer({
      from: env.MAIL_USER,
      to: to.name ? { name: to.name, address: to.address } : to.address,
      subject,
      text,
      inReplyTo: original.messageId || undefined,
      references: refs.length ? refs.join(' ') : undefined,
      date: new Date(),
    }).compile().build()

    // 2. Send over SMTP.
    const transport = createTransport({
      host: smtpHost(),
      port: Number(env.MAIL_SMTP_PORT) || 465,
      secure: true,
      auth: { user: env.MAIL_USER, pass: env.MAIL_PASSWORD },
      connectionTimeout: LIMIT_MS, greetingTimeout: LIMIT_MS, socketTimeout: LIMIT_MS,
      logger: false, debug: false,
    })
    try {
      await withLimit(transport.sendMail({ envelope: { from: env.MAIL_USER, to: [to.address] }, raw }), () => transport.close())
    } catch (err) {
      throw new MailError(kindOf(err))
    } finally { transport.close() }

    // 3. File it in Sent and mark the original read. The reply has gone even
    //    if this part fails, so report that rather than an error.
    let sentSaved = false
    try {
      await withImap(async (client) => {
        const sent = await sentFolder(client)
        if (sent) { await client.append(sent, raw, ['\\Seen']); sentSaved = true }
        const lock = await client.getMailboxLock('INBOX')
        try { await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true }) } finally { lock.release() }
      })
    } catch (err) { console.error('[mail] after send:', err.kind || 'down') }
    cache = null // the list changes (read state)
    return { ok: true, sentSaved }
  }

  return { inbox, message, reply, sendsLeft }
}

/** Routes under /admin/api/mail, admins only (requireAdmin from server.js). */
function mountMail(app, { requireAdmin, mail = makeMail() }) {
  const fail = (res, err) => {
    const kind = err instanceof MailError ? err.kind : kindOf(err)
    if (!(err instanceof MailError)) console.error('[mail] error:', kind)
    if (kind === 'down') res.set('Retry-After', '120')
    res.status(kind === 'missing' ? 200 : 502).json(kind === 'missing'
      ? { data: { connected: false, message: MSG.missing } }
      : { error: MSG[kind], kind })
  }
  const uidOf = (v) => (/^\d{1,10}$/.test(String(v)) ? Number(v) : null)

  app.get('/admin/api/mail/inbox', async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    try {
      const out = await mail.inbox({ force: req.query.refresh === '1' })
      if (out.retryAfter) res.set('Retry-After', String(out.retryAfter))
      res.status(out.data ? 200 : 503).json(out)
    } catch (err) { fail(res, err) }
  })

  app.get('/admin/api/mail/message/:uid', async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    const uid = uidOf(req.params.uid)
    if (!uid) return res.status(400).json({ error: 'Bad message id' })
    try {
      const m = await mail.message(uid, { images: req.query.images === '1' })
      if (!m) return res.status(404).json({ error: 'That message is no longer in the inbox' })
      res.json({ message: m })
    } catch (err) { fail(res, err) }
  })

  app.post('/admin/api/mail/reply', async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    const uid = uidOf(req.body?.uid)
    const text = typeof req.body?.text === 'string' ? req.body.text.replace(/\r\n/g, '\n') : ''
    if (!uid) return res.status(400).json({ error: 'Bad message id' })
    if (!text.trim()) return res.status(400).json({ error: 'Write a reply first' })
    if (text.length > MAX_REPLY) return res.status(413).json({ error: `Replies are limited to ${MAX_REPLY.toLocaleString('en-GB')} characters` })
    try {
      const out = await mail.reply(uid, text)
      if (!out.ok) return res.status(out.status).json({ error: out.error })
      res.json({ ok: true, sentSaved: out.sentSaved, sendsLeft: mail.sendsLeft() })
    } catch (err) { fail(res, err) }
  })
}

module.exports = { makeMail, mountMail, MAX_REPLY, SENDS_PER_HOUR, MSG }
