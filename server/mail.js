/*
 * mail.js — the dashboard's inbox widget (Fasthosts mailbox), ADMINS ONLY.
 *
 * Reads with IMAP (imapflow), sends with SMTP (nodemailer). Env vars, read
 * only here and never logged or sent to the browser:
 *   MAIL_USER, MAIL_PASSWORD
 *   MAIL_IMAP_HOST (default mail.livemail.co.uk, 993, TLS)
 *   MAIL_SMTP_HOST (default smtp.livemail.co.uk, 465, TLS)
 *   MAIL_IMAP_PORT / MAIL_SMTP_PORT only if Fasthosts ever changes them
 *
 * Every request opens a connection, does its work and closes it, within 15 s.
 * The first page of Inbox and of Sent (10 messages) is cached for 5 minutes;
 * a failure keeps the last list and waits 2 minutes. "Load more" pages (20 at
 * a time, by UID, newest first, no limit on how far back) and searches (from
 * or subject, max 50) are fetched on request and not cached.
 * Message bodies are fetched only when opened, never cached, never logged.
 * Sending (replies and new emails share one budget): max 10,000 characters,
 * max 10 sends an hour, max 5 recipients each checked on the server, no CC,
 * BCC or attachments. Every send is filed in Sent.
 */

const { ImapFlow } = require('imapflow')
const nodemailer = require('nodemailer')
const MailComposer = require('nodemailer/lib/mail-composer')
const { simpleParser } = require('mailparser')
const sanitizeHtml = require('sanitize-html')

const LIMIT_MS = 15000
const INBOX_MS = 5 * 60 * 1000
const FAIL_WAIT_MS = 2 * 60 * 1000
const FIRST_PAGE = 10
const MORE_PAGE = 20
const SEARCH_MAX = 50
const MAX_REPLY = 10000
const MAX_SUBJECT = 200
const MAX_RECIPIENTS = 5
const SENDS_PER_HOUR = 10
const MAX_MESSAGE_BYTES = 5 * 1024 * 1024
const FOLDERS = ['inbox', 'sent']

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

// One plain address: no names, no comments, no line breaks.
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/

