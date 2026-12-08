<template>
  <main class="min-h-screen bg-[#F5F0E8] px-4 pb-24 pt-8 sm:px-6">
    <div class="mx-auto max-w-2xl">

      <router-link :to="`/story/${projectId}`" class="text-sm font-medium text-[#7C5C3B] hover:underline">
        ← Back to the story
      </router-link>

      <h1 class="mt-4 font-display text-2xl font-bold text-stone-900 sm:text-3xl">Customise questions</h1>
      <p class="mt-2 text-sm leading-6 text-stone-600">
        Reword, hide or add questions, and choose what's sent next. Changes apply to
        <strong>{{ storyTitle || 'this story' }}</strong> only.
      </p>

      <p v-if="loading" class="mt-10 text-sm text-stone-500">Loading questions…</p>
      <p v-else-if="loadError" class="mt-10 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{{ loadError }}</p>

      <template v-else>
        <!-- Status line for every action, read out by screen readers -->
        <p
          v-if="message"
          role="status"
          aria-live="polite"
          class="sticky top-3 z-10 mt-6 rounded-xl px-4 py-3 text-sm shadow-sm"
          :class="messageIsError ? 'bg-red-50 text-red-700' : 'bg-white text-stone-700'"
        >{{ message }}</p>

        <!-- What the storyteller gets next -->
        <section class="mt-6 rounded-2xl border border-[#E8DDD0] bg-white p-4">
          <p class="text-[11px] font-medium uppercase tracking-[0.18em] text-[#9C7C5C]">Next to send</p>
          <p v-if="next" class="mt-1.5 text-base leading-7 text-stone-900">{{ next.question }}</p>
          <p v-else class="mt-1.5 text-sm text-stone-500">Every question has been answered.</p>
          <p class="mt-1 text-xs text-stone-500">
            <template v-if="pinnedNext">You chose this one. </template>
            <template v-else>The first unanswered question. </template>
            Use "Send next" on any unanswered question to change it.
          </p>
          <button
            v-if="pinnedNext"
            type="button"
            class="mt-2 text-sm font-medium text-[#7C5C3B] underline underline-offset-2"
            :disabled="busy"
            @click="setNext(null)"
          >Go back to the usual order</button>
        </section>

        <p class="mt-4 text-xs text-stone-500">
          Your own questions: {{ customCount }} of {{ CUSTOM_QUESTIONS_PER_STORY }}.
        </p>

        <!-- Chapters -->
        <section v-for="group in chapters" :key="group.chapter" class="mt-8">
          <h2 class="font-display text-lg font-bold text-stone-900">{{ group.chapter || 'Your story' }}</h2>

          <ul class="mt-3 space-y-3">
            <li
              v-for="q in group.questions"
              :key="q.id"
              class="rounded-2xl border bg-white p-4"
              :class="q.hidden ? 'border-dashed border-stone-300 opacity-75' : 'border-[#E8DDD0]'"
            >
              <!-- Badges -->
              <div class="flex flex-wrap gap-1.5">
                <span v-if="next && q.id === next.id" class="badge bg-[#7C5C3B] text-white">Next to send</span>
                <span v-if="q.isCustom" class="badge bg-[#F5F0E8] text-[#7C5C3B]">Your question</span>
                <span v-if="q.reworded" class="badge bg-[#F5F0E8] text-[#7C5C3B]">Reworded</span>
                <span v-if="q.answered" class="badge bg-green-50 text-green-800">Answered</span>
                <span v-if="q.hidden" class="badge bg-stone-100 text-stone-600">Hidden</span>
              </div>

              <!-- Reading -->
              <template v-if="editingId !== q.id">
                <p class="mt-2 text-base leading-7 text-stone-900">{{ q.question }}</p>
                <p v-if="q.answered" class="mt-1 text-xs text-stone-500">
                  Answered, so the wording can't be changed.
                </p>
                <p v-if="q.hidden && q.answered" class="mt-1 text-xs text-stone-500">
                  Its answer is kept but left out of the book while it's hidden.
                </p>

                <div class="mt-3 flex flex-wrap gap-2">
                  <button v-if="!q.answered" type="button" class="action" :disabled="busy" @click="startEdit(q)">Edit</button>
                  <button type="button" class="action" :disabled="busy" @click="toggleHidden(q)">
                    {{ q.hidden ? 'Unhide' : 'Hide' }}
                  </button>
                  <button
                    v-if="!q.answered && !q.hidden && !(pinnedNext && pinnedNext.id === q.id)"
                    type="button" class="action" :disabled="busy" @click="setNext(q.id)"
                  >Send next</button>
                  <button v-if="q.isCustom" type="button" class="action action-danger" :disabled="busy" @click="removeCustom(q)">Delete</button>
                </div>
              </template>

              <!-- Editing -->
              <form v-else class="mt-2" @submit.prevent="saveEdit(q)">
                <label :for="`edit-${q.id}`" class="text-xs font-medium text-stone-700">Question</label>
                <textarea
                  :id="`edit-${q.id}`"
                  v-model="editText"
                  rows="3"
                  :maxlength="CUSTOM_QUESTION_MAX_LENGTH"
                  class="field"
                />
                <p class="mt-1 text-right text-[11px] text-stone-400">{{ editText.trim().length }}/{{ CUSTOM_QUESTION_MAX_LENGTH }}</p>
                <p v-if="q.standardText && q.reworded" class="mt-1 text-xs text-stone-500">
                  Original: "{{ q.standardText }}"
                </p>
                <div class="mt-2 flex flex-wrap gap-2">
                  <button type="submit" class="action action-primary" :disabled="busy || !editText.trim()">Save</button>
                  <button type="button" class="action" :disabled="busy" @click="cancelEdit">Cancel</button>
                  <button
                    v-if="q.standardText && q.reworded"
                    type="button" class="action" :disabled="busy" @click="useOriginal(q)"
                  >Use the original wording</button>
                </div>
              </form>
            </li>
          </ul>

          <!-- Add your own -->
          <div class="mt-3">
            <button
              v-if="addingChapter !== group.chapter"
              type="button"
              class="action w-full justify-center border-dashed py-3"
              :disabled="busy || customCount >= CUSTOM_QUESTIONS_PER_STORY"
              @click="startAdd(group.chapter)"
            >+ Add your own question</button>

            <form v-else class="rounded-2xl border border-[#7C5C3B] bg-white p-4" @submit.prevent="saveAdd(group)">
              <label :for="`add-${group.chapter}`" class="text-xs font-medium text-stone-700">Your question</label>
              <textarea
                :id="`add-${group.chapter}`"
                v-model="addText"
                rows="3"
                :maxlength="CUSTOM_QUESTION_MAX_LENGTH"
                placeholder="What do you remember about…"
                class="field"
              />
              <p class="mt-1 text-right text-[11px] text-stone-400">{{ addText.trim().length }}/{{ CUSTOM_QUESTION_MAX_LENGTH }}</p>

              <label :for="`place-${group.chapter}`" class="mt-2 block text-xs font-medium text-stone-700">Where should it go?</label>
              <select :id="`place-${group.chapter}`" v-model="addPlacement" class="field">
                <option value="next">Send it next</option>
                <option value="end">At the end of this chapter</option>
                <option value="after">After a question I choose</option>
              </select>

              <template v-if="addPlacement === 'after'">
                <label :for="`after-${group.chapter}`" class="mt-2 block text-xs font-medium text-stone-700">After</label>
                <select :id="`after-${group.chapter}`" v-model="addAfterId" class="field">
                  <option v-for="o in group.questions" :key="o.id" :value="o.id">{{ shorten(o.question) }}</option>
                </select>
              </template>

              <div class="mt-3 flex flex-wrap gap-2">
                <button type="submit" class="action action-primary" :disabled="busy || !addText.trim()">Add question</button>
                <button type="button" class="action" :disabled="busy" @click="addingChapter = null">Cancel</button>
              </div>
            </form>
          </div>
        </section>
      </template>
    </div>
  </main>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '../lib/supabase'
