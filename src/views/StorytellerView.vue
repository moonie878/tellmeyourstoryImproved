<template>
  <div class="min-h-screen bg-[#F5F0E8] px-4 py-8 sm:py-12">
    <div class="mx-auto max-w-xl">

      <!--
        "Answer together now": the family member is sitting with the storyteller
        and recording on their own phone. Same page, same answers; this bar just
        says so and leads back to the story.
      -->
      <div
        v-if="together && !loading && !notFound"
        class="sticky top-0 z-10 -mx-4 -mt-8 mb-6 flex items-center justify-between gap-3 bg-[#1C1917] px-4 py-3 text-white sm:-mt-12"
      >
        <p class="text-sm">Answering together{{ data.storytellerName ? ` with ${data.storytellerName}` : '' }}</p>
        <router-link
          v-if="returnTo"
          :to="returnTo"
          class="min-h-[40px] flex-shrink-0 rounded-full bg-white px-4 py-2 text-sm font-semibold text-stone-900"
        >Done</router-link>
      </div>

      <!-- Brand -->
      <p class="text-center text-xs font-medium uppercase tracking-[0.25em] text-[#86664A]">Tell Me Your Story</p>

      <!-- Loading -->
      <div v-if="loading" class="mt-20 text-center" role="status">
        <div class="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-stone-200 border-t-[#7C5C3B]" />
        <p class="mt-4 text-lg text-stone-600">Getting your questions…</p>
      </div>

      <!-- Link not found -->
      <div v-else-if="notFound" class="mt-16 rounded-3xl bg-white p-8 text-center shadow-sm">
        <h1 class="font-display text-2xl font-bold text-stone-900">This link isn't working</h1>
        <p class="mt-3 text-lg leading-relaxed text-stone-600">
          It may have been changed. Ask the person who sent it to send you a new one.
        </p>
      </div>

      <!-- Stopped emails confirmation (only once the server has confirmed it) -->
      <div v-else-if="stoppedEmails" class="mt-10 rounded-3xl bg-white p-8 text-center shadow-sm">
        <h1 class="font-display text-2xl font-bold text-stone-900">We won't email you again</h1>
        <p class="mt-3 text-lg leading-relaxed text-stone-600">
          You can still answer questions any time using this link.
        </p>
        <button type="button" class="mt-6 min-h-[52px] rounded-full bg-[#7C5C3B] px-8 text-lg font-semibold text-white" @click="stoppedEmails = false">
          Answer a question
        </button>
      </div>

      <!-- Free limit reached -->
      <div v-else-if="limitReached" class="mt-10 rounded-3xl bg-white p-8 text-center shadow-sm">
        <h1 class="font-display text-2xl font-bold text-stone-900">Thank you{{ data.storytellerName ? `, ${data.storytellerName}` : '' }}</h1>
        <p class="mt-3 text-lg leading-relaxed text-stone-600">
          You've answered the free questions — {{ data.fromName || 'the person who sent you this link' }} just needs to
          unlock the rest so you can carry on. We've let them know.
        </p>
      </div>

      <!-- All done -->
      <div v-else-if="!current" class="mt-10 rounded-3xl bg-white p-8 text-center shadow-sm">
        <h1 class="font-display text-2xl font-bold text-stone-900">You've answered every question</h1>
        <p class="mt-3 text-lg leading-relaxed text-stone-600">
          Thank you{{ data.storytellerName ? `, ${data.storytellerName}` : '' }}. {{ data.fromName }} is going to treasure these.
        </p>
      </div>

      <!-- The question -->
      <template v-else>
        <!-- Stop link that didn't go through: say so, never pretend it worked -->
        <p v-if="stopFailed" class="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-base leading-relaxed text-stone-700" role="alert">
          Sorry, we couldn't turn the emails off just now. Please tap "Stop these emails" in the email again,
          or reply to it and we'll stop them for you.
        </p>

        <!-- Together mode: after the first answer, offer to hand over -->
        <div
          v-if="together && returnTo && answeredThisVisit > 0"
          class="mt-6 rounded-2xl border border-[#E8DDD0] bg-white p-4 text-center"
        >
          <p class="text-base text-stone-700">Lovely. Want {{ data.storytellerName || 'them' }} to carry on without you?</p>
          <router-link
            :to="`${returnTo}?invite=1`"
            class="mt-3 inline-flex min-h-[44px] items-center rounded-full border border-[#7C5C3B] px-5 text-sm font-semibold text-[#7C5C3B]"
          >Send {{ data.storytellerName || 'them' }} the link</router-link>
        </div>

        <StorytellerQuestionCard
          class="mt-6"
          :storyteller-name="data.storytellerName"
          :from-name="data.fromName"
          :chapter="current.chapter"
          :question="current.question"
          :answered-so-far="answeredSoFar"
          :just-saved="justSaved"
        >

          <!-- Big microphone -->
          <div v-if="voice.speechSupported" class="mt-8 flex flex-col items-center text-center">
            <button
              type="button"
              class="flex h-24 w-24 items-center justify-center rounded-full text-white shadow-lg transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#7C5C3B]/30 disabled:opacity-50"
              :class="voice.isRecording.value ? 'bg-red-600' : 'bg-[#7C5C3B]'"
              :disabled="busy"
              :aria-label="voice.isRecording.value ? 'Stop recording' : 'Start recording your answer'"
              @click="toggleRecording"
            >
              <span v-if="voice.isRecording.value" class="block h-7 w-7 rounded-sm bg-white" aria-hidden="true" />
              <svg v-else xmlns="http://www.w3.org/2000/svg" class="h-11 w-11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/>
              </svg>
            </button>
            <p class="mt-4 text-lg font-medium" :class="voice.isRecording.value ? 'text-red-600' : 'text-stone-800'" role="status">
              <template v-if="voice.isRecording.value">Recording {{ clock(voice.elapsedSeconds.value) }} — tap to stop</template>
              <template v-else-if="voice.isTranscribing.value">Typing up what you said…</template>
              <template v-else-if="recordedBlob">Recorded — have a read below</template>
              <template v-else>Tap the button and just talk</template>
            </p>
          </div>

          <!-- Microphone help -->
          <div v-if="voice.errorCode.value" class="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-base leading-relaxed text-stone-700" role="alert">
            <p class="font-semibold">{{ voice.error.value }}</p>
            <p v-if="voice.errorCode.value === 'denied'" class="mt-1">
              Allow the microphone in your phone's settings for this website, then tap the button again — or type your answer below.
            </p>
          </div>
          <p v-if="notice" class="mt-4 rounded-2xl bg-[#FAF7F4] p-4 text-base text-stone-700" role="status">{{ notice }}</p>

          <label for="storyteller-answer" class="mt-8 block text-base font-medium text-stone-700">
            {{ voice.speechSupported ? 'Or type it here' : 'Your answer' }}
          </label>
          <textarea
            id="storyteller-answer"
            v-model="answer"
            rows="7"
            :readonly="voice.isRecording.value"
            class="answer-box mt-2 w-full resize-y rounded-2xl border border-stone-200 bg-[#FAFAF8] p-4 text-stone-800 placeholder:text-stone-400 focus:border-[#7C5C3B] focus:outline-none focus:ring-2 focus:ring-[#7C5C3B]/30"
            placeholder="Start wherever feels natural…"
          />

          <p v-if="saveError" class="mt-3 text-base text-red-700" role="alert">{{ saveError }}</p>

          <div class="mt-6 flex flex-col gap-3 sm:flex-row-reverse sm:justify-between">
            <button
              type="button"
              class="min-h-[56px] rounded-full bg-[#7C5C3B] px-8 text-lg font-semibold text-white transition hover:opacity-90 disabled:opacity-40"
              :disabled="busy || !answer.trim() || voice.isRecording.value"
              @click="saveAndNext"
            >
              {{ saving ? 'Saving…' : 'Save and next question' }}
            </button>
            <button
              type="button"
              class="min-h-[56px] rounded-full border border-stone-300 bg-white px-6 text-base font-medium text-stone-700 transition hover:bg-stone-50 disabled:opacity-40"
              :disabled="busy || voice.isRecording.value"
              @click="skip"
            >
              Skip this one
            </button>
          </div>
        </StorytellerQuestionCard>

        <p class="mt-6 text-center text-base text-stone-600">
          Everything you save goes straight into {{ data.fromName }}'s book. Come back to this link any time.
        </p>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { useVoiceRecording } from '../lib/useVoiceRecording_whisper'
