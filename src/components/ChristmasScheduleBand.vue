<template>
  <!--
    Christmas band (stage 1, XMAS-HOMEPAGE-BAND.md): explains the two launch
    features. The sitewide ChristmasDeadlineBanner is the one-line nudge; this
    says how it works. Shows until 23:59 on 24 Dec UK time (lib/christmas.ts).
  -->
  <section v-if="visible" class="bg-[#1C1917] px-5 py-16 text-[#FBF8F3] sm:px-8 sm:py-20" aria-labelledby="xmas-band-title">
    <div class="mx-auto max-w-6xl">
      <h2 id="xmas-band-title" class="max-w-3xl font-display text-3xl font-normal leading-tight sm:text-4xl">
        Too late for the post? It can still be there on Christmas morning.
      </h2>

      <div class="mt-10 grid gap-8 md:grid-cols-[3fr_2fr] md:gap-12">
        <div class="border-t border-[#4A433E] pt-5">
          <h3 class="text-lg font-semibold">Schedule the gift</h3>
          <p class="mt-2 text-base leading-relaxed">
            Pick a date and time — say 7am on the 25th — and we email Mum her gift then, from you. Pay today, nothing to post.
          </p>
          <p class="mt-2 text-base leading-relaxed">
            Their gift arrives by email on Christmas morning. If you choose a printed book, it's made once their story is written, so it arrives after Christmas.
          </p>
          <p class="mt-3 text-sm text-[#B79C7D]">We'll email Mum at 7:00am on Friday 25 December (UK time).</p>
        </div>

        <div class="border-t border-[#4A433E] pt-5">
          <h3 class="text-lg font-semibold">Choose their questions</h3>
          <p class="mt-2 text-base leading-relaxed">Add your own, reword ours, and pick which one they get next.</p>
          <p class="mt-3 text-sm text-[#B79C7D]">What was Christmas like when you were small?</p>
        </div>
      </div>

      <div class="mt-10 flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6">
        <a
          :href="GIFT_LINK"
          class="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#FBF8F3] px-6 py-3 text-center text-base font-semibold text-[#1C1917] transition hover:bg-white sm:w-auto"
          @click="track('xmas_band_click', { target: 'schedule_gift' })"
        >
          {{ buttonText }}
        </a>
        <a
          href="#own-questions"
          class="text-base text-[#FBF8F3] underline underline-offset-4 hover:text-white"
          @click="openOwnQuestions"
        >
          See how custom questions work
        </a>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { showChristmasBand } from '../lib/christmas'
import { track } from '../lib/analytics'

const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'https://tellmeyourstoryimproved.onrender.com'
const GIFT_LINK = '/gift?schedule=1&campaign=christmas&utm_source=homepage&utm_medium=band&utm_campaign=xmas_scheduled_gift'

const visible = showChristmasBand()

// "20% off" only when the server says so: the same check (giftDiscount in
// server.js, via /gift-campaign) that the gift page shows and checkout charges.
// Until it answers, or if it can't be reached, the button says "from £3.99".
const percent = ref(0)
const buttonText = computed(() =>
  percent.value > 0 ? `Schedule a gift — ${percent.value}% off until 31 Dec` : 'Schedule a gift — from £3.99',
)

// Opens the homepage FAQ answer about custom questions (there's no separate help page).
function openOwnQuestions() {
  track('xmas_band_click', { target: 'custom_questions' })
  const item = document.getElementById('own-questions') as HTMLDetailsElement | null
  if (item) item.open = true
}

onMounted(async () => {
  if (!visible) return
  try {
    const res = await fetch(`${SERVER_URL}/gift-campaign/christmas`)
    if (res.ok) percent.value = Number((await res.json()).percent) || 0
  } catch { /* keep "from £3.99" */ }
})
</script>
