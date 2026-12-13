<template>
  <!--
    First screen of a new story told by someone else (Mum, Dad, Nan, Grandad,
    or "Someone else"). Before this, the first screen asked the family member
    to answer Mum's questions themselves, and the invite lived only on the
    dashboard: 3 of 57 new stories in Nov–Dec 2026 opened it, and no
    storyteller answered. Chosen in StoryEditorView; never shown to a gift
    recipient, who tells their own story.
  -->
  <div class="mx-auto max-w-xl px-4 py-8 sm:py-12">

    <!-- ── "Whose story is this?" (life / "Someone else") ─────────────── -->
    <div v-if="phase === 'whose'" class="text-center">
      <p class="text-xs font-medium uppercase tracking-widest text-[#7C5C3B]">{{ storyTitle }}</p>
      <h1 class="mt-3 font-display text-3xl font-bold text-stone-900">Whose story is this?</h1>
      <div class="mt-8 grid gap-3">
        <button
          type="button"
          class="min-h-[64px] rounded-2xl border border-[#7C5C3B] bg-white px-5 py-4 text-left transition hover:bg-[#FAF7F4]"
          @click="chooseWhose('someone_else')"
        >
          <span class="block text-base font-semibold text-stone-900">Someone else's</span>
          <span class="block text-sm text-stone-500">They'll answer the questions, on their own phone or with you</span>
        </button>
        <button
          type="button"
          class="min-h-[64px] rounded-2xl border border-stone-200 bg-white px-5 py-4 text-left transition hover:bg-stone-50"
          @click="chooseWhose('mine')"
        >
          <span class="block text-base font-semibold text-stone-900">My own</span>
          <span class="block text-sm text-stone-500">I'll answer the questions myself</span>
        </button>
      </div>
    </div>

    <!-- ── Send the first question ──────────────────────────────────────── -->
    <div v-else>
      <p class="text-center text-xs font-medium uppercase tracking-widest text-[#7C5C3B]">{{ storyTitle }}</p>
      <h1 class="mt-3 text-center font-display text-3xl font-bold leading-tight text-stone-900">
        Send {{ displayName }} {{ possessive }} first question
      </h1>
      <p class="mt-2 text-center text-base text-stone-600">
        {{ subjectPronounCap }} can answer on {{ possessive }} phone by talking or typing. No app, no password.
      </p>

      <!-- Names -->
      <div class="mt-6 grid grid-cols-2 gap-3">
        <div>
          <label for="sfq-name" class="text-sm font-medium text-stone-800">Who's answering?</label>
          <input
            id="sfq-name" v-model.trim="storytellerName" maxlength="40" placeholder="Mum, Auntie Pat…"
            class="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-3 text-base focus:border-[#7C5C3B] focus:outline-none"
          />
        </div>
        <div>
          <label for="sfq-from" class="text-sm font-medium text-stone-800">Your name to them</label>
          <input
            id="sfq-from" v-model.trim="fromName" maxlength="40" placeholder="Sarah" autocomplete="given-name"
            class="mt-1 w-full rounded-xl border bg-white px-3 py-3 text-base focus:border-[#7C5C3B] focus:outline-none"
            :class="needNames ? 'border-red-400' : 'border-stone-300'"
          />
        </div>
      </div>
      <p v-if="needNames" class="mt-2 text-sm text-red-700" role="alert">Add both names first, so {{ displayName }} knows who it's from.</p>

      <!-- The message (WhatsApp, text, copy) -->
      <div class="mt-5">
        <div class="flex items-baseline justify-between">
          <label for="sfq-message" class="text-sm font-medium text-stone-800">Your message</label>
          <button v-if="messageEdited" type="button" class="text-xs text-stone-500 underline" @click="resetMessage">Reset</button>
        </div>
        <textarea
          id="sfq-message" v-model="message" rows="5" @input="messageEdited = true"
          class="mt-1 w-full resize-y rounded-xl border border-stone-300 bg-white p-3 text-[15px] leading-relaxed text-stone-800 focus:border-[#7C5C3B] focus:outline-none"
        />
      </div>

      <p v-if="linkError" class="mt-3 text-sm text-red-700" role="alert">{{ linkError }}</p>

      <!-- One-tap sharing -->
      <div class="mt-4 grid grid-cols-2 gap-3" :aria-busy="!link">
        <a
          :href="link ? whatsAppHref(message) : undefined" target="_blank" rel="noopener noreferrer"
          class="share-btn" :class="{ 'opacity-50': !link }" data-test="share-whatsapp"
          @click="onShare($event, 'whatsapp')"
        >WhatsApp</a>
        <a
          v-if="canText"
          :href="link ? smsHref(message) : undefined"
          class="share-btn" :class="{ 'opacity-50': !link }" data-test="share-sms"
          @click="onShare($event, 'sms')"
        >Text message</a>
        <button type="button" class="share-btn" :class="{ 'opacity-50': !link, 'ring-2 ring-[#7C5C3B]': showEmail }" data-test="share-email" @click="openEmail">
          Email
        </button>
        <button type="button" class="share-btn" :class="{ 'opacity-50': !link }" data-test="share-copy" @click="copyLink">
          {{ copied ? '✓ Link copied' : 'Copy link' }}
        </button>
      </div>

      <!-- Email: one field, then send -->
      <form v-if="showEmail" class="mt-4 rounded-2xl border border-stone-200 bg-white p-4" @submit.prevent="sendEmail">
        <label for="sfq-email" class="text-sm font-medium text-stone-800">{{ displayName }}'s email</label>
        <input
          id="sfq-email" v-model.trim="email" type="email" maxlength="200" required
          class="mt-1 w-full rounded-xl border border-stone-300 px-3 py-3 text-base focus:border-[#7C5C3B] focus:outline-none"
        />
        <label class="mt-3 flex items-start gap-3 text-sm text-stone-600">
          <input v-model="weekly" type="checkbox" class="mt-0.5 h-5 w-5 flex-shrink-0 accent-[#7C5C3B]" />
          <span>Then send {{ objectPronoun }} a new question every {{ WEEKDAYS[promptDay] }}. {{ subjectPronounCap }} can stop the emails any time.</span>
        </label>
        <p v-if="emailError" class="mt-2 text-sm text-red-700" role="alert">{{ emailError }}</p>
        <p v-if="emailSent" class="mt-2 rounded-xl bg-green-50 p-3 text-sm text-green-800" role="status">
          Sent. {{ displayName }} will get the first question by email in a minute or two.
        </p>
        <button
          v-else type="submit" :disabled="sendingEmail"
          class="mt-3 min-h-[48px] w-full rounded-full bg-[#7C5C3B] text-sm font-semibold text-white disabled:opacity-50"
        >{{ sendingEmail ? 'Sending…' : `Email ${displayName} the first question` }}</button>
      </form>

      <p v-if="sharedNote" class="mt-4 rounded-xl bg-[#FAF7F4] p-3 text-center text-sm text-stone-700" role="status">{{ sharedNote }}</p>

      <!-- Answer together -->
      <div class="my-6 flex items-center gap-3 text-xs text-stone-400">
        <div class="flex-1 border-t border-stone-200" />or<div class="flex-1 border-t border-stone-200" />
      </div>
      <button
        type="button" data-test="answer-together"
        class="min-h-[52px] w-full rounded-full bg-[#7C5C3B] text-base font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
        :disabled="!link" @click="answerTogether"
      >Answer together now</button>
      <p class="mt-2 text-center text-sm text-stone-500">With {{ objectPronoun }} now? Record {{ possessive }} answers on this phone.</p>

      <!-- What they will see -->
      <div class="mt-8 rounded-3xl border border-dashed border-[#C4A882] bg-[#F5F0E8] p-4">
        <p class="text-center text-xs font-medium uppercase tracking-[0.18em] text-[#86664A]">
          What {{ displayName }} will see
        </p>
        <StorytellerQuestionCard
          class="mt-4"
          compact
          :storyteller-name="storytellerName"
          :from-name="fromName || 'you'"
          :chapter="firstQuestion?.chapter"
          :question="firstQuestion?.question || 'Where and when were you born?'"
        >
          <div class="mt-5 flex flex-col items-center text-center" aria-hidden="true">
            <div class="flex h-16 w-16 items-center justify-center rounded-full bg-[#7C5C3B] text-white shadow">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/>
              </svg>
            </div>
            <p class="mt-2 text-sm font-medium text-stone-800">Tap the button and just talk</p>
          </div>
        </StorytellerQuestionCard>
      </div>

      <!-- Other ways on -->
      <div class="mt-6 flex flex-col items-center gap-3 pb-6 text-sm">
        <button type="button" class="text-stone-500 underline underline-offset-2 hover:text-stone-800" data-test="answer-myself" @click="answerMyself">
          I'll answer what I know myself
        </button>
        <button type="button" class="text-stone-500 underline underline-offset-2 hover:text-stone-800" data-test="later" @click="later">
          I'll do this later
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { supabase } from '../../lib/supabase'
import { track } from '../../lib/analytics'
import { storytellerFor } from '../../data/storyTypes'
import StorytellerQuestionCard from './StorytellerQuestionCard.vue'
import {
  type StorytellerLink, type ShareChannel,
  getLink, createLink, updateLink, markShared, sendInviteEmail,
  linkUrl, defaultMessage, whatsAppHref, smsHref, ukWeekday, WEEKDAYS,
} from '../../lib/storytellerInvite'

