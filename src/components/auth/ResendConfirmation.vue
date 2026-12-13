<template>
  <div class="mt-3">
    <button
      type="button"
      :disabled="sending || waiting > 0"
      class="min-h-[44px] w-full rounded-full border border-[#7C5C3B] px-4 text-sm font-semibold text-[#7C5C3B] transition hover:bg-white disabled:opacity-50"
      @click="send"
    >
      {{ sending ? 'Sending…' : waiting > 0 ? `Send again in ${waiting}s` : 'Resend confirmation email' }}
    </button>
    <p v-if="status" class="mt-2 break-words text-xs" :class="failed ? 'text-red-600' : 'text-[#5C534E]'" role="status">{{ status }}</p>
  </div>
</template>

<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
import { resendConfirmation } from '../../lib/authFlow'
import { track } from '../../lib/analytics'

const props = defineProps<{ email: string; redirectPath: string; source: string }>()

const sending = ref(false)
const waiting = ref(0)
const status = ref('')
const failed = ref(false)
let timer: ReturnType<typeof setInterval> | undefined

/** Supabase allows one resend a minute, so the button waits as long. */
function startWait() {
  waiting.value = 60
  clearInterval(timer)
  timer = setInterval(() => {
    waiting.value -= 1
    if (waiting.value <= 0) clearInterval(timer)
  }, 1000)
}

async function send() {
  if (!props.email) return
  sending.value = true
  status.value = ''
  failed.value = false
  try {
    const err = await resendConfirmation(props.email, props.redirectPath)
    failed.value = !!err
    status.value = err || `Sent. Check ${props.email}, including the junk folder.`
    if (!err) track('confirmation_resent', { source: props.source })
    startWait()
  } finally {
    sending.value = false
  }
}

onBeforeUnmount(() => clearInterval(timer))
</script>