import { track } from '../lib/analytics'
import StorytellerQuestionCard from '../components/story/StorytellerQuestionCard.vue'

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'https://tellmeyourstoryimproved.onrender.com'

interface Question { id: string; chapter: string | null; question: string; answer: string }
interface StorytellerData {
  storytellerName: string
  fromName: string
  storyTitle: string
  answeredCount: number
  limitReached: boolean
  questions: Question[]
  /** The question the family chose to send next, if any (still unanswered). */
  nextQuestionId?: string | null
}

const route = useRoute()
const token = route.params.token as string

/** ?together=1: the family member is recording with them on their own phone. */
const together = route.query.together === '1'
/** Where "Done" goes in together mode. Only ever a story page on this site. */
const returnTo = typeof route.query.return === 'string' && /^\/story\/[\w-]+$/.test(route.query.return)
  ? route.query.return
  : null
const answeredThisVisit = ref(0)

const loading = ref(true)
const notFound = ref(false)
const stoppedEmails = ref(false)
const stopFailed = ref(false)
const data = ref<StorytellerData>({ storytellerName: '', fromName: '', storyTitle: '', answeredCount: 0, limitReached: false, questions: [] })
const limitReached = ref(false)

const currentId = ref<string | null>(null)
const skipped = ref<Set<string>>(new Set())
const answer = ref('')
const saving = ref(false)
const saveError = ref('')
const notice = ref('')
const justSaved = ref(false)

