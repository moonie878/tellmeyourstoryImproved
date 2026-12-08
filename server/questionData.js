/*
 * questionData.js — loads a story's question list on the server.
 *
 * The rules live in shared/questionList.mjs (also used by the site). It's an
 * ES module and this server is CommonJS, so it's loaded with import(), which
 * works on every Node version Render might run (require() of an ES module
 * needs Node 22.12+, which isn't confirmed there).
 */

let modulePromise = null
/** The shared module, loaded once. */
function questionListModule() {
  if (!modulePromise) modulePromise = import('./shared/questionList.mjs')
  return modulePromise
}

/**
 * Everything about one story's questions.
 * @returns {Promise<{ project, list, visible, book, next, pinnedNext, answers } | null>}
 *   null if the story doesn't exist.
 */
async function loadQuestionList(supabaseAdmin, projectId) {
  const ql = await questionListModule()

  const { data: project, error: projectErr } = await supabaseAdmin
    .from('story_projects')
    .select('id, user_id, title, story_type, next_question_id')
    .eq('id', projectId)
    .maybeSingle()
  if (projectErr) throw new Error(`Story load failed: ${projectErr.message}`)
  if (!project) return null

  const [sectionsRes, overridesRes, customRes, answersRes] = await Promise.all([
    supabaseAdmin.from('story_sections')
      .select('id, chapter, question, order_index')
      .eq('story_type', project.story_type)
      .order('order_index', { ascending: true }),
    supabaseAdmin.from('project_question_overrides')
      .select('section_id, hidden, custom_text, sort_key')
      .eq('project_id', project.id),
    supabaseAdmin.from('project_custom_questions')
      .select('id, chapter, question, sort_key, hidden, created_at')
      .eq('project_id', project.id),
    supabaseAdmin.from('story_answers')
      .select('section_id, answer, question_text, is_highlighted, updated_at')
      .eq('project_id', project.id),
  ])
  for (const r of [sectionsRes, overridesRes, customRes, answersRes]) {
    if (r.error) throw new Error(`Question list load failed: ${r.error.message}`)
  }

  const answers = answersRes.data || []
  const list = ql.buildQuestionList({
    sections: sectionsRes.data || [],
    overrides: overridesRes.data || [],
    customQuestions: customRes.data || [],
    answers,
  })

  return {
    project,
    list,
    visible: ql.visibleQuestions(list),
    book: ql.bookQuestions(list),
    next: ql.nextQuestion(list, project.next_question_id),
    pinnedNext: ql.pinnedNextQuestion(list, project.next_question_id),
    answers,
  }
}

/**
 * The text of a question by id, for the emails that quote one when the
 * answer has no saved wording: a standard question, else the owner's own.
 */
async function questionTextById(supabaseAdmin, sectionId) {
  if (!sectionId) return ''
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(sectionId))
  if (!isUuid) return ''
  const { data: standard } = await supabaseAdmin
    .from('story_sections').select('question').eq('id', sectionId).maybeSingle()
  if (standard?.question) return standard.question
  const { data: custom } = await supabaseAdmin
    .from('project_custom_questions').select('question').eq('id', sectionId).maybeSingle()
  return custom?.question || ''
}

module.exports = { loadQuestionList, questionTextById, questionListModule }
