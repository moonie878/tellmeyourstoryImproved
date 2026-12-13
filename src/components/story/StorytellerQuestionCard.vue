<template>
  <!--
    The greeting and question card the storyteller sees on /tell/:token.
    Used by StorytellerView (the real page, with the microphone and answer box
    in the slot) and by SendFirstQuestion (the preview, `compact`), so the
    preview always shows exactly the words they will get.
  -->
  <div>
    <div class="text-center">
      <p :class="compact ? 'text-base text-stone-700' : 'text-lg text-stone-700'">
        <template v-if="justSaved">Thank you — that's saved. Here's the next one.</template>
        <template v-else>Hello {{ storytellerName || 'there' }}. A question from {{ fromName }}:</template>
      </p>
      <p v-if="answeredSoFar === 0" class="mt-1 text-stone-500" :class="compact ? 'text-sm' : 'text-base'">
        Start wherever you like. There's no rush, and you can stop any time.
      </p>
      <p v-else class="mt-1 text-stone-500" :class="compact ? 'text-sm' : 'text-base'">
        {{ answeredSoFar }} {{ answeredSoFar === 1 ? 'story' : 'stories' }} saved so far
      </p>
    </div>

    <div class="mt-5 rounded-3xl bg-white shadow-sm" :class="compact ? 'p-5' : 'p-6 sm:p-8'">
      <p class="font-medium uppercase tracking-[0.18em] text-[#86664A]" :class="compact ? 'text-xs' : 'text-sm'">{{ chapter || 'Your story' }}</p>
      <h1
        class="mt-3 font-display font-bold leading-snug text-stone-900"
        :class="compact ? 'text-xl' : 'text-2xl sm:text-3xl'"
      >{{ question }}</h1>
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  storytellerName: string
  fromName: string
  chapter?: string | null
  question: string
  answeredSoFar?: number
  justSaved?: boolean
  compact?: boolean
}>(), { chapter: null, answeredSoFar: 0, justSaved: false, compact: false })
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
</style>
