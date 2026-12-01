<template>
  <div class="min-h-screen bg-[#FAF9F7]">

    <!-- Header -->
    <header class="border-b border-stone-200/80 bg-white">
      <div class="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <div class="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p class="text-[11px] font-medium uppercase tracking-[0.22em] text-[#9C7C5C]">
              Admin · <router-link to="/admin/crm" class="underline hover:no-underline">People</router-link>
            </p>
            <h1 class="mt-2 font-display text-2xl font-bold tracking-[-0.02em] text-stone-900 sm:text-3xl">Outreach</h1>
            <p class="mt-2 max-w-md text-sm leading-relaxed text-stone-500">
              Charities, writers and press to tell about the site. Read each email, edit it, approve it, then send it — one at a time.
            </p>
          </div>
          <div class="flex flex-wrap items-end gap-5 sm:gap-7">
            <div v-for="t in tiles" :key="t.label">
              <p class="font-display text-2xl font-bold" :class="t.accent ? 'text-[#7C5C3B]' : 'text-stone-900'">{{ t.value }}</p>
              <p class="mt-0.5 text-[11px] uppercase tracking-wider text-stone-400">{{ t.label }}</p>
            </div>
            <button
              type="button"
              class="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50"
              @click="showImport = !showImport"
            >
              {{ showImport ? 'Close import' : 'Import a batch' }}
            </button>
          </div>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">

      <!-- Import -->
      <section v-if="showImport" class="mb-6 rounded-2xl border border-stone-200 bg-white p-5">
        <h2 class="text-sm font-semibold text-stone-900">Import a research batch</h2>
        <p class="mt-1 text-sm text-stone-500">
          Paste the JSON array of drafts. Everything arrives as a draft — nothing is sent. Addresses already in the list are skipped.
        </p>
        <div class="mt-4 grid gap-3 sm:grid-cols-[1fr_14rem]">
          <textarea
            v-model="importText"
            rows="6"
            class="w-full rounded-xl border border-stone-300 p-3 font-mono text-xs text-stone-800 focus:border-[#7C5C3B] focus:outline-none"
            placeholder='[{"org_name": "...", "email": "...", "subject": "...", "body": "...", ...}]'
          />
          <div class="flex flex-col gap-3">
            <label class="text-xs font-medium text-stone-600">
              Batch name
              <input v-model="importBatch" class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
            </label>
            <button
              type="button"
              class="rounded-full bg-[#7C5C3B] px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
              :disabled="importing || !importText.trim()"
              @click="runImport"
            >
              {{ importing ? 'Importing…' : 'Import as drafts' }}
            </button>
          </div>
        </div>
        <p v-if="importResult" class="mt-3 text-sm" :class="importOk ? 'text-green-700' : 'text-red-700'">{{ importResult }}</p>
      </section>

      <!-- Loading / errors -->
      <div v-if="loading" class="rounded-2xl border border-stone-200 bg-white px-5 py-4 text-sm text-stone-600">Loading outreach…</div>
      <div v-else-if="loadError" class="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-semibold text-stone-900">{{ loadError }}</div>

      <div v-else class="grid gap-6 lg:grid-cols-[22rem_1fr]">

        <!-- List -->
        <aside>
          <div class="flex flex-wrap gap-2">
            <button
              v-for="s in statusTabs"
              :key="s.id"
              type="button"
              class="rounded-full border px-3 py-1.5 text-xs font-medium transition"
              :class="statusFilter === s.id ? 'border-[#7C5C3B] bg-[#7C5C3B] text-white' : 'border-stone-300 bg-white text-stone-700 hover:border-[#7C5C3B]'"
              @click="statusFilter = s.id"
            >
              {{ s.label }} <span class="opacity-70">{{ s.count }}</span>
            </button>
          </div>
          <select v-model="categoryFilter" class="mt-3 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm">
            <option value="">All categories</option>
            <option v-for="c in CATEGORY_LABELS" :key="c.id" :value="c.id">{{ c.label }}</option>
          </select>

          <ul class="mt-4 space-y-2">
            <li v-for="r in filtered" :key="r.id">
              <button
                type="button"
                class="w-full rounded-2xl border bg-white p-4 text-left transition"
                :class="selected?.id === r.id ? 'border-[#7C5C3B] shadow-sm' : 'border-stone-200 hover:border-stone-400'"
                @click="select(r)"
              >
                <div class="flex items-start justify-between gap-3">
                  <p class="text-sm font-semibold text-stone-900">{{ r.org_name }}</p>
                  <span class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider" :class="statusClass(r.status)">
                    {{ statusLabel(r.status) }}
                  </span>
                </div>
                <p class="mt-1 text-xs text-stone-500">{{ categoryLabel(r.category) }} · {{ r.email }}</p>
                <p v-if="!r.email_verified" class="mt-1 text-[11px] font-medium text-amber-700">Address not re-checked — verify before sending</p>
              </button>
            </li>
            <li v-if="!filtered.length" class="rounded-2xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-500">
              Nothing here.
            </li>
          </ul>
        </aside>

        <!-- Editor -->
        <section v-if="selected && draft" class="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 class="font-display text-xl font-bold text-stone-900">{{ selected.org_name }}</h2>
              <p class="mt-1 text-sm text-stone-500">
                {{ categoryLabel(selected.category) }}
                <template v-if="selected.website"> · <a :href="selected.website" target="_blank" rel="noopener noreferrer" class="underline">website</a></template>
                <template v-if="selected.batch"> · batch {{ selected.batch }}</template>
              </p>
            </div>
            <span class="rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wider" :class="statusClass(selected.status)">
              {{ statusLabel(selected.status) }}<template v-if="selected.sent_at"> {{ formatDate(selected.sent_at) }}</template>
            </span>
          </div>

          <!-- Why and where from -->
          <div class="mt-5 grid gap-3 rounded-xl bg-[#FAF7F4] p-4 text-sm text-stone-700 sm:grid-cols-2">
            <div>
              <p class="text-[11px] font-semibold uppercase tracking-wider text-[#86664A]">Why they fit</p>
              <p class="mt-1 leading-relaxed">{{ selected.why_fit || '—' }}</p>
            </div>
            <div>
              <p class="text-[11px] font-semibold uppercase tracking-wider text-[#86664A]">Address published at</p>
              <a :href="selected.source_url" target="_blank" rel="noopener noreferrer" class="mt-1 block break-all text-[#7C5C3B] underline">{{ selected.source_url }}</a>
              <p class="mt-1 text-xs" :class="selected.email_verified ? 'text-green-700' : 'text-amber-700'">
                {{ selected.email_verified ? 'Address seen on that page during research' : 'Not re-checked — open the page and confirm the address before sending' }}
              </p>
              <p class="mt-2 text-[11px] font-semibold uppercase tracking-wider text-[#86664A]">Offer · page</p>
              <p class="mt-1">{{ selected.offer || '—' }} · <a v-if="selected.pitch_page" :href="selected.pitch_page" target="_blank" rel="noopener noreferrer" class="underline">{{ selected.pitch_page }}</a></p>
            </div>
          </div>

          <!-- Email -->
          <div class="mt-5 space-y-3">
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="text-xs font-medium text-stone-600">
                To
                <input v-model="draft.email" :disabled="locked" class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50" />
              </label>
              <label class="text-xs font-medium text-stone-600">
                Contact name
                <input v-model="draft.contact_name" class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
              </label>
            </div>
            <label class="block text-xs font-medium text-stone-600">
              Subject
              <input v-model="draft.subject" :disabled="locked" class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50" />
            </label>
            <label class="block text-xs font-medium text-stone-600">
              Email ({{ wordCount }} words)
              <textarea
                v-model="draft.body"
                :disabled="locked"
                rows="16"
                class="mt-1 w-full rounded-xl border border-stone-300 p-3 text-sm leading-relaxed text-stone-800 disabled:bg-stone-50"
              />
            </label>
            <label class="block text-xs font-medium text-stone-600">
              Notes (only you see these)
              <textarea v-model="draft.notes" rows="2" class="mt-1 w-full rounded-xl border border-stone-300 p-3 text-sm" />
            </label>
          </div>

          <!-- Actions -->
          <div class="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" class="btn-outline" :disabled="busy || !dirty" @click="save()">Save</button>
            <button type="button" class="btn-outline" :disabled="busy" @click="sendTest">Send test to me</button>
            <button
              v-if="selected.status === 'draft'"
              type="button"
              class="btn-outline border-[#7C5C3B] text-[#7C5C3B]"
              :disabled="busy"
              @click="save({ status: 'approved' })"
            >
              Approve
            </button>
            <button
              v-if="selected.status === 'approved'"
              type="button"
              class="rounded-full bg-[#7C5C3B] px-5 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
              :disabled="busy || dirty"
              :title="dirty ? 'Save your changes first' : ''"
              @click="sendReal"
            >
              Send to {{ selected.email }}
            </button>

            <span class="mx-1 h-6 w-px bg-stone-200" aria-hidden="true" />
            <label class="text-xs text-stone-600">
              Mark as
              <select
                class="ml-1 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs"
                :value="''"
                :disabled="busy"
                @change="markAs(($event.target as HTMLSelectElement).value); ($event.target as HTMLSelectElement).value = ''"
              >
                <option value="" disabled>choose…</option>
                <option v-if="selected.status !== 'draft' && !selected.sent_at" value="draft">Back to draft</option>
                <option v-if="selected.sent_at" value="replied">Replied</option>
                <option v-if="selected.sent_at" value="declined">Declined</option>
                <option value="do_not_contact">Do not contact</option>
              </select>
            </label>
          </div>
          <p v-if="actionMsg" class="mt-3 text-sm" :class="actionOk ? 'text-green-700' : 'text-red-700'">{{ actionMsg }}</p>
        </section>

        <section v-else class="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-stone-500">
          Pick someone on the left to read their email.
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from '../lib/supabase'

