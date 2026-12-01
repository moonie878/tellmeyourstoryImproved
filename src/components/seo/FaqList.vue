<template>
  <!--
    Visible FAQs. Pass the SAME array the page hands to faqPageSchema(), so the
    FAQPage schema only ever describes questions a reader can actually see.
    Schema for invisible content breaks Google's structured-data guidelines.
  -->
  <section class="px-5 py-14 sm:px-8" :aria-labelledby="headingId">
    <div class="mx-auto max-w-3xl">
      <h2 :id="headingId" class="faq-heading text-2xl font-bold text-stone-900 sm:text-3xl">{{ title }}</h2>
      <div class="mt-6 divide-y divide-stone-200 border-y border-stone-200">
        <details v-for="faq in faqs" :key="faq.q" class="py-5">
          <summary class="cursor-pointer list-none text-base font-semibold text-stone-900">{{ faq.q }}</summary>
          <p class="mt-3 text-base leading-7 text-stone-600">{{ faq.a }}</p>
        </details>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { Faq } from '../../lib/seoSchema'

withDefaults(defineProps<{ faqs: Faq[]; title?: string; headingId?: string }>(), {
  title: 'Frequently asked questions',
  headingId: 'faq-heading',
})
</script>

<style scoped>
.faq-heading { font-family: 'Playfair Display', Georgia, serif; }
</style>
