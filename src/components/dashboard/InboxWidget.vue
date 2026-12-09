<template>
  <div class="inbox">
    <p v-if="error && !data" class="msg amber">{{ error }}</p>
    <p v-else-if="!data" class="msg muted">Loading…</p>
    <p v-else-if="data.connected === false" class="msg muted">{{ data.message }}</p>
    <template v-else>
      <div class="head">
        <p><span class="big">{{ data.unread }}</span> unread</p>
        <button type="button" class="link" :disabled="loading" @click="load(true)">{{ loading ? 'Checking…' : 'Check now' }}</button>
      </div>
      <ul class="list">
        <li v-for="m in data.messages" :key="m.uid">
          <button type="button" class="item no-drag" :class="{ unread: m.unread, on: open?.uid === m.uid }" @click="openMessage(m.uid)">
            <span class="dot" :aria-label="m.unread ? 'Unread' : undefined" />
            <span class="from ellipsis">{{ who(m.from) }}</span>
            <span class="time">{{ when(m.at) }}</span>
            <span class="subject ellipsis">{{ m.subject }}</span>
          </button>
        </li>
        <li v-if="!data.messages.length" class="msg muted">The inbox is empty.</li>
      </ul>
      <p v-if="error" class="msg amber small">Couldn’t refresh — showing the last list</p>
    </template>

    <Teleport to="body">
      <div v-if="panelOpen" class="mail-panel-wrap" :class="`theme-${theme}`" @keydown.esc="closePanel">
        <div class="backdrop" @click="closePanel" />
        <aside class="panel" role="dialog" aria-modal="true" aria-label="Email">
          <header class="p-head">
            <button type="button" class="btn" @click="closePanel">Close</button>
          </header>
          <p v-if="openError" class="msg amber">{{ openError }}</p>
          <p v-else-if="!open" class="msg muted">Opening…</p>
          <template v-else>
            <h2 class="p-subject">{{ open.subject }}</h2>
            <p class="p-meta">{{ who(open.from) }} <span class="muted">&lt;{{ open.from?.address }}&gt;</span></p>
            <p class="p-meta muted">{{ longWhen(open.at) }}<template v-if="open.attachments"> · {{ open.attachments }} attachment{{ open.attachments === 1 ? '' : 's' }} (open in webmail)</template></p>
            <p v-if="open.blockedImages" class="p-meta">
              {{ open.blockedImages }} remote image{{ open.blockedImages === 1 ? '' : 's' }} blocked.
              <button type="button" class="link" @click="openMessage(open.uid, true)">Show images</button>
            </p>
            <iframe v-if="open.html" class="body-frame" sandbox="allow-popups allow-popups-to-escape-sandbox" :srcdoc="frameDoc" title="Message" referrerpolicy="no-referrer" />
            <pre v-else class="body-text">{{ open.text }}</pre>

            <form class="reply" @submit.prevent="askConfirm">
              <label class="label" for="reply-box">Reply to {{ open.from?.address }}</label>
              <textarea id="reply-box" v-model="replyText" rows="7" :maxlength="MAX_REPLY" :disabled="sending" />
              <p class="count" :class="{ amber: replyText.length > MAX_REPLY * 0.9 }">{{ replyText.length.toLocaleString('en-GB') }} / {{ MAX_REPLY.toLocaleString('en-GB') }}</p>
              <p v-if="sendNote" class="msg" :class="{ amber: sendBad }">{{ sendNote }}</p>
              <div v-if="confirming" class="confirm">
                <p>Send this reply to <strong>{{ open.from?.address }}</strong>?</p>
                <button type="button" class="btn primary" :disabled="sending" @click="sendReply">{{ sending ? 'Sending…' : 'Yes, send' }}</button>
                <button type="button" class="btn" :disabled="sending" @click="confirming = false">Cancel</button>
              </div>
              <button v-else type="submit" class="btn primary" :disabled="!replyText.trim() || sending">Send reply…</button>
            </form>
          </template>
        </aside>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

/*
 * Admin-only inbox (server/mail.js). Polls every 5 minutes with the same
 * backoff as the rest of the dashboard; a hidden tab asks for nothing. The
 * message body is fetched when opened and shown in a sandboxed frame with no
 * scripts and remote images off until asked.
 */

