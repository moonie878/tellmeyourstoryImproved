<template>
  <div class="min-h-screen bg-[#F5F0E8] flex items-center justify-center px-5 py-12">
    <div class="w-full max-w-md">

      <!-- Loading -->
      <div v-if="loading" class="text-center">
        <div class="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-stone-200 border-t-[#7C5C3B]" />
        <p class="mt-4 text-sm text-stone-500">Loading your gift…</p>
      </div>

      <!-- Invalid / already redeemed -->
      <div v-else-if="error" class="rounded-3xl bg-white p-8 text-center shadow-sm">
        <p class="text-4xl">🎁</p>
        <h1 class="mt-4 text-xl font-bold text-stone-900">{{ error }}</h1>
        <p class="mt-2 text-sm text-stone-500">If you think this is a mistake, contact us at hello@tellmeyourstory.uk</p>
        <router-link to="/" class="mt-6 inline-block rounded-full bg-[#7C5C3B] px-6 py-3 text-sm font-medium text-white">
          Go to Tell Me Your Story
        </router-link>
      </div>

       <!-- Success -->
      <div v-else-if="redeemed" class="rounded-3xl bg-white p-8 text-center shadow-sm">
        <p class="text-5xl">🎉</p>
        <h1 class="mt-4 font-display text-2xl font-bold text-stone-900">Gift redeemed!</h1>
        <p class="mt-3 text-sm leading-6 text-stone-600">
          Your access has been unlocked. There's nothing to pay, now or later.
        </p>
        <p v-if="redeemedProduct === 'keepsake'" class="mt-2 text-sm leading-6 text-stone-600">
          Your printed hardback is included too. Order it from your dashboard when the story's ready.
        </p>
        <router-link :to="startLink" class="mt-6 inline-block rounded-full bg-[#7C5C3B] px-6 py-3 text-sm font-medium text-white transition hover:opacity-90">
          {{ startLabel }} →
        </router-link>
      </div>

      <!-- Gift ready to redeem -->
      <div v-else-if="gift" class="rounded-3xl bg-white p-8 shadow-sm">
        <div class="text-center">
          <p class="text-5xl">🎁</p>
          <h1 class="mt-4 font-display text-2xl font-bold text-stone-900">
            You have a gift!
          </h1>
          <p v-if="gift.recipientName" class="mt-2 text-stone-600">
            For <strong>{{ gift.recipientName }}</strong>
          </p>
          <div v-if="gift.giftMessage" class="mt-4 rounded-2xl bg-[#F5F0E8] px-5 py-4 text-sm italic leading-6 text-stone-700">
            "{{ gift.giftMessage }}"
          </div>
          <p class="mt-4 text-sm text-stone-500">
            Someone special has given you access to Tell Me Your Story — a beautiful way to capture your life story in your own words.
          </p>
        </div>

        <div class="mt-8">
          <div v-if="!user">
            <p class="text-center text-sm font-medium text-stone-700 mb-4">Create a free account to redeem your gift</p>
            <a
              :href="`/register?gift=${token}`"
              class="block w-full rounded-full bg-[#7C5C3B] py-3 text-center text-sm font-medium text-white transition hover:opacity-90"
            >
              Create account & redeem →
            </a>
            <p class="mt-3 text-center text-xs text-stone-400">
              Already have an account?
              <a :href="`/login?gift=${token}`" class="text-[#7C5C3B] hover:underline">Sign in to redeem</a>
            </p>
          </div>

          <div v-else>
            <p class="text-center text-sm text-stone-600 mb-4">Signed in as <strong>{{ user.email }}</strong></p>

            <!-- Whose story. For the two single-story gifts this decides which
                 story the gift unlocks; for the others, which story opens first. -->
            <form @submit.prevent="redeemGift">
            <fieldset class="mb-5">
              <legend class="w-full text-center text-sm font-semibold text-stone-800">
                {{ singleStory ? 'Whose story is this gift for?' : 'Whose story will you start with?' }}
              </legend>
              <p class="mt-1 text-center text-xs text-stone-500">
                {{ singleStory ? 'This gift unlocks one story.' : 'You can add more stories later.' }}
              </p>
              <div class="mt-3 grid grid-cols-2 gap-2">
                <label
                  v-for="opt in STORY_CHOICES"
                  :key="opt.id"
                  class="cursor-pointer rounded-2xl border px-3 py-3 text-center text-sm font-medium transition"
                  :class="choice === opt.id ? 'border-[#7C5C3B] bg-[#F5F0E8] text-[#5C3F22]' : 'border-stone-200 text-stone-700 hover:border-stone-300'"
                >
                  <input v-model="choice" type="radio" name="whose-story" :value="opt.id" class="sr-only" />
                  {{ opt.label }}
                </label>
              </div>
            </fieldset>

            <button
              type="submit"
              :disabled="redeeming || !choice"
              class="w-full rounded-full bg-[#7C5C3B] py-3 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {{ redeeming ? 'Redeeming…' : 'Redeem your gift →' }}
            </button>
            </form>
          </div>

          <p v-if="redeemError" class="mt-3 text-center text-xs text-red-500">{{ redeemError }}</p>
        </div>
      </div>

     

    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { supabase } from '../lib/supabase'
