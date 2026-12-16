// Suggests the missing apostrophe in a title like "Marks Life Story".
//
// Suggest only: the title is never changed unless the person taps to accept.
// It only looks at titles that start with a single name followed by a book
// word ("Marks Story", "Mums Memories"), and it leaves alone names that end
// in s themselves ("James Story", "Doris Story"), because there it can't tell
// a name from a missing apostrophe.

const BOOK_WORDS = [
  'life story', 'story', 'stories', 'life', 'memories', 'memoir', 'memoirs', 'book',
  'journal', 'legacy', 'keepsake', 'recollections', 'tale', 'years',
]

/** Names that really do end in s — "James Story" is not "Jame's Story". */
const NAMES_ENDING_IN_S = new Set([
  'james', 'charles', 'agnes', 'frances', 'miles', 'jules', 'moses', 'hughes', 'ines',
  'dolores', 'mercedes', 'des', 'les', 'wes', 'thomas', 'nicholas', 'douglas', 'lucas',
  'elias', 'silas', 'jonas', 'tobias', 'andreas', 'matthias', 'tomas', 'lukas', 'niklas',
  'nikolas', 'barnabas', 'zacharias', 'dallas', 'gladys', 'emrys', 'rhys', 'dilys',
  'glenys', 'carys', 'gwladys', 'idris',
])

/** The title with the apostrophe added, or null if it looks fine or can't be sure. */
export function suggestApostrophe(title: string | null | undefined): string | null {
  const t = (title || '').trim()
  const m = t.match(/^(\S+)\s+(.+)$/)
  if (!m) return null
  const [, word, rest] = m
  const restLower = rest.toLowerCase()
  if (!BOOK_WORDS.some((w) => restLower === w || restLower.startsWith(`${w} `))) return null

  const lower = word.toLowerCase()
  if (!/^[a-zÀ-ɏ-]+s$/i.test(word)) return null     // must end in a bare "s"
  if (word.length < 3) return null
  if (NAMES_ENDING_IN_S.has(lower)) return null
  // -ss, -us, -is: Ross, Marcus, Doris — almost always the name itself.
  if (/(ss|us|is)$/i.test(word)) return null

  return `${word.slice(0, -1)}'s ${rest}`
}