type Addr = { name: string; address: string } | null
type Item = { uid: number; from: Addr; subject: string; at: string; unread: boolean }
type Inbox = { connected: boolean; message?: string; unread: number; messages: Item[] }
type Message = { uid: number; from: Addr; subject: string; at: string; text: string; html: string | null; blockedImages: number; attachments: number }

const props = defineProps<{ send: (method: string, path: string, body?: unknown) => Promise<Response>; theme: 'dark' | 'light' }>()

const MAX_REPLY = 10000
const POLL_MS = 5 * 60 * 1000
const MAX_WAIT_MS = 15 * 60 * 1000
const TZ = 'Europe/London'

const data = ref<Inbox | null>(null)
const error = ref('')
const loading = ref(false)
let failures = 0
let timer = 0
let lastAt = 0

const panelOpen = ref(false)
const open = ref<Message | null>(null)
const openError = ref('')
const replyText = ref('')
const confirming = ref(false)
const sending = ref(false)
const sendNote = ref('')
const sendBad = ref(false)

async function load(force = false) {
  if (loading.value || (document.hidden && !force)) return
  loading.value = true
  lastAt = Date.now()
  let retryAfter = 0
  try {
    const res = await props.send('GET', `/admin/api/mail/inbox${force ? '?refresh=1' : ''}`)
    retryAfter = Number(res.headers.get('Retry-After')) || 0
    const json = await res.json().catch(() => ({}))
    if (json.data) data.value = json.data
    error.value = json.error || (res.ok ? '' : `Failed (${res.status})`)
  } catch {
    error.value = 'Mail server not responding'
  } finally {
    loading.value = false
  }
  failures = error.value ? failures + 1 : 0
  plan(failures ? Math.min(MAX_WAIT_MS, Math.max(2 * 60 * 1000 * 2 ** (failures - 1) * (1 + 0.15 * Math.random()), retryAfter * 1000)) : POLL_MS)
}

function plan(ms: number) {
  clearTimeout(timer)
  if (document.hidden) return
  timer = window.setTimeout(() => load(), ms)
}

function onVisibility() {
  if (document.hidden) clearTimeout(timer)
  else if (Date.now() - lastAt > 60 * 1000) load()
  else plan(POLL_MS - (Date.now() - lastAt))
}

async function openMessage(uid: number, images = false) {
  panelOpen.value = true
  if (!images) { open.value = null; replyText.value = ''; confirming.value = false; sendNote.value = '' }
  openError.value = ''
  try {
    const res = await props.send('GET', `/admin/api/mail/message/${uid}${images ? '?images=1' : ''}`)
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || `Failed (${res.status})`)
    open.value = json.message // opening doesn't mark it read; replying does
  } catch (e) {
    openError.value = (e as Error).message
  }
}

function closePanel() {
  if (sending.value) return
  panelOpen.value = false
  open.value = null
  confirming.value = false
}

function askConfirm() {
  sendNote.value = ''
  if (!replyText.value.trim() || replyText.value.length > MAX_REPLY) return
  confirming.value = true
}

async function sendReply() {
  if (!open.value || sending.value) return
  sending.value = true
  sendBad.value = false
  try {
    const res = await props.send('POST', '/admin/api/mail/reply', { uid: open.value.uid, text: replyText.value })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || `Failed (${res.status})`)
    sendNote.value = json.sentSaved ? 'Sent, and filed in Sent.' : 'Sent. (It couldn’t be filed in Sent.)'
    replyText.value = ''
    load(true)
  } catch (e) {
    sendBad.value = true
    sendNote.value = (e as Error).message
  } finally {
    sending.value = false
    confirming.value = false
  }
}

const who = (a: Addr) => a?.name || a?.address || 'Unknown sender'
function when(iso: string) {
  const d = new Date(iso)
  const day = (x: Date) => x.toLocaleDateString('en-GB', { timeZone: TZ })
  return day(d) === day(new Date())
    ? d.toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short' })
}
const longWhen = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

