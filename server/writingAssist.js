// Writing helper suggestions from Groq, with one retry when the reply is cut
// off or isn't the JSON list we asked for. gpt-oss-20b spends part of
// max_tokens on its own reasoning, so 300 sometimes cut the list mid-string
// ("Unterminated string in JSON").

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions'
const MAX_TOKENS = 1000

/** The list of suggestion strings in a reply, or null if it can't be read. */
function parseSuggestions(raw) {
  if (typeof raw !== 'string') return null
  const cleaned = raw.replace(/```json|```/g, '').trim()
  const tries = [cleaned]
  // Some replies wrap the list in a sentence: try the bracketed part too.
  const start = cleaned.indexOf('[')
  const end = cleaned.lastIndexOf(']')
  if (start >= 0 && end > start) tries.push(cleaned.slice(start, end + 1))
  for (const t of tries) {
    try {
      const list = JSON.parse(t)
      if (Array.isArray(list)) {
        const strings = list.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim())
        if (strings.length) return strings.slice(0, 3)
      }
    } catch { /* try the next form */ }
  }
  return null
}

/**
 * Asks Groq for suggestions, at most twice. Resolves to { suggestions } or
 * { error } where error is 'failed' (Groq refused or was unreachable) or
 * 'unreadable' (both replies were cut off or not a list).
 */
async function getSuggestions({ prompt, apiKey, fetchImpl = fetch, log = console }) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    let response
    try {
      response = await fetchImpl(GROQ_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: 'openai/gpt-oss-20b',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.7,
          max_tokens: MAX_TOKENS,
        }),
      })
    } catch (err) {
      log.error(`Writing assist: Groq unreachable (try ${attempt}):`, err.message)
      continue
    }
    if (!response.ok) {
      log.error(`Writing assist: Groq ${response.status} (try ${attempt}):`, (await response.text().catch(() => '')).slice(0, 300))
      if (response.status === 429 || response.status >= 500) continue
      return { error: 'failed' }
    }
    const data = await response.json().catch(() => null)
    const choice = data?.choices?.[0]
    const suggestions = parseSuggestions(choice?.message?.content)
    if (suggestions) return { suggestions }
    log.warn(`Writing assist: unreadable reply (try ${attempt}, finish_reason ${choice?.finish_reason || 'unknown'})`)
  }
  return { error: 'unreadable' }
}

module.exports = { getSuggestions, parseSuggestions, MAX_TOKENS }