import { track } from '../lib/analytics'

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'https://tellmeyourstoryimproved.onrender.com'

const route = useRoute()
const router = useRouter()
const token = route.params.token as string

const loading   = ref(true)
const redeeming = ref(false)
const redeemed  = ref(false)
const error     = ref('')
const redeemError = ref('')
const gift      = ref<any>(null)
const user      = ref<any>(null)

// Nan's questions are the 'grandma' story; "My own" and "Someone else" are
// both a life story, whose first screen asks whose it is.
const STORY_CHOICES = [
  { id: 'mum',     label: 'Mum',          type: 'mum',     start: "Start Mum's story" },
  { id: 'dad',     label: 'Dad',          type: 'dad',     start: "Start Dad's story" },
  { id: 'nan',     label: 'Nan',          type: 'grandma', start: "Start Nan's story" },
  { id: 'grandad', label: 'Grandad',      type: 'grandad', start: "Start Grandad's story" },
  { id: 'own',     label: 'My own',       type: 'life',    start: 'Start your story' },
  { id: 'other',   label: 'Someone else', type: 'life',    start: 'Start their story' },
]
const choice = ref('')
const chosen = computed(() => STORY_CHOICES.find((c) => c.id === choice.value))
const singleStory = computed(() => ['single-story', 'single-story-images'].includes(gift.value?.productKey))
const redeemedProduct = ref('')
const startLink = computed(() => (chosen.value ? `/dashboard?type=${chosen.value.type}` : '/dashboard'))
const startLabel = computed(() => chosen.value?.start || 'Start your story')

onMounted(async () => {
  // Check auth state
  const { data: { session } } = await supabase.auth.getSession()
  user.value = session?.user || null

  // Validate gift token
  try {
    // Signed in? Send the login too: if this is the person who redeemed it
    // (tapping the gift email again), the server says where their story is.
    const response = await fetch(`${SERVER_URL}/gift/${token}`, {
      headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
    })
    const data = await response.json()

    if (data?.redeemedByYou && typeof data.next === 'string' && data.next.startsWith('/') && !data.next.startsWith('//')) {
      track('gift_link_revisited', { to: data.next.startsWith('/story/') ? 'story' : 'dashboard' })
      await router.replace(data.next)
      return
    }

    if (!response.ok) {
      error.value = data.error === 'Gift already redeemed'
        ? 'This gift has already been redeemed.'
        : 'This gift link is invalid or has expired.'
    } else {
      gift.value = data
    }
  } catch {
    error.value = 'Could not load gift. Please try again.'
  } finally {
    loading.value = false
  }
})

async function redeemGift() {
  if (redeeming.value || !user.value || !chosen.value) return
  redeeming.value = true
  redeemError.value = ''

  try {
    // The server works out who you are from your login, not from the request
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      redeemError.value = 'Please sign in again to redeem your gift.'
      return
    }

    const response = await fetch(`${SERVER_URL}/redeem-gift`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ token, storyType: chosen.value?.type }),
    })

    const data = await response.json()

    if (data.success) {
      redeemedProduct.value = gift.value?.productKey || ''
      gift.value = null
      redeemed.value = true
    } else {
      redeemError.value = data.error || 'Redemption failed. Please try again.'
    }
  } catch {
    redeemError.value = 'Could not connect. Please try again.'
  } finally {
    redeeming.value = false
  }
}
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
</style>