import { useSeo } from '../composables/useSeo'
import {
  loadQuestionList, sortKeyAfter, sortKeyEndOfChapter,
  CUSTOM_QUESTION_MAX_LENGTH, CUSTOM_QUESTIONS_PER_STORY,
  type QuestionListItem,
} from '../lib/questionList'

useSeo({ title: 'Customise questions | Tell Me Your Story', description: 'Choose the questions for your story.' })

const route = useRoute()
const projectId = route.params.id as string

const loading = ref(true)
const loadError = ref('')
const busy = ref(false)
const message = ref('')
const messageIsError = ref(false)

const storyTitle = ref('')
const list = ref<QuestionListItem[]>([])
const next = ref<QuestionListItem | null>(null)
const pinnedNext = ref<QuestionListItem | null>(null)

const editingId = ref<string | null>(null)
const editText = ref('')
const addingChapter = ref<string | null>(null)
const addText = ref('')
const addPlacement = ref<'next' | 'end' | 'after'>('end')
const addAfterId = ref('')

/** Chapters in story order, hidden questions shown in place so they can be unhidden. */
const chapters = computed(() => {
  const groups: { chapter: string; questions: QuestionListItem[] }[] = []
  for (const q of list.value) {
    const last = groups[groups.length - 1]
    if (last && last.chapter === q.chapter) last.questions.push(q)
    else {
      const existing = groups.find((g) => g.chapter === q.chapter)
      if (existing) existing.questions.push(q)
      else groups.push({ chapter: q.chapter, questions: [q] })
    }
  }
  return groups
})

