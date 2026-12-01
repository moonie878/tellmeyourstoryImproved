<template>
  <main class="bg-white">

    <!-- Hero -->
    <section class="bg-[#F5F0E8] px-5 py-16 sm:px-8 sm:py-20">
      <div class="mx-auto max-w-3xl text-center">
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#86664A]">Guides</p>
        <h1 class="mt-4 font-display text-3xl font-bold leading-tight text-stone-900 sm:text-4xl md:text-5xl">
          Helping you capture a life story
        </h1>
        <p class="mx-auto mt-5 max-w-xl text-base leading-7 text-stone-600">
          Questions to ask, how to record them, gift ideas, and honest comparisons —
          everything we've written for families keeping a loved one's story.
        </p>

        <!-- Jump to a section -->
        <nav class="mt-8 flex flex-wrap justify-center gap-2" aria-label="Guide topics">
          <a
            v-for="group in groups"
            :key="group.id"
            :href="`#${group.id}`"
            class="inline-flex min-h-[44px] items-center rounded-full border border-[#E8DDD0] bg-white px-4 text-sm font-medium text-stone-700 transition hover:border-[#7C5C3B] hover:text-[#7C5C3B]"
          >
            {{ group.title }}
          </a>
        </nav>
      </div>
    </section>

    <!-- Groups -->
    <div class="px-5 py-14 sm:px-8 sm:py-16">
      <div class="mx-auto max-w-5xl space-y-16">
        <section v-for="group in groups" :id="group.id" :key="group.id" class="scroll-mt-24" :aria-labelledby="`${group.id}-title`">
          <h2 :id="`${group.id}-title`" class="font-display text-2xl font-bold text-stone-900 sm:text-3xl">{{ group.title }}</h2>
          <p class="mt-2 max-w-2xl text-base text-stone-600">{{ group.intro }}</p>

          <ul class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <li v-for="guide in group.guides" :key="guide.to">
              <router-link
                :to="guide.to"
                class="group flex h-full flex-col rounded-2xl border border-stone-200 p-5 transition hover:border-[#7C5C3B] hover:shadow-sm"
              >
                <span class="text-base font-semibold text-stone-900 group-hover:text-[#7C5C3B]">{{ guide.title }}</span>
                <span class="mt-2 text-sm leading-6 text-stone-600">{{ guide.summary }}</span>
                <span class="mt-auto pt-3 text-sm font-medium text-[#7C5C3B]" aria-hidden="true">Read →</span>
              </router-link>
            </li>
          </ul>
        </section>
      </div>
    </div>

    <!-- Lead magnet + CTA -->
    <section class="bg-[#1C1917] px-5 py-16 text-center sm:px-8 sm:py-20">
      <h2 class="font-display text-2xl font-bold text-white sm:text-3xl">Ready to start their story?</h2>
      <p class="mx-auto mt-4 max-w-lg text-base leading-7 text-stone-300">
        Answer 5 guided questions free — type or speak — and see how it feels. No card needed.
      </p>
      <div class="mt-8 flex flex-wrap justify-center gap-3">
        <router-link to="/register" class="inline-flex min-h-[48px] items-center rounded-full bg-[#C4A882] px-7 text-sm font-semibold text-[#1C1917] transition hover:opacity-90">
          Try 5 questions free →
        </router-link>
        <router-link to="/resources/50-questions-printable" class="inline-flex min-h-[48px] items-center rounded-full border border-white/25 px-7 text-sm font-medium text-white transition hover:bg-white/10">
          Get the free 50-question printable
        </router-link>
      </div>
    </section>

  </main>
</template>

<script setup lang="ts">
import { useSeo } from '../composables/useSeo'
import { GUIDE_GROUPS } from '../data/guides'

// The list lives in src/data/guides.ts — shared with GuideFooter and the schema.
const groups = GUIDE_GROUPS

useSeo({
  title: 'Life Story Guides — Questions, How-Tos and Gift Ideas',
  description: 'Every guide in one place: questions to ask parents and grandparents, how to record their stories, gift ideas, honest comparisons, and later-life guides.',
  schema: {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Life story guides',
    url: 'https://tellmeyourstory.uk/guides',
    hasPart: groups.flatMap((g) =>
      g.guides.map((guide) => ({ '@type': 'WebPage', name: guide.title, url: `https://tellmeyourstory.uk${guide.to}` })),
    ),
  },
})
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
</style>