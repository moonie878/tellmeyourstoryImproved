// Tests for the shared "question list" function (server/shared/questionList.mjs).
//
//   npm run test:questions

import assert from 'node:assert/strict'
import {
  buildQuestionList, visibleQuestions, bookQuestions, nextQuestion, pinnedNextQuestion,
  sortKeyAfter, sortKeyEndOfChapter,
} from '../server/shared/questionList.mjs'

let passed = 0
let failed = 0
function test(name, fn) {
  try {
    fn()
    passed++
    console.log(`  ok   ${name}`)
  } catch (err) {
    failed++
    console.log(`  FAIL ${name}\n       ${err.message.split('\n').join('\n       ')}`)
  }
}

// A small story type: two chapters, five questions (ids are uuids in real life).
const sections = [
  { id: 's1', chapter: 'Childhood', question: 'Where were you born?', order_index: 1 },
  { id: 's2', chapter: 'Childhood', question: 'Who were your best friends?', order_index: 2 },
  { id: 's3', chapter: 'Childhood', question: 'What did you do at weekends?', order_index: 3 },
  { id: 's4', chapter: 'Work', question: 'What was your first job?', order_index: 10 },
  { id: 's5', chapter: 'Work', question: 'Who was your best boss?', order_index: 11 },
]
const ids = (list) => list.map((q) => q.id)

/**
 * What the code did before this change, copied from StoryEditorView
 * (loadSections + loadAnswers), DashboardView.mergeSectionWithAnswer and
 * server.js storytellerContext / nextUnanswered.
 */
function oldBehaviour(sectionRows, answerRows) {
  const ordered = [...sectionRows].sort((a, b) => a.order_index - b.order_index)
  const merged = ordered.map((s) => {
    const a = answerRows.find((x) => String(x.section_id) === String(s.id))
    return {
      id: s.id, chapter: s.chapter,
      question: (a?.question_text || '').trim() || s.question,
      answer: a?.answer || '',
    }
  })
  const answered = new Set(answerRows.filter((a) => a.answer && a.answer.trim()).map((a) => a.section_id))
  return { merged, next: ordered.find((s) => !answered.has(s.id)) || null }
}

console.log('\nNo customisations: exactly as before')

test('no answers: all questions, standard wording, in order', () => {
  const list = buildQuestionList({ sections })
  assert.deepEqual(ids(list), ['s1', 's2', 's3', 's4', 's5'])
  assert.deepEqual(list.map((q) => q.question), sections.map((s) => s.question))
  assert.equal(nextQuestion(list).id, 's1')
})

test('matches the old merge, answers, wording and next question, on varied data', () => {
  const answers = [
    { section_id: 's1', answer: 'Southampton', question_text: 'Where were you born, and when?' }, // old wording kept
    { section_id: 's2', answer: '', question_text: 'Old wording, empty answer' },                // empty row with a saved wording
    { section_id: 's4', answer: '  ', question_text: null },                                      // whitespace only
    { section_id: 's5', answer: 'Mr Jones', question_text: '' },                                  // answered before snapshots existed
  ]
  const list = buildQuestionList({ sections: [...sections].reverse(), answers }) // order must come from order_index
  const old = oldBehaviour(sections, answers)
  assert.deepEqual(
    list.map((q) => ({ id: q.id, chapter: q.chapter, question: q.question, answer: q.answer })),
    old.merged,
  )
  assert.equal(nextQuestion(list)?.id, old.next?.id)
  assert.deepEqual(ids(bookQuestions(list)), ['s1', 's5'])
  assert.deepEqual(ids(visibleQuestions(list)), ids(list))
})

console.log('\nOne hidden')

test('a hidden question is left out of what is asked and what is printed', () => {
  const list = buildQuestionList({
    sections,
    overrides: [{ section_id: 's2', hidden: true }],
    answers: [{ section_id: 's1', answer: 'Here', question_text: 'Where were you born?' }],
  })
  assert.deepEqual(ids(visibleQuestions(list)), ['s1', 's3', 's4', 's5'])
  assert.equal(nextQuestion(list).id, 's3')
  assert.ok(list.find((q) => q.id === 's2').hidden, 'still in the full list, so it can be unhidden')
})

test('a hidden ANSWERED question keeps its answer but leaves the book', () => {
  const list = buildQuestionList({
    sections,
    overrides: [{ section_id: 's1', hidden: true }],
    answers: [{ section_id: 's1', answer: 'Here', question_text: 'Where were you born?' }],
  })
  assert.deepEqual(ids(bookQuestions(list)), [])
  assert.equal(list.find((q) => q.id === 's1').answer, 'Here')
})

console.log('\nOne reworded')

test('an unanswered question shows the rewording, for this story only', () => {
  const list = buildQuestionList({
    sections,
    overrides: [{ section_id: 's4', custom_text: 'What was your first job, Dad?' }],
  })
  const q = list.find((x) => x.id === 's4')
  assert.equal(q.question, 'What was your first job, Dad?')
  assert.equal(q.standardText, 'What was your first job?')
  assert.ok(q.reworded)
  assert.equal(buildQuestionList({ sections }).find((x) => x.id === 's4').question, 'What was your first job?')
})

