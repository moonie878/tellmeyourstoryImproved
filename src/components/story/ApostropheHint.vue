<template>
  <p v-if="suggestion" class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-600" role="status">
    <span>Did you mean <strong class="font-semibold text-stone-900">{{ suggestion }}</strong>?</span>
    <button
      type="button"
      class="inline-flex min-h-[32px] items-center rounded-full border border-[#7C5C3B] px-3 font-semibold text-[#7C5C3B] transition hover:bg-[#FAF7F4]"
      @click="emit('accept', suggestion)"
    >Use it</button>
  </p>
</template>

<script setup lang="ts">
// Suggests the missing apostrophe in a title ("Marks Life Story" →
// "Mark's Life Story"). Suggest only: nothing changes unless they tap "Use it".
import { computed } from 'vue'
import { suggestApostrophe } from '../../lib/titleHint'

const props = defineProps<{ title: string | null | undefined }>()
const emit = defineEmits<{ accept: [title: string] }>()

const suggestion = computed(() => suggestApostrophe(props.title))
</script>