const voice = useVoiceRecording({ storytellerToken: token })
const recordedBlob = ref<Blob | null>(null)
let recordedDuration = 0
let recordedTranscript = ''

const busy = computed(() => saving.value || voice.isTranscribing.value)
const current = computed(() => data.value.questions.find((q) => q.id === currentId.value) || null)

/** Counted from the questions themselves, so it updates as they save. */
const answeredSoFar = computed(
  () => data.value.questions.filter((q) => q.answer && q.answer.trim()).length,
)

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/**
 * Next question with no answer, skipping ones they chose to skip this visit.
 *
 * On arrival (no afterId) this resumes from just past the LAST question they
 * answered — not from the top.
 *
 * It used to start at index 0, which meant anyone who had skipped an early
 * question was shown that same question on every single visit, with an empty
 * box and "Question 1 of 104" underneath. To a storyteller who had written
 * twenty answers, that reads as the site having forgotten everything they did.
 * One did exactly that on 25 October 2026 and her daughter emailed in a panic.
 *
 * Skipped questions are still offered — the list wraps round — just after the
 * ones they have not reached yet, rather than before them.
 */
function pickNext(afterId?: string | null) {
  const qs = data.value.questions

  let start = 0
  if (afterId) {
    start = qs.findIndex((q) => q.id === afterId) + 1
  } else {
    let lastAnswered = -1
    qs.forEach((q, i) => { if (q.answer && q.answer.trim()) lastAnswered = i })
    start = lastAnswered + 1
  }

  const ordered = [...qs.slice(start), ...qs.slice(0, start)]
  const next = ordered.find((q) => !q.answer && !skipped.value.has(q.id)) || ordered.find((q) => !q.answer)
  currentId.value = next?.id || null
  answer.value = next?.answer || ''
  resetRecording()
}

function resetRecording() {
  recordedBlob.value = null
  recordedDuration = 0
  recordedTranscript = ''
  notice.value = ''
  saveError.value = ''
  voice.clearError()
}

