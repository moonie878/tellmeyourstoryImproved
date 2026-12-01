<template>
  <!--
    Shown under every guide listed in src/data/guides.ts (rendered by App.vue).

    1. Who wrote it and when it was last updated. Google's guidance for topics
       like bereavement, dementia and end of life leans hard on "who is behind
       this and why should I trust them", and AI answer engines prefer sources
       that name an author. The Article schema in useSeo.ts says the same thing
       in machine-readable form.
    2. Related guides from the same topic. Every guide links to the next few in
       its group, so no guide is left with no links pointing at it.
  -->
  <aside v-if="hit" class="border-t border-stone-200 bg-[#FAF7F4] px-5 py-12 sm:px-8" aria-label="About this guide">
    <div class="mx-auto max-w-4xl">
      <div v-if="!hit.guide.ownByline" class="rounded-2xl border border-[#E8DDD0] bg-white p-6">
        <p class="text-xs font-medium uppercase tracking-[0.18em] text-[#86664A]">About this guide</p>
        <p class="mt-3 text-sm leading-6 text-stone-700">
          Written by
          <router-link to="/my-story" class="font-semibold text-stone-900 underline decoration-stone-300 underline-offset-4 hover:text-[#7C5C3B]">Mark</router-link>,
          founder of Tell Me Your Story. Mark built it after years of heart problems left him wanting his own
          children to have his stories — and his voice — whatever happens. He lives in Southampton.
        </p>
        <p v-if="dates" class="mt-2 text-xs text-stone-500">
          Last updated <time :datetime="dates.modified">{{ formatDate(dates.modified) }}</time>
        </p>
      </div>

      <div v-if="related.length" :class="hit.guide.ownByline ? '' : 'mt-10'">
        <h2 class="font-display text-xl font-bold text-stone-900 sm:text-2xl">More on {{ hit.group.title.toLowerCase() }}</h2>
        <ul class="mt-5 grid gap-3 sm:grid-cols-2">
          <li v-for="guide in related" :key="guide.to">
            <router-link
              :to="guide.to"
              class="group block h-full rounded-2xl border border-stone-200 bg-white p-4 transition hover:border-[#7C5C3B]"
            >
              <span class="text-sm font-semibold text-stone-900 group-hover:text-[#7C5C3B]">{{ guide.title }}</span>
              <span class="mt-1 block text-sm leading-6 text-stone-600">{{ guide.summary }}</span>
            </router-link>
          </li>
        </ul>
        <p class="mt-5 text-sm">
          <router-link to="/guides" class="font-medium text-[#7C5C3B] underline underline-offset-4 hover:no-underline">See every guide →</router-link>
        </p>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { findGuide, relatedGuides } from '../../data/guides'
import { getPageDates, normalisePath } from '../../composables/useSeo'

const route = useRoute()
const path = computed(() => normalisePath(route.path))
const hit = computed(() => findGuide(path.value))
const related = computed(() => relatedGuides(path.value, 6))
const dates = computed(() => getPageDates(path.value))

function formatDate(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
</style>