const props = defineProps<{
  projectId: string
  storyType: string
  storyTitle: string
  firstQuestion: { chapter?: string | null; question: string } | null
}>()

const emit = defineEmits<{
  /** The family member will answer themselves: show the guided first question. */
  (e: 'answer-myself'): void
  /** Not now: go to the editor. */
  (e: 'later'): void
}>()

const router = useRouter()
const who = storytellerFor(props.storyType)

const phase = ref<'whose' | 'invite'>(who.kind === 'ask' ? 'whose' : 'invite')
const storytellerName = ref(who.name || '')
const fromName = ref('')
const link = ref<StorytellerLink | null>(null)
const linkError = ref('')
const needNames = ref(false)
const copied = ref(false)
const sharedNote = ref('')

const message = ref('')
const messageEdited = ref(false)

const showEmail = ref(false)
const email = ref('')
const weekly = ref(true)
const promptDay = ukWeekday()
const sendingEmail = ref(false)
const emailSent = ref(false)
const emailError = ref('')

/** Text message only where there is a messages app: phones and tablets. */
const canText = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

const displayName = computed(() => storytellerName.value || 'them')

// Her / his / their, from the story type. "Someone else" stays "their".
const pronouns = computed(() => {
  if (props.storyType === 'mum' || props.storyType === 'grandma') return { poss: 'her', obj: 'her', subj: 'She' }
  if (props.storyType === 'dad' || props.storyType === 'grandad') return { poss: 'his', obj: 'him', subj: 'He' }
  return { poss: 'their', obj: 'them', subj: 'They' }
})
const possessive = computed(() => pronouns.value.poss)
const objectPronoun = computed(() => pronouns.value.obj)
const subjectPronounCap = computed(() => pronouns.value.subj)

