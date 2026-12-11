<template>
  <!--
    For people who searched "tell me your story book / journal / mum" (our
    biggest search group, Search Console Dec 2026) and were expecting the
    fill-in journals. Says plainly what's different, and points to the full
    comparison. Prices come from printPricing.ts so they can't drift.
  -->
  <section class="bg-[#F5F0E8] px-5 pb-14 pt-4 sm:px-8 sm:pb-16" data-test="journal-band">
    <div class="mx-auto max-w-4xl rounded-3xl border border-[#E8DDD0] bg-white p-7 sm:p-10">
      <p class="text-[11px] font-medium uppercase tracking-[0.2em] text-[#9C7C5C]">Looking for a Tell Me Your Story journal?</p>
      <h2 class="mt-3 font-display text-2xl font-bold leading-tight tracking-[-0.02em] text-[#1C1917] sm:text-3xl">
        This is the Tell Me Your Story book that plays their voice
      </h2>
      <ul class="mt-6 grid gap-4 sm:grid-cols-3">
        <li v-for="point in points" :key="point.title" class="rounded-2xl bg-[#FAF7F4] p-4">
          <p class="text-sm font-semibold text-[#1C1917]">{{ point.title }}</p>
          <p class="mt-1 text-sm leading-6 text-[#5C534E]">{{ point.body }}</p>
        </li>
      </ul>
      <p class="mt-6 text-sm text-[#5C534E]">
        5 questions free, no card. Printed book from £{{ printFrom }} including UK delivery.
      </p>
      <div class="mt-5 flex flex-wrap items-center gap-3">
        <router-link
          to="/register"
          class="rounded-full bg-[#7C5C3B] px-7 py-3 text-sm font-semibold text-white transition hover:opacity-90"
        >Start free</router-link>
        <router-link
          to="/tell-me-your-story-journal-alternative"
          class="rounded-full border border-[#D6CFC8] px-6 py-3 text-sm font-medium text-[#1C1917] transition hover:bg-[#F5F0E8]"
        >Compare it with a fill-in journal</router-link>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { PRINTED_BOOK_FROM_PRICE } from '../../lib/printPricing'

const printFrom = PRINTED_BOOK_FROM_PRICE.toFixed(2)

const points = [
  { title: 'They can talk instead of write', body: 'Tap the microphone and speak. The words are typed up for them, and the recording is kept.' },
  { title: 'Nothing lost in a drawer', body: 'Answers are saved as they go, and the family can order as many printed copies as they like.' },
  { title: 'Their voice in the book', body: 'Every recorded story gets a QR code in the printed book that plays them telling it.' },
]
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
</style>