const API_BASE = import.meta.env.VITE_API_BASE_URL as string

interface Prospect {
  id: string
  org_name: string
  category: string
  contact_name: string | null
  email: string
  website: string | null
  source_url: string
  email_verified: boolean
  why_fit: string | null
  pitch_page: string | null
  offer: string | null
  subject: string
  body: string
  status: string
  notes: string | null
  batch: string | null
  sent_at: string | null
}

const CATEGORY_LABELS = [
  { id: 'dementia_care', label: 'Dementia & care' },
  { id: 'bereavement', label: 'Bereavement & funerals' },
  { id: 'gift_guides', label: 'Gift guides' },
  { id: 'local_press', label: 'Press & podcasts' },
  { id: 'other', label: 'Other' },
]
const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  approved: 'Approved',
  sent: 'Sent',
  replied: 'Replied',
  declined: 'Declined',
  do_not_contact: 'Do not contact',
}

const rows = ref<Prospect[]>([])
const loading = ref(true)
const loadError = ref('')
const statusFilter = ref('draft')
const categoryFilter = ref('')
const selected = ref<Prospect | null>(null)
const draft = ref<{ email: string; contact_name: string; subject: string; body: string; notes: string } | null>(null)
const busy = ref(false)
const actionMsg = ref('')
const actionOk = ref(false)