function buildMessage() {
  return defaultMessage(storytellerName.value, fromName.value, link.value ? linkUrl(link.value.token) : '…')
}
function resetMessage() {
  messageEdited.value = false
  message.value = buildMessage()
}
// Keep the default message in step with the names until they edit it.
watch([storytellerName, fromName, link], () => { if (!messageEdited.value) message.value = buildMessage() })

/** Their first name as the family knows it: last invite, then Google profile. */
async function guessFromName(): Promise<string> {
  try {
    const saved = localStorage.getItem('tmys-from-name')
    if (saved) return saved
  } catch { /* storage blocked */ }
  const { data: { user } } = await supabase.auth.getUser()
  const full = (user?.user_metadata?.full_name || user?.user_metadata?.name || '') as string
  return full.trim().split(/\s+/)[0] || ''
}

/**
 * The link exists as soon as the screen opens, so WhatsApp and Text open at
 * once when tapped (a phone blocks anything opened after a wait).
 */
async function ensureLink() {
  linkError.value = ''
  try {
    const existing = await getLink(props.projectId)
    if (existing) {
      link.value = existing
      if (existing.storyteller_name && existing.storyteller_name !== 'them') storytellerName.value = existing.storyteller_name
      if (existing.from_name) fromName.value = existing.from_name
      return
    }
    link.value = await createLink({
      projectId: props.projectId,
      storytellerName: storytellerName.value, // blank if not given yet: never "them"
      fromName: fromName.value,
    })
    track('storyteller_link_created', { withEmail: false, weekly: false, source: 'first_screen' })
  } catch (err) {
    console.error(err)
    linkError.value = "Couldn't set up the link. Please check your connection and reload the page."
  }
}