const customCount = computed(() => list.value.filter((q) => q.isCustom).length)

function say(text: string, isError = false) {
  message.value = text
  messageIsError.value = isError
}

function shorten(text: string, max = 70) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

async function load() {
  const [{ data: project }, loaded] = await Promise.all([
    supabase.from('story_projects').select('title').eq('id', projectId).maybeSingle(),
    loadQuestionList(projectId),
  ])
  storyTitle.value = project?.title || ''
  list.value = loaded.list
  next.value = loaded.next
  pinnedNext.value = loaded.pinnedNext
}

/** Runs a change, then reloads so the page always shows what's saved. */
async function run(action: () => Promise<string | void>) {
  if (busy.value) return
  busy.value = true
  say('')
  try {
    const done = await action()
    await load()
    if (done) say(done)
  } catch (err) {
    say(err instanceof Error ? err.message : 'Something went wrong. Please try again.', true)
    await load().catch(() => {})
  } finally {
    busy.value = false
  }
}

function check(result: { error: { message: string } | null }) {
  if (result.error) throw new Error(friendly(result.error.message))
}

function friendly(text: string) {
  if (/at most 50/i.test(text)) return `A story can have at most ${CUSTOM_QUESTIONS_PER_STORY} of its own questions.`
  if (/check constraint/i.test(text)) return `Please keep questions between 1 and ${CUSTOM_QUESTION_MAX_LENGTH} characters.`
  return 'That could not be saved. Please try again.'
}

function cleanText(text: string) {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!t) throw new Error('Please type a question.')
  if (t.length > CUSTOM_QUESTION_MAX_LENGTH) throw new Error(`Please keep it under ${CUSTOM_QUESTION_MAX_LENGTH} characters.`)
  return t
}

/** The latest saved state of one question (it may have been answered since the page loaded). */
async function fresh(id: string) {
  const loaded = await loadQuestionList(projectId)
  const q = loaded.list.find((x) => x.id === id)
  if (!q) throw new Error('That question no longer exists.')
  return q
}

// ── Edit wording ──────────────────────────────────────────────────────────────
function startEdit(q: QuestionListItem) {
  editingId.value = q.id
  editText.value = q.currentText
  addingChapter.value = null
}

function cancelEdit() {
  editingId.value = null
  editText.value = ''
}

function saveEdit(q: QuestionListItem) {
  run(async () => {
    const text = cleanText(editText.value)
    const latest = await fresh(q.id)
    if (latest.answered) throw new Error('That question has just been answered, so its wording can\'t change.')
    const now = new Date().toISOString()
    if (q.isCustom) {
      check(await supabase.from('project_custom_questions').update({ question: text, updated_at: now }).eq('id', q.id))
    } else {
      // Back to exactly the original wording = no rewording at all.
      const customText = text === (q.standardText || '').trim() ? null : text
      check(await supabase.from('project_question_overrides').upsert(
        { project_id: projectId, section_id: q.id, custom_text: customText, updated_at: now },
        { onConflict: 'project_id,section_id' },
      ))
    }
    cancelEdit()
    return 'Question updated.'
  })
}

function useOriginal(q: QuestionListItem) {
  run(async () => {
    check(await supabase.from('project_question_overrides').upsert(
      { project_id: projectId, section_id: q.id, custom_text: null, updated_at: new Date().toISOString() },
      { onConflict: 'project_id,section_id' },
    ))
    cancelEdit()
    return 'Back to the original wording.'
  })
}

// ── Hide / unhide ────────────────────────────────────────────────────────────
function toggleHidden(q: QuestionListItem) {
  const hide = !q.hidden
  if (hide && q.answered && !window.confirm('This question has an answer. Hiding it keeps the answer but leaves it out of the book until you unhide it. Hide it?')) return
  run(async () => {
    const now = new Date().toISOString()
    if (q.isCustom) {
      check(await supabase.from('project_custom_questions').update({ hidden: hide, updated_at: now }).eq('id', q.id))
    } else {
      check(await supabase.from('project_question_overrides').upsert(
        { project_id: projectId, section_id: q.id, hidden: hide, updated_at: now },
        { onConflict: 'project_id,section_id' },
      ))
    }
    return hide ? 'Hidden. It won\'t be asked.' : 'Unhidden.'
  })
}

