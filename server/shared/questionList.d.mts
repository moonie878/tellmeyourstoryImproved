// Types for questionList.mjs (used by the site's TypeScript).

export const CUSTOM_QUESTION_MAX_LENGTH: number
export const CUSTOM_QUESTIONS_PER_STORY: number

export interface QuestionListItem {
  id: string
  chapter: string
  /** The wording to show, print and save with a new answer. */
  question: string
  answer: string
  is_highlighted: boolean
  answered: boolean
  hidden: boolean
  isCustom: boolean
  reworded: boolean
  /** The story's current wording (what the owner edits). */
  currentText: string
  /** The standard wording, or null for the owner's own question. */
  standardText: string | null
  sortKey: number
}

export interface QuestionListInput {
  sections: Array<{ id: string; chapter?: string | null; question: string; order_index?: number | null }>
  overrides?: Array<{ section_id: string; hidden?: boolean | null; custom_text?: string | null; sort_key?: number | null }>
  customQuestions?: Array<{ id: string; chapter: string; question: string; sort_key: number; hidden?: boolean | null; created_at?: string | null }>
  answers?: Array<{ section_id: string; answer?: string | null; question_text?: string | null; is_highlighted?: boolean | null; updated_at?: string | null }>
}

export function buildQuestionList(input: QuestionListInput): QuestionListItem[]
export function visibleQuestions(list: QuestionListItem[]): QuestionListItem[]
export function bookQuestions(list: QuestionListItem[]): QuestionListItem[]
export function nextQuestion(list: QuestionListItem[], nextQuestionId?: string | null): QuestionListItem | null
export function pinnedNextQuestion(list: QuestionListItem[], nextQuestionId?: string | null): QuestionListItem | null
export function sortKeyAfter(list: QuestionListItem[], afterId: string): number
export function sortKeyEndOfChapter(list: QuestionListItem[], chapter: string): number