const showImport = ref(false)
const importText = ref('')
const importBatch = ref('')
const importing = ref(false)
const importResult = ref('')
const importOk = ref(false)

const count = (s: string) => rows.value.filter((r) => r.status === s).length
const tiles = computed(() => [
  { label: 'To review', value: count('draft') },
  { label: 'Ready to send', value: count('approved'), accent: true },
  { label: 'Sent', value: count('sent') + count('replied') + count('declined') },
  { label: 'Replied', value: count('replied') },
])
const statusTabs = computed(() => [
  ...['draft', 'approved', 'sent', 'replied', 'declined', 'do_not_contact'].map((id) => ({ id, label: STATUS_LABELS[id], count: count(id) })),
  { id: '', label: 'All', count: rows.value.length },
])
const filtered = computed(() =>
  rows.value.filter((r) => (!statusFilter.value || r.status === statusFilter.value) && (!categoryFilter.value || r.category === categoryFilter.value)),
)

const locked = computed(() => !!selected.value?.sent_at)
const dirty = computed(() => {
  if (!selected.value || !draft.value) return false
  const s = selected.value
  const d = draft.value
  return d.email !== s.email || d.contact_name !== (s.contact_name || '') || d.subject !== s.subject || d.body !== s.body || d.notes !== (s.notes || '')
})
const wordCount = computed(() => (draft.value?.body.trim().split(/\s+/).filter(Boolean).length ?? 0))

function categoryLabel(id: string) {
  return CATEGORY_LABELS.find((c) => c.id === id)?.label || id
}
function statusLabel(id: string) {
  return STATUS_LABELS[id] || id
}
function statusClass(id: string) {
  return {
    draft: 'bg-stone-100 text-stone-600',
    approved: 'bg-amber-100 text-amber-800',
    sent: 'bg-blue-100 text-blue-800',
    replied: 'bg-green-100 text-green-800',
    declined: 'bg-stone-200 text-stone-600',
    do_not_contact: 'bg-red-100 text-red-800',
  }[id] || 'bg-stone-100 text-stone-600'
}
function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

async function authHeaders() {
  const { data: { session } } = await supabase.auth.getSession()
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }
}