/** "a@x.uk, b@y.uk" → { list } or { error }. 1–5 addresses, each checked. */
function parseRecipients(input) {
  if (typeof input !== 'string') return { error: 'Add an email address' }
  const parts = input.split(',').map((s) => s.trim()).filter(Boolean)
  if (!parts.length) return { error: 'Add an email address' }
  if (parts.length > MAX_RECIPIENTS) return { error: `Up to ${MAX_RECIPIENTS} addresses, separated by commas` }
  const bad = parts.filter((p) => p.length > 254 || !EMAIL_RE.test(p) || p.includes('..'))
  if (bad.length) return { error: `Not a valid email address: ${bad.slice(0, 3).join(', ')}` }
  const seen = new Set()
  return { list: parts.filter((p) => !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase())) }
}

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

  async function sentFolder(client) {
    const boxes = await client.list()
    return (boxes.find((b) => b.specialUse === '\\Sent') || boxes.find((b) => /^(INBOX[./])?Sent( Items| Messages)?$/i.test(b.path)) || {}).path || null
  }
  const pathOf = async (client, folder) => (folder === 'sent' ? sentFolder(client) : 'INBOX')

  // ─── Lists ──────────────────────────────────────────────────────────────────

  /**
   * Newest first. before = only UIDs below it ("Load more"); q = from or
   * subject contains it. UIDs only ever grow, so paging by UID stays right
   * when new mail arrives between pages.
   */
  async function listIn(client, folder, { before = 0, q = '', limit = FIRST_PAGE } = {}) {
    const path = await pathOf(client, folder)
    if (!path) return { messages: [], hasMore: false, noFolder: true }
    const lock = await client.getMailboxLock(path, { readOnly: true })
    try {
      if (!client.mailbox.exists || before === 1) return { messages: [], hasMore: false }
      const criteria = q ? { or: [{ from: q }, { subject: q }] } : { all: true }
      if (before) criteria.uid = `1:${before - 1}`
      const uids = ((await client.search(criteria, { uid: true })) || []).sort((a, b) => b - a)
      const page = uids.slice(0, limit)
      const messages = []
      if (page.length) {
        for await (const m of client.fetch(page.join(','), { uid: true, envelope: true, flags: true, internalDate: true }, { uid: true })) {
          messages.push({
            uid: m.uid,
            from: addr(m.envelope?.from?.[0]),
            to: (m.envelope?.to || []).slice(0, MAX_RECIPIENTS).map(addr),
            subject: m.envelope?.subject || '(no subject)',
            at: (m.envelope?.date || m.internalDate || new Date()).toISOString(),
            unread: !m.flags?.has('\\Seen'),
          })
        }
      }
      messages.sort((a, b) => b.uid - a.uid)
      return { messages, hasMore: uids.length > limit }
    } finally { lock.release() }
  }

  async function buildFirst(folder) {
    return withImap(async (client) => {
      const out = await listIn(client, folder)
      const unread = (await client.status('INBOX', { unseen: true })).unseen || 0
      return { connected: true, folder, unread, ...out }
    })
  }

  // The first page of each folder is cached; everything else is fetched on request.
  const caches = { inbox: { data: null, at: 0, failedAt: 0, error: '', pending: null }, sent: { data: null, at: 0, failedAt: 0, error: '', pending: null } }
  const clearCaches = () => { for (const c of Object.values(caches)) c.at = 0 }

  async function first(folder = 'inbox', { force = false } = {}) {
    if (!configured()) return { data: { connected: false, message: MSG.missing } }
    const c = caches[folder]
    const fresh = c.data && Date.now() - c.at < INBOX_MS
    const waiting = c.failedAt && Date.now() - c.failedAt < FAIL_WAIT_MS
    if ((fresh && !force) || (waiting && !force && c.data)) return { data: c.data, at: c.at, error: waiting ? c.error : '' }
    if (waiting && !force) return { error: c.error, retryAfter: Math.ceil((FAIL_WAIT_MS - (Date.now() - c.failedAt)) / 1000) }
    if (!c.pending) {
      c.pending = buildFirst(folder)
        .then((data) => { Object.assign(c, { data, at: Date.now(), failedAt: 0, error: '' }) })
        .catch((err) => { Object.assign(c, { failedAt: Date.now(), error: err.message || MSG.down }); console.error('[mail] list:', err.kind || 'down') })
        .finally(() => { c.pending = null })
    }
    await c.pending
    if (c.error) {
      // Login problems need Mark, not a retry: show them as the widget's message.
      if (c.error === MSG.login && !c.data) return { data: { connected: false, message: MSG.login } }
      return c.data ? { data: c.data, at: c.at, error: c.error } : { error: c.error, retryAfter: FAIL_WAIT_MS / 1000 }
    }
    return { data: c.data, at: c.at, error: '' }
  }

  /** Back-compatible name for the v1 page. */
  const inbox = (opts) => first('inbox', opts)

  /** "Load more" (before) or a search (q). Not cached. */
  async function more(folder, { before = 0, q = '' } = {}) {
    return withImap((client) => listIn(client, folder, q ? { q, limit: SEARCH_MAX } : { before, limit: MORE_PAGE }))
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

  async function message(uid, { images = false, folder = 'inbox' } = {}) {
    return withImap(async (client) => {
      const path = await pathOf(client, folder)
      if (!path) return null
      const lock = await client.getMailboxLock(path, { readOnly: true })
      try {
        const raw = await readRaw(client, uid)
        if (!raw) return null
        if (raw.tooBig) return { uid, folder, tooBig: true, text: 'This message is over 5 MB — open it in webmail.' }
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
          folder,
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

  /** Inbox only: put the \Seen flag back off. */
  async function markUnread(uid) {
    const found = await withImap(async (client) => {
      const lock = await client.getMailboxLock('INBOX')
      try {
        const meta = await client.fetchOne(String(uid), { uid: true }, { uid: true })
        if (!meta) return false
        await client.messageFlagsRemove(String(uid), ['\\Seen'], { uid: true })
        return true
      } finally { lock.release() }
    })
    clearCaches()
    return found
  }

  // ─── Sending (replies and new emails share one hourly budget) ───────────────

  const sendTimes = []
  function sendsLeft() {
    const hourAgo = Date.now() - 60 * 60 * 1000
    while (sendTimes.length && sendTimes[0] < hourAgo) sendTimes.shift()
    return SENDS_PER_HOUR - sendTimes.length
  }
  /** Take one send from the budget, or say no. Counted on attempt, so a stuck button can't loop. */
  function takeSend() {
    if (sendsLeft() <= 0) return { ok: false, status: 429, error: `Send limit reached (${SENDS_PER_HOUR} an hour, replies and new emails together) — try again later` }
    sendTimes.push(Date.now())
    return null
  }

  /** SMTP to `to` (plain addresses), then file `raw` in Sent. Returns sentSaved. */
  async function deliver(to, raw, after) {
    const transport = createTransport({
      host: smtpHost(),
      port: Number(env.MAIL_SMTP_PORT) || 465,
      secure: true,
      auth: { user: env.MAIL_USER, pass: env.MAIL_PASSWORD },
      connectionTimeout: LIMIT_MS, greetingTimeout: LIMIT_MS, socketTimeout: LIMIT_MS,
      logger: false, debug: false,
    })
    try {
      await withLimit(transport.sendMail({ envelope: { from: env.MAIL_USER, to }, raw }), () => transport.close())
    } catch (err) {
      throw new MailError(kindOf(err))
    } finally { transport.close() }

    // The email has gone even if filing it fails, so report that rather than an error.
    let sentSaved = false
    try {
      await withImap(async (client) => {
        const sent = await sentFolder(client)
        if (sent) { await client.append(sent, raw, ['\\Seen']); sentSaved = true }
        if (after) await after(client)
      })
    } catch (err) { console.error('[mail] after send:', err.kind || 'down') }
    clearCaches()
    return sentSaved
  }

  /**
   * Reply to INBOX message `uid` with plain `text`. The recipient, subject and
   * threading come from the original on the server. Returns { ok, sentSaved }.
   */
  async function reply(uid, text) {
    if (!configured()) throw new MailError('missing')
    const no = takeSend()
    if (no) return no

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

    const sentSaved = await deliver([to.address], raw, async (client) => {
      const lock = await client.getMailboxLock('INBOX')
      try { await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true }) } finally { lock.release() }
    })
    return { ok: true, sentSaved }
  }

  /** A new email to 1–5 addresses (already checked by parseRecipients). */
  async function compose(to, subject, text) {
    if (!configured()) throw new MailError('missing')
    const no = takeSend()
    if (no) return no
    const raw = await new MailComposer({ from: env.MAIL_USER, to, subject, text, date: new Date() }).compile().build()
    return { ok: true, sentSaved: await deliver(to, raw) }
  }

  return { inbox, first, more, message, markUnread, reply, compose, sendsLeft }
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
  const uidOf = (v) => (/^\d{1,10}$/.test(String(v)) && Number(v) > 0 ? Number(v) : null)
  const folderOf = (v) => (v === undefined || v === '' ? 'inbox' : FOLDERS.includes(v) ? v : null)
  const textOf = (v) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n') : '')
  const tooLong = (res) => res.status(413).json({ error: `Emails are limited to ${MAX_REPLY.toLocaleString('en-GB')} characters` })

  const sendList = async (req, res, folder, force) => {
    const out = await mail.first(folder, { force })
    if (out.retryAfter) res.set('Retry-After', String(out.retryAfter))
    res.status(out.data ? 200 : 503).json(out)
  }

  // v1 route, kept so a page still open from before the deploy keeps working.
  app.get('/admin/api/mail/inbox', async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    try { await sendList(req, res, 'inbox', req.query.refresh === '1') } catch (err) { fail(res, err) }
  })

  // ?folder=inbox|sent  first page (cached) · &before=UID  next 20 · &q=text  search (max 50)
  app.get('/admin/api/mail/list', async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    const folder = folderOf(req.query.folder)
    if (!folder) return res.status(400).json({ error: 'Unknown folder' })
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
    if (q && (q.length > 100 || /[\u0000-\u001f\u007f"\\]/.test(q))) return res.status(400).json({ error: 'Search for up to 100 characters, without quotes' })
    const before = req.query.before === undefined ? 0 : uidOf(req.query.before)
    if (before === null) return res.status(400).json({ error: 'Bad message id' })
    try {
      if (!q && !before) return await sendList(req, res, folder, req.query.refresh === '1')
      res.json({ data: { connected: true, folder, ...(await mail.more(folder, { before, q })) } })
    } catch (err) { fail(res, err) }
  })

  app.get('/admin/api/mail/message/:uid', async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    const uid = uidOf(req.params.uid)
    const folder = folderOf(req.query.folder)
    if (!uid || !folder) return res.status(400).json({ error: 'Bad message id' })
    try {
      const m = await mail.message(uid, { images: req.query.images === '1', folder })
      if (!m) return res.status(404).json({ error: 'That message is no longer there' })
      res.json({ message: m })
    } catch (err) { fail(res, err) }
  })

  app.post('/admin/api/mail/unread', async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    const uid = uidOf(req.body?.uid)
    if (!uid) return res.status(400).json({ error: 'Bad message id' })
    try {
      if (!(await mail.markUnread(uid))) return res.status(404).json({ error: 'That message is no longer in the inbox' })
      res.json({ ok: true })
    } catch (err) { fail(res, err) }
  })

  app.post('/admin/api/mail/reply', async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    const uid = uidOf(req.body?.uid)
    const text = textOf(req.body?.text)
    if (!uid) return res.status(400).json({ error: 'Bad message id' })
    if (!text.trim()) return res.status(400).json({ error: 'Write a reply first' })
    if (text.length > MAX_REPLY) return tooLong(res)
    try {
      const out = await mail.reply(uid, text)
      if (!out.ok) return res.status(out.status).json({ error: out.error })
      res.json({ ok: true, sentSaved: out.sentSaved, sendsLeft: mail.sendsLeft() })
    } catch (err) { fail(res, err) }
  })

  app.post('/admin/api/mail/send', async (req, res) => {
    if (!(await requireAdmin(req, res))) return
    const to = parseRecipients(req.body?.to)
    if (to.error) return res.status(400).json({ error: to.error })
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.replace(/[\r\n]+/g, ' ').trim() : ''
    if (!subject) return res.status(400).json({ error: 'Add a subject' })
    if (subject.length > MAX_SUBJECT) return res.status(400).json({ error: `Subjects are limited to ${MAX_SUBJECT} characters` })
    const text = textOf(req.body?.text)
    if (!text.trim()) return res.status(400).json({ error: 'Write the email first' })
    if (text.length > MAX_REPLY) return tooLong(res)
    try {
      const out = await mail.compose(to.list, subject, text)
      if (!out.ok) return res.status(out.status).json({ error: out.error })
      res.json({ ok: true, sentSaved: out.sentSaved, sendsLeft: mail.sendsLeft() })
    } catch (err) { fail(res, err) }
  })
}

module.exports = { makeMail, mountMail, parseRecipients, MAX_REPLY, MAX_RECIPIENTS, SENDS_PER_HOUR, MSG }