// Names typed after the link exists are saved to it (debounced).
let nameTimer: ReturnType<typeof setTimeout> | undefined
watch([storytellerName, fromName], () => {
  needNames.value = false
  clearTimeout(nameTimer)
  nameTimer = setTimeout(saveNames, 600)
})
async function saveNames() {
  if (!link.value || !storytellerName.value || !fromName.value) return
  if (link.value.storyteller_name === storytellerName.value && link.value.from_name === fromName.value) return
  try {
    const updated = await updateLink(link.value.id, { storyteller_name: storytellerName.value, from_name: fromName.value })
    if (updated) link.value = updated
    try { localStorage.setItem('tmys-from-name', fromName.value) } catch { /* not essential */ }
  } catch (err) {
    console.error(err)
  }
}

function namesReady(): boolean {
  if (storytellerName.value && fromName.value) return true
  needNames.value = true
  return false
}

function shared(channel: ShareChannel) {
  if (!link.value) return
  markShared(link.value.id, channel)
  track('invite_channel_tapped', { channel, story_type: props.storyType, edited: messageEdited.value })
}

/** WhatsApp / Text: plain links, so the app opens straight away. */
function onShare(event: Event, channel: ShareChannel) {
  if (!link.value || !namesReady()) { event.preventDefault(); return }
  saveNames()
  shared(channel)
  sharedNote.value = `When ${displayName.value} answers, we'll email you straight away.`
}

async function copyLink() {
  if (!link.value || !namesReady()) return
  saveNames()
  try {
    await navigator.clipboard.writeText(linkUrl(link.value.token))
    copied.value = true
    setTimeout(() => (copied.value = false), 2500)
    shared('copy')
    sharedNote.value = `Link copied. Paste it into a message to ${displayName.value}.`
  } catch {
    linkError.value = `Couldn't copy. Press and hold to copy this link: ${linkUrl(link.value.token)}`
  }
}

function openEmail() {
  if (!link.value || !namesReady()) return
  showEmail.value = !showEmail.value
}

async function sendEmail() {
  if (!link.value || !namesReady()) return
  emailError.value = ''
  sendingEmail.value = true
  try {
    await saveNames()
    const updated = await updateLink(link.value.id, {
      storyteller_email: email.value,
      prompt_day: weekly.value ? promptDay : null,
    })
    if (updated) link.value = updated
    await sendInviteEmail(link.value.id)
    emailSent.value = true
    shared('email')
    track('storyteller_invite_sent', { source: 'first_screen', weekly: weekly.value })
  } catch (err) {
    emailError.value = err instanceof Error ? err.message : "Couldn't send the email. Please try again."
  } finally {
    sendingEmail.value = false
  }
}

async function answerTogether() {
  if (!link.value || !namesReady()) return
  await saveNames()
  track('answer_together_started', { story_type: props.storyType })
  router.push(`/tell/${link.value.token}?together=1&return=${encodeURIComponent(`/story/${props.projectId}`)}`)
}

function chooseWhose(choice: 'someone_else' | 'mine') {
  track('whose_story_answered', { choice, story_type: props.storyType })
  rememberChoice(choice === 'mine' ? 'self' : 'invite')
  if (choice === 'mine') { emit('answer-myself'); return }
  phase.value = 'invite'
  startInvite()
}

function answerMyself() {
  track('invite_skipped', { choice: 'answer_myself', story_type: props.storyType, shared: !!sharedNote.value })
  rememberChoice('self')
  emit('answer-myself')
}

function later() {
  track('invite_skipped', { choice: 'later', story_type: props.storyType, shared: !!sharedNote.value })
  rememberChoice('later')
  emit('later')
}

/** Remembered per story, so the choice isn't asked again on this device. */
function rememberChoice(choice: 'self' | 'later' | 'invite') {
  try { localStorage.setItem(`tmys-first-screen:${props.projectId}`, choice) } catch { /* not essential */ }
}

async function startInvite() {
  track('invite_screen_shown', { story_type: props.storyType })
  if (!fromName.value) fromName.value = await guessFromName()
  message.value = buildMessage()
  await ensureLink()
}

onMounted(() => {
  if (phase.value === 'invite') startInvite()
})
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
.share-btn {
  display: flex;
  min-height: 52px;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  border: 1px solid #d6d3d1;
  background: #fff;
  font-size: 15px;
  font-weight: 600;
  color: #1c1917;
  cursor: pointer;
}
.share-btn:hover { background: #fafaf9; }
</style>
