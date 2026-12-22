const CHOSUNG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
const SYLLABLE_START = 0xac00
const SYLLABLE_END = 0xd7a3
// Each initial consonant covers 21 vowels x 28 finals
const SYLLABLES_PER_CHOSUNG = 588

// "키 뷰어" -> "ㅋ ㅂㅇ"; other characters are kept as-is
export const toChosung = (text: string) =>
  Array.from(text, (char) => {
    const code = char.charCodeAt(0)
    if (code < SYLLABLE_START || code > SYLLABLE_END) return char
    return CHOSUNG[Math.floor((code - SYLLABLE_START) / SYLLABLES_PER_CHOSUNG)]
  }).join("")

// A query typed only with initial consonants, e.g. "ㅋㅂㅇ"
export const isChosungQuery = (query: string) => /^[ㄱ-ㅎ\s]+$/.test(query) && /[ㄱ-ㅎ]/.test(query)

// Search key for consonant queries: initials with whitespace removed
export const toChosungKey = (text: string) => toChosung(text).replace(/\s+/g, "")

// Spaces, hyphens and the like, which people leave out or add ("key viewer" for KeyViewer)
const compact = (text: string) => text.replace(/[ \t_.-]+/g, "")

// Matches when every word of the query is somewhere in the text, or the whole query is once spaces are
// ignored; by initial consonants when the query is all consonants (chosungHaystack comes from toChosungKey)
export function matchesQuery(haystack: string, chosungHaystack: string, query: string) {
  if (isChosungQuery(query)) return chosungHaystack.includes(query.replace(/\s+/g, ""))
  if (query.split(/\s+/).every((word) => haystack.includes(word))) return true
  const joined = compact(query)
  return joined.length > 1 && compact(haystack).includes(joined)
}