async function load() {
  try {
    const r = await fetch(`${SERVER_URL}/storyteller/${encodeURIComponent(token)}`)
    if (r.status === 404) { notFound.value = true; return }
    if (!r.ok) throw new Error(String(r.status))
    data.value = await r.json()
    limitReached.value = data.value.limitReached

    // Opened from an email for a particular question? Otherwise the question
    // the family chose to send next, if they did; otherwise resume as before.
    const fromEmail = typeof route.query.q === 'string' ? route.query.q : null
    const chosenNext = data.value.nextQuestionId || null
    const q = [fromEmail, chosenNext].find((id) => id && data.value.questions.some((x) => x.id === id)) || null
    if (q) {
      currentId.value = q
      answer.value = data.value.questions.find((x) => x.id === q)?.answer || ''
    } else {
      pickNext()
    }
    track('storyteller_opened', { answered: data.value.answeredCount, together })
  } catch {
    notFound.value = true
  } finally {
    loading.value = false
  }
}

async function toggleRecording() {
  notice.value = ''
  if (voice.isRecording.value) {
    const result = await voice.stopRecording()
    if (!result) return
    recordedBlob.value = result.blob
    recordedDuration = result.durationSeconds
    recordedTranscript = result.transcript
    if (result.transcriptionFailed) {
      notice.value = "Your recording is kept, but we couldn't type it up this time. Type a few words below, or record again."
    } else {
      const before = answer.value.trim()
      answer.value = before ? `${before}\n\n${result.transcript}` : result.transcript
    }
  } else {
    await voice.startRecording(answer.value)
  }
}

async function saveAndNext() {
  if (!current.value || !answer.value.trim()) return
  saving.value = true
  saveError.value = ''
  const sectionId = current.value.id

  try {
    // 1. The recording, if they spoke
    if (recordedBlob.value) {
      const form = new FormData()
      const type = recordedBlob.value.type
      const ext = type.includes('webm') ? 'webm' : type.includes('ogg') ? 'ogg' : 'mp4'
      form.append('audio', recordedBlob.value, `recording.${ext}`)
      form.append('sectionId', sectionId)
      form.append('transcript', recordedTranscript || answer.value)
      form.append('durationSeconds', String(recordedDuration))
      const r = await fetch(`${SERVER_URL}/storyteller/${encodeURIComponent(token)}/recording`, { method: 'POST', body: form })
      if (r.status === 402) { limitReached.value = true; return }
      if (!r.ok) throw new Error('recording')
    }

    // 2. The written answer
    const r = await fetch(`${SERVER_URL}/storyteller/${encodeURIComponent(token)}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // together: the family member is right there, so the server doesn't
      // email them "X just answered".
      body: JSON.stringify({ sectionId, answer: answer.value, together }),
    })
    if (r.status === 402) { limitReached.value = true; return }
    if (!r.ok) throw new Error('answer')
    const result = await r.json()

    const q = data.value.questions.find((x) => x.id === sectionId)
    if (q) q.answer = answer.value.trim()
    track('storyteller_answered', { spoken: !!recordedBlob.value, answered: result.answeredCount, together })
    answeredThisVisit.value++

    if (result.limitReached) { limitReached.value = true; return }
    justSaved.value = true
    pickNext(sectionId)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch {
    saveError.value = "Sorry — that didn't save. Please check your internet connection and tap Save again. Nothing you wrote has been lost."
  } finally {
    saving.value = false
  }
}

function skip() {
  if (!current.value) return
  skipped.value.add(current.value.id)
  justSaved.value = false
  pickNext(current.value.id)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

onMounted(async () => {
  if (route.query.stop === '1') {
    // Only say "We won't email you again" once the server has confirmed it.
    try {
      const r = await fetch(`${SERVER_URL}/storyteller/${encodeURIComponent(token)}/stop-emails`, { method: 'POST' })
      if (r.ok) stoppedEmails.value = true
      else stopFailed.value = true
    } catch {
      stopFailed.value = true
    }
  }
  await load()
})

onUnmounted(() => voice.cancelRecording())
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
.answer-box { font-family: 'Lora', Georgia, serif; font-size: 20px; line-height: 1.8; }
</style>