<template>
  <!--
    One line for question guides whose readers may be shopping for a present.
    Search Console (Dec 2026): these guides get informational searches and the
    gift pages sit on pages 2–3, with almost no internal links pointing at them.
    Links go straight to final URLs (no redirects).
  -->
  <section class="px-5 pb-12 sm:px-8" data-test="gift-link-note">
    <p class="mx-auto max-w-2xl text-center text-[15px] leading-[1.8] text-[#5C534E]">
      Giving this as a present? You can send them a
      <router-link to="/gift" class="font-medium text-[#7C5C3B] underline underline-offset-2">life story book gift</router-link>:
      they answer by talking or typing, and it can become a printed book that plays their voice.
      Or see our guide to
      <router-link :to="guide.to" class="font-medium text-[#7C5C3B] underline underline-offset-2">{{ guide.label }}</router-link>.
    </p>
  </section>
</template>

<script setup lang="ts">
defineProps<{ guide: { to: string; label: string } }>()
</script>