async function api(path: string, body?: unknown) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: await authHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`)
  return json
}

function select(r: Prospect) {
  if (dirty.value && !confirm('You have unsaved changes to this email. Leave without saving?')) return
  selected.value = r
  draft.value = { email: r.email, contact_name: r.contact_name || '', subject: r.subject, body: r.body, notes: r.notes || '' }
  actionMsg.value = ''
}

function replaceRow(row: Prospect) {
  const i = rows.value.findIndex((r) => r.id === row.id)
  if (i >= 0) rows.value[i] = row
  if (selected.value?.id === row.id) {
    selected.value = row
    draft.value = { email: row.email, contact_name: row.contact_name || '', subject: row.subject, body: row.body, notes: row.notes || '' }
  }
}

function say(msg: string, ok: boolean) {
  actionMsg.value = msg
  actionOk.value = ok
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const data = await api('/admin/outreach')
    rows.value = data.rows
  } catch (err) {
    loadError.value = (err as Error).message
  } finally {
    loading.value = false
  }
}

async function save(extra: Record<string, unknown> = {}) {
  if (!selected.value || !draft.value) return
  busy.value = true
  try {
    // Only send what changed: re-sending an unchanged subject or body would
    // knock an approved email back to draft on the server.
    const s = selected.value
    const d = draft.value
    const patch: Record<string, unknown> = { ...extra }
    if (d.notes !== (s.notes || '')) patch.notes = d.notes
    if (d.contact_name !== (s.contact_name || '')) patch.contact_name = d.contact_name || null
    if (!locked.value) {
      if (d.email !== s.email) patch.email = d.email
      if (d.subject !== s.subject) patch.subject = d.subject
      if (d.body !== s.body) patch.body = d.body
    }
    const { row } = await api(`/admin/outreach/${selected.value.id}/update`, patch)
    replaceRow(row)
    say(extra.status === 'approved' ? 'Approved — ready to send.' : 'Saved.', true)
  } catch (err) {
    say((err as Error).message, false)
  } finally {
    busy.value = false
  }
}

async function markAs(status: string) {
  if (!status || !selected.value) return
  if (status === 'do_not_contact' && !confirm(`Never email ${selected.value.org_name} from here again?`)) return
  await save({ status })
}

async function sendTest() {
  if (!selected.value) return
  if (dirty.value) await save()
  busy.value = true
  try {
    const r = await api(`/admin/outreach/${selected.value.id}/send`, { test: true })
    say(`Test sent to ${r.to}.`, true)
  } catch (err) {
    say((err as Error).message, false)
  } finally {
    busy.value = false
  }
}

async function sendReal() {
  const r = selected.value
  if (!r) return
  const warn = r.email_verified ? '' : '\n\nThe address was NOT re-checked on their site.'
  if (!confirm(`Send "${r.subject}" to ${r.email}?${warn}\n\nThis can't be undone.`)) return
  busy.value = true
  try {
    const { row } = await api(`/admin/outreach/${r.id}/send`, {})
    replaceRow(row)
    say(`Sent to ${row.email}. Replies go to your inbox — mark it Replied or Declined here when they do.`, true)
  } catch (err) {
    say((err as Error).message, false)
  } finally {
    busy.value = false
  }
}

async function runImport() {
  importing.value = true
  importResult.value = ''
  try {
    let parsed: unknown
    try {
      parsed = JSON.parse(importText.value)
    } catch {
      throw new Error('That is not valid JSON')
    }
    const list = Array.isArray(parsed) ? parsed : (parsed as { drafts?: unknown[] })?.drafts
    if (!Array.isArray(list)) throw new Error('Expected a JSON array (or an object with a "drafts" array)')
    const r = await api('/admin/outreach/import', { rows: list, batch: importBatch.value.trim() || null })
    const skipped = r.skipped.length ? ` Skipped ${r.skipped.length}: ${r.skipped.map((s: { org_name: string; reason: string }) => `${s.org_name} (${s.reason})`).join('; ')}.` : ''
    importResult.value = `Added ${r.added} as drafts.${skipped}`
    importOk.value = true
    importText.value = ''
    statusFilter.value = 'draft'
    await load()
  } catch (err) {
    importResult.value = (err as Error).message
    importOk.value = false
  } finally {
    importing.value = false
  }
}

onMounted(() => {
  const d = new Date()
  importBatch.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  load()
})
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
.btn-outline {
  border-radius: 9999px;
  border: 1px solid #d6d3d1;
  background: #fff;
  padding: 0.5rem 1.1rem;
  font-size: 0.875rem;
  font-weight: 500;
  color: #44403c;
  transition: background 0.15s;
}
.btn-outline:hover:not(:disabled) { background: #fafaf9; }
.btn-outline:disabled { opacity: 0.5; }
</style>