// The frame's own rules: no scripts at all, and images only from the message
// itself unless "Show images" was pressed (the server strips them too).
const frameDoc = computed(() => {
  const imgs = open.value?.blockedImages === 0 && /<img[^>]+src="https?:/i.test(open.value?.html || '') ? 'https: data:' : 'data:'
  const dark = props.theme === 'dark'
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${imgs}; style-src 'unsafe-inline'">
<base target="_blank"><style>html{color-scheme:${dark ? 'dark' : 'light'}}body{font:15px/1.5 system-ui,sans-serif;margin:12px;background:${dark ? '#1f1b18' : '#fff'};color:${dark ? '#f5efe6' : '#2a211a'};word-wrap:break-word}img{max-width:100%;height:auto}a{color:${dark ? '#c4a882' : '#7c5c3b'}}</style>
</head><body>${open.value?.html || ''}</body></html>`
})

onMounted(() => { load(); document.addEventListener('visibilitychange', onVisibility) })
onUnmounted(() => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVisibility) })
</script>

<style scoped>
.inbox { display: flex; flex-direction: column; min-height: 0; }
.head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; font-size: 16px; }
.big { font-size: 32px; font-weight: 700; font-variant-numeric: tabular-nums; margin-right: 4px; }
.list { list-style: none; margin: 0; padding: 0; }
.item {
  display: grid; grid-template-columns: 14px 1fr auto; grid-template-rows: auto auto; column-gap: 6px;
  width: 100%; text-align: left; background: none; border: 0; border-top: 1px solid var(--line);
  padding: 7px 2px; color: var(--ink); font: inherit; cursor: pointer;
}
.item:hover, .item.on { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.dot { grid-row: 1 / 3; width: 8px; height: 8px; border-radius: 50%; margin-top: 7px; }
.item.unread .dot { background: var(--accent); }
.from { font-size: 15px; }
.item.unread .from, .item.unread .subject { font-weight: 700; }
.time { font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; }
.subject { grid-column: 2 / 4; font-size: 14px; color: var(--muted); }
.item.unread .subject { color: var(--ink); }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.msg { font-size: 15px; margin-top: 6px; }
.small { font-size: 13px; }
.muted { color: var(--muted); }
.amber { color: var(--amber); }
.link { background: none; border: 0; color: var(--accent); font: inherit; font-size: 14px; cursor: pointer; text-decoration: underline; padding: 0; }
.link:disabled { opacity: 0.6; cursor: default; }

/* ── side panel (teleported to <body>, so it carries its own colours) ── */
.mail-panel-wrap {
  --bg: #141210; --card: #1f1b18; --line: #2e2823; --ink: #f5efe6; --muted: #a89c8d; --accent: #c4a882; --amber: #f2b33d;
  position: fixed; inset: 0; z-index: 1000; font-family: inherit;
}
.mail-panel-wrap.theme-light { --bg: #faf7f4; --card: #ffffff; --line: #e8e0d6; --ink: #2a211a; --muted: #76695c; --accent: #7c5c3b; --amber: #a86400; }
.backdrop { position: absolute; inset: 0; background: rgb(0 0 0 / 0.45); }
.panel {
  position: absolute; top: 0; right: 0; bottom: 0; width: min(640px, 100vw); overflow-y: auto;
  background: var(--card); color: var(--ink); border-left: 1px solid var(--line); padding: 16px 20px 28px;
  box-shadow: -8px 0 24px rgb(0 0 0 / 0.3);
}
.p-head { display: flex; justify-content: flex-end; }
.p-subject { font-size: 20px; margin: 8px 0 6px; line-height: 1.3; }
.p-meta { font-size: 14px; margin: 2px 0; }
.body-frame { width: 100%; height: 46vh; border: 1px solid var(--line); border-radius: 8px; margin-top: 12px; background: var(--card); }
.body-text { white-space: pre-wrap; word-wrap: break-word; font: 15px/1.5 inherit; font-family: inherit; margin-top: 12px; padding: 12px; border: 1px solid var(--line); border-radius: 8px; max-height: 46vh; overflow-y: auto; }
.reply { margin-top: 16px; display: flex; flex-direction: column; gap: 6px; }
.label { font-size: 14px; color: var(--muted); }
textarea { width: 100%; box-sizing: border-box; font: inherit; font-size: 15px; background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 8px; padding: 10px; resize: vertical; }
.count { font-size: 12px; color: var(--muted); text-align: right; font-variant-numeric: tabular-nums; }
.confirm { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px; border: 1px solid var(--accent); border-radius: 8px; }
.confirm p { flex-basis: 100%; margin: 0 0 4px; font-size: 15px; }
.btn { font: inherit; font-size: 15px; padding: 7px 14px; border-radius: 8px; border: 1px solid var(--line); background: var(--card); color: var(--ink); cursor: pointer; align-self: flex-start; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: var(--bg); font-weight: 600; }
.btn:disabled { opacity: 0.55; cursor: default; }
</style>