// ── Send next ────────────────────────────────────────────────────────────────
function setNext(id: string | null) {
  run(async () => {
    check(await supabase.from('story_projects').update({ next_question_id: id }).eq('id', projectId))
    return id ? 'That question will be sent next.' : 'Back to the usual order.'
  })
}

// ── Add your own ─────────────────────────────────────────────────────────────
function startAdd(chapter: string) {
  addingChapter.value = chapter
  addText.value = ''
  addPlacement.value = 'end'
  const inChapter = chapters.value.find((g) => g.chapter === chapter)?.questions || []
  addAfterId.value = inChapter[inChapter.length - 1]?.id || ''
  cancelEdit()
}

function saveAdd(group: { chapter: string; questions: QuestionListItem[] }) {
  run(async () => {
    const text = cleanText(addText.value)
    const sortKey = addPlacement.value === 'after' && addAfterId.value
      ? sortKeyAfter(list.value, addAfterId.value)
      : sortKeyEndOfChapter(list.value, group.chapter)

    const { data, error } = await supabase
      .from('project_custom_questions')
      .insert({ project_id: projectId, chapter: group.chapter, question: text, sort_key: sortKey })
      .select('id')
      .single()
    if (error) throw new Error(friendly(error.message))

    if (addPlacement.value === 'next') {
      check(await supabase.from('story_projects').update({ next_question_id: data.id }).eq('id', projectId))
    }
    addingChapter.value = null
    addText.value = ''
    return addPlacement.value === 'next' ? 'Added, and it will be sent next.' : 'Question added.'
  })
}

// ── Delete your own ──────────────────────────────────────────────────────────
// A question with an answer, a recording or a photo is hidden instead, so
// nothing anyone said is ever lost.
function removeCustom(q: QuestionListItem) {
  if (!window.confirm('Delete this question?')) return
  run(async () => {
    const latest = await fresh(q.id)
    const [rec, img] = await Promise.all([
      supabase.from('voice_recordings').select('id', { count: 'exact', head: true }).eq('project_id', projectId).eq('section_id', q.id),
      supabase.from('story_images').select('id', { count: 'exact', head: true }).eq('project_id', projectId).eq('section_id', q.id),
    ])
    const hasContent = latest.answered || (rec.count || 0) > 0 || (img.count || 0) > 0

    if (hasContent) {
      check(await supabase.from('project_custom_questions')
        .update({ hidden: true, updated_at: new Date().toISOString() }).eq('id', q.id))
      return 'This question has an answer, so it\'s been hidden instead. The answer is kept but won\'t appear in the book. Unhide it to bring it back.'
    }

    // Nothing on it: remove any empty answer row, then the question.
    await supabase.from('story_answers').delete().eq('project_id', projectId).eq('section_id', q.id)
    check(await supabase.from('project_custom_questions').delete().eq('id', q.id))
    if (pinnedNext.value?.id === q.id) {
      await supabase.from('story_projects').update({ next_question_id: null }).eq('id', projectId)
    }
    return 'Question deleted.'
  })
}

onMounted(async () => {
  try {
    await load()
  } catch {
    loadError.value = 'Could not load the questions. Please refresh the page.'
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.font-display { font-family: 'Playfair Display', Georgia, serif; }
.badge { display: inline-block; border-radius: 100px; padding: 2px 9px; font-size: 11px; font-weight: 500; }
/* Real buttons, at least 44px tall for a thumb. */
.action {
  display: inline-flex; align-items: center; min-height: 44px;
  border: 1px solid #E7E5E4; border-radius: 100px; background: white;
  padding: 0 16px; font-size: 14px; font-weight: 500; color: #44403C;
}
.action:hover:not(:disabled) { border-color: #7C5C3B; color: #7C5C3B; }
.action:disabled { opacity: 0.5; cursor: not-allowed; }
.action-primary { background: #7C5C3B; border-color: #7C5C3B; color: white; }
.action-primary:hover:not(:disabled) { color: white; opacity: 0.9; }
.action-danger { color: #B91C1C; }
/* 16px so iOS doesn't zoom in when a field is tapped. */
.field {
  margin-top: 6px; width: 100%; border: 1px solid #E7E5E4; border-radius: 12px;
  background: #FAFAF9; padding: 10px 14px; font-size: 16px; line-height: 1.5; color: #1C1917;
}
.field:focus { outline: none; border-color: #7C5C3B; box-shadow: 0 0 0 1px rgba(124, 92, 59, 0.3); }
</style>
