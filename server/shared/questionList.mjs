/*
 * questionList.mjs — the ONE definition of "this story's question list".
 *
 * Used by the site (src/lib/questionList.ts), the server
 * (server/questionData.js, loaded with import()) and the tests
 * (scripts/test-question-list.mjs). Plain JavaScript, no imports, no I/O:
 * callers fetch the rows and pass them in.
 *
 * A story's questions are:
 *   the standard questions for its story type (story_sections),
 *   minus the ones it has hidden          (project_question_overrides.hidden),
 *   with its rewording applied            (project_question_overrides.custom_text),
 *   plus its own questions                (project_custom_questions),
 *   in its chosen order                   (sort_key, else order_index).
 *
 * Wording rule (unchanged for stories with no customisations):
 *   - answered (non-empty answer): the wording it was answered under
 *     (story_answers.question_text), whatever has changed since;
 *   - otherwise the story's rewording, then any saved wording, then the
 *     standard text.
 * With no rewording that is "saved wording, else today's text": exactly the
 * rule the editor, the book, the storyteller page and the share page used
 * before this file existed.
 */

export const CUSTOM_QUESTION_MAX_LENGTH = 300
export const CUSTOM_QUESTIONS_PER_STORY = 50

const trimmed = (value) => (typeof value === 'string' ? value.trim() : '')
const asTime = (value) => (value ? new Date(value).getTime() || 0 : 0)

/**
 * @param {object}   input
 * @param {object[]} input.sections         story_sections rows for the story type
 * @param {object[]} [input.overrides]      project_question_overrides rows
 * @param {object[]} [input.customQuestions] project_custom_questions rows
 * @param {object[]} [input.answers]        story_answers rows for the story
 * @returns {object[]} every question, hidden ones included, in order
 */
export function buildQuestionList({ sections = [], overrides = [], customQuestions = [], answers = [] }) {
  const overrideById = new Map(overrides.map((o) => [String(o.section_id), o]))

  // One answer per question. If there are ever two, the newest wins (as the
  // editor meant to). story_answers is unique per story and question, so it
  // shouldn't happen.
  const answerById = new Map()
  for (const a of answers) {
    const key = String(a.section_id)
    const prev = answerById.get(key)
    if (!prev || asTime(a.updated_at) > asTime(prev.updated_at)) answerById.set(key, a)
  }

  const items = []

  sections.forEach((s, index) => {
    const id = String(s.id)
    const o = overrideById.get(id)
    const reworded = trimmed(o?.custom_text)
    items.push(item({
      id,
      chapter: s.chapter,
      standardText: s.question,
      currentText: reworded || s.question,
      reworded: Boolean(reworded),
      hidden: Boolean(o?.hidden),
      isCustom: false,
      sortKey: numberOr(o?.sort_key, numberOr(s.order_index, index)),
      tieBreak: [0, numberOr(s.order_index, index), id],
      answer: answerById.get(id),
    }))
  })

  for (const c of customQuestions) {
    const id = String(c.id)
    items.push(item({
      id,
      chapter: c.chapter,
      standardText: null,
      currentText: c.question,
      reworded: false,
      hidden: Boolean(c.hidden),
      isCustom: true,
      sortKey: numberOr(c.sort_key, Number.MAX_SAFE_INTEGER),
      tieBreak: [1, asTime(c.created_at), id],
      answer: answerById.get(id),
    }))
  }

  items.sort((a, b) => a.sortKey - b.sortKey || compareTie(a._tie, b._tie))
  return items.map(({ _tie, ...rest }) => rest)
}

function item({ id, chapter, standardText, currentText, reworded, hidden, isCustom, sortKey, tieBreak, answer }) {
  const answerText = answer?.answer || ''
  const answered = Boolean(trimmed(answerText))
  const saved = trimmed(answer?.question_text)
  const current = trimmed(currentText)
  // The owner's own wording (a rewording, or their own question) beats a
  // wording saved with an EMPTY answer; only a real answer locks the wording.
  const ownerWording = reworded || isCustom
  return {
    id,
    chapter: chapter || '',
    // The wording to show, print and save with a new answer.
    question: (answered && saved) || (ownerWording ? current : '') || saved || current,
    answer: answerText,
    is_highlighted: Boolean(answer?.is_highlighted),
    answered,
    hidden,
    isCustom,
    reworded,
    // What the owner would edit: the story's current wording before any answer.
    currentText: current,
    standardText: standardText ?? null,
    sortKey,
    _tie: tieBreak,
  }
}

function numberOr(value, fallback) {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback
}

function compareTie(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (a[i] < b[i]) return -1
    if (a[i] > b[i]) return 1
  }
  return 0
}

/** Everything that can be asked: the list minus hidden questions. */
export function visibleQuestions(list) {
  return list.filter((q) => !q.hidden)
}

/** What goes in the book, the PDF, the share page: visible and answered. */
export function bookQuestions(list) {
  return list.filter((q) => !q.hidden && q.answered)
}

/**
 * The question the storyteller gets next: the story's "send this next" choice
 * if it's still unanswered and not hidden, otherwise the first unanswered
 * visible question (what the weekly email has always sent).
 */
export function nextQuestion(list, nextQuestionId = null) {
  if (nextQuestionId) {
    const pinned = list.find((q) => q.id === String(nextQuestionId))
    if (pinned && !pinned.hidden && !pinned.answered) return pinned
  }
  return list.find((q) => !q.hidden && !q.answered) || null
}

/** The "send next" question, only while it's still in effect. */
export function pinnedNextQuestion(list, nextQuestionId = null) {
  if (!nextQuestionId) return null
  const pinned = list.find((q) => q.id === String(nextQuestionId))
  return pinned && !pinned.hidden && !pinned.answered ? pinned : null
}

/** sort_key that puts a new question straight after `afterId`. */
export function sortKeyAfter(list, afterId) {
  const index = list.findIndex((q) => q.id === String(afterId))
  if (index === -1) return sortKeyAtEnd(list)
  const here = list[index].sortKey
  const following = list[index + 1]?.sortKey
  if (following === undefined) return here + 1
  return following > here ? (here + following) / 2 : here
}

/** sort_key that puts a new question at the end of `chapter`. */
export function sortKeyEndOfChapter(list, chapter) {
  const inChapter = list.filter((q) => q.chapter === chapter)
  if (!inChapter.length) return sortKeyAtEnd(list)
  return sortKeyAfter(list, inChapter[inChapter.length - 1].id)
}

function sortKeyAtEnd(list) {
  return list.length ? list[list.length - 1].sortKey + 1 : 0
}