test('a rewording beats a wording saved with an EMPTY answer', () => {
  const list = buildQuestionList({
    sections,
    overrides: [{ section_id: 's4', custom_text: 'New wording' }],
    answers: [{ section_id: 's4', answer: '', question_text: 'What was your first job?' }],
  })
  assert.equal(list.find((x) => x.id === 's4').question, 'New wording')
})

console.log('\nAn answered question reworded later keeps its answered wording')

test('answered wording wins over a later rewording, everywhere', () => {
  const list = buildQuestionList({
    sections,
    overrides: [{ section_id: 's1', custom_text: 'Reworded after the answer' }],
    answers: [{ section_id: 's1', answer: 'Southampton', question_text: 'Where were you born?' }],
  })
  const q = list.find((x) => x.id === 's1')
  assert.equal(q.question, 'Where were you born?')
  assert.equal(bookQuestions(list)[0].question, 'Where were you born?')
})

test('same for the owner\'s own question edited after it was answered', () => {
  const list = buildQuestionList({
    sections,
    customQuestions: [{ id: 'c1', chapter: 'Work', question: 'Edited later', sort_key: 10.5 }],
    answers: [{ section_id: 'c1', answer: 'An answer', question_text: 'As first asked' }],
  })
  assert.equal(list.find((x) => x.id === 'c1').question, 'As first asked')
})

console.log('\nA custom question sent next')

test('a custom question placed after one, and pinned as next', () => {
  const base = buildQuestionList({ sections, answers: [{ section_id: 's1', answer: 'x' }] })
  const key = sortKeyAfter(base, 's4')
  assert.ok(key > 10 && key < 11, `key ${key} should sit between 10 and 11`)
  const custom = { id: 'c1', chapter: 'Work', question: 'Tell me about the shipyard', sort_key: key, created_at: '2026-12-08T10:00:00Z' }
  const list = buildQuestionList({ sections, customQuestions: [custom], answers: [{ section_id: 's1', answer: 'x' }] })
  assert.deepEqual(ids(list), ['s1', 's2', 's3', 's4', 'c1', 's5'])
  assert.equal(nextQuestion(list).id, 's2', 'without a pin: first unanswered, as before')
  assert.equal(nextQuestion(list, 'c1').id, 'c1', 'with the pin: the custom question')
  assert.equal(pinnedNextQuestion(list, 'c1').id, 'c1')
  assert.equal(list.find((q) => q.id === 'c1').isCustom, true)
})

test('the pin is ignored once that question is answered or hidden', () => {
  const custom = { id: 'c1', chapter: 'Work', question: 'Shipyard?', sort_key: 10.5 }
  const answered = buildQuestionList({ sections, customQuestions: [custom], answers: [{ section_id: 'c1', answer: 'Yes' }] })
  assert.equal(nextQuestion(answered, 'c1').id, 's1')
  assert.equal(pinnedNextQuestion(answered, 'c1'), null)
  const hidden = buildQuestionList({ sections, customQuestions: [{ ...custom, hidden: true }] })
  assert.equal(nextQuestion(hidden, 'c1').id, 's1')
})

test('an answered custom question goes in the book with its answer', () => {
  const custom = { id: 'c1', chapter: 'Work', question: 'Shipyard?', sort_key: 10.5 }
  const list = buildQuestionList({ sections, customQuestions: [custom], answers: [{ section_id: 'c1', answer: 'Yes', question_text: 'Shipyard?' }] })
  assert.deepEqual(bookQuestions(list).map((q) => [q.id, q.question, q.answer]), [['c1', 'Shipyard?', 'Yes']])
})

console.log('\nPlacement')

test('end of chapter goes after the last question in that chapter', () => {
  const list = buildQuestionList({ sections })
  const key = sortKeyEndOfChapter(list, 'Childhood')
  assert.ok(key > 3 && key < 10)
  const lastKey = sortKeyEndOfChapter(list, 'Work')
  assert.ok(lastKey > 11)
})

test('two questions added after the same one keep the order they were added', () => {
  const base = buildQuestionList({ sections })
  const k1 = sortKeyAfter(base, 's1')
  const withFirst = buildQuestionList({ sections, customQuestions: [{ id: 'c1', chapter: 'Childhood', question: 'A', sort_key: k1 }] })
  const k2 = sortKeyAfter(withFirst, 'c1')
  const both = buildQuestionList({ sections, customQuestions: [
    { id: 'c1', chapter: 'Childhood', question: 'A', sort_key: k1 },
    { id: 'c2', chapter: 'Childhood', question: 'B', sort_key: k2 },
  ] })
  assert.deepEqual(ids(both), ['s1', 'c1', 'c2', 's2', 's3', 's4', 's5'])
})

test('a moved standard question uses its override sort_key', () => {
  const list = buildQuestionList({ sections, overrides: [{ section_id: 's5', sort_key: 0.5 }] })
  assert.deepEqual(ids(list), ['s5', 's1', 's2', 's3', 's4'])
})

console.log(`\n${passed} passed, ${failed} failed\n`)
process.exit(failed ? 1 : 0)
