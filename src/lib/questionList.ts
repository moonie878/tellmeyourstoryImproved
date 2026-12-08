/**
 * Loads a story's question list in the browser.
 *
 * The rules (hidden, reworded, the owner's own questions, "send next", which
 * wording wins) live in server/shared/questionList.mjs, the same file the
 * server uses, so the editor, the dashboard's print pricing, the book and the
 * storyteller's weekly email can never disagree about a story's questions.
 */
import { supabase } from './supabase'
import {
  buildQuestionList, visibleQuestions, bookQuestions, nextQuestion, pinnedNextQuestion,
  sortKeyAfter, sortKeyEndOfChapter, CUSTOM_QUESTION_MAX_LENGTH, CUSTOM_QUESTIONS_PER_STORY,
  type QuestionListItem,
} from '../../server/shared/questionList.mjs'

export {
  buildQuestionList, visibleQuestions, bookQuestions, nextQuestion, pinnedNextQuestion,
  sortKeyAfter, sortKeyEndOfChapter, CUSTOM_QUESTION_MAX_LENGTH, CUSTOM_QUESTIONS_PER_STORY,
}
export type { QuestionListItem }

export interface LoadedQuestionList {
  project: { id: string; story_type: string; next_question_id: string | null }
  /** Every question, hidden ones included, in order. */
  list: QuestionListItem[]
  /** What can be asked. */
  visible: QuestionListItem[]
  /** What goes in the book: visible and answered. */
  book: QuestionListItem[]
  next: QuestionListItem | null
  pinnedNext: QuestionListItem | null
  /** Non-empty answers on ANY question, hidden included (the free limit counts these). */
  answeredCount: number
}

/** A story's questions, as the signed-in owner. Throws if anything fails to load. */
export async function loadQuestionList(projectId: string): Promise<LoadedQuestionList> {
  const { data: project, error: projectErr } = await supabase
    .from('story_projects')
    .select('id, story_type, next_question_id')
    .eq('id', projectId)
    .single()
  if (projectErr || !project) throw new Error(projectErr?.message || 'Story not found')

  const [sectionsRes, overridesRes, customRes, answersRes] = await Promise.all([
    supabase.from('story_sections')
      .select('id, chapter, question, order_index')
      .eq('story_type', project.story_type)
      .order('order_index', { ascending: true }),
    supabase.from('project_question_overrides')
      .select('section_id, hidden, custom_text, sort_key')
      .eq('project_id', projectId),
    supabase.from('project_custom_questions')
      .select('id, chapter, question, sort_key, hidden, created_at')
      .eq('project_id', projectId),
    supabase.from('story_answers')
      .select('section_id, answer, question_text, is_highlighted, updated_at')
      .eq('project_id', projectId),
  ])
  for (const r of [sectionsRes, overridesRes, customRes, answersRes]) {
    if (r.error) throw new Error(r.error.message)
  }

  const answers = answersRes.data || []
  const list = buildQuestionList({
    sections: sectionsRes.data || [],
    overrides: overridesRes.data || [],
    customQuestions: customRes.data || [],
    answers,
  })

  return {
    project,
    list,
    visible: visibleQuestions(list),
    book: bookQuestions(list),
    next: nextQuestion(list, project.next_question_id),
    pinnedNext: pinnedNextQuestion(list, project.next_question_id),
    answeredCount: answers.filter((a) => a.answer && a.answer.trim()).length,
  }
}

/** The shape the editor and the exports use (StorySection). */
export function toSection(q: QuestionListItem) {
  return { id: q.id, chapter: q.chapter, question: q.question, answer: q.answer, is_highlighted: q.is_highlighted }
}
