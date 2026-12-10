/**
 * Forgiving comparison of a typed guess against a song's name.
 *
 * Both strings are reduced to lowercase letters and digits, so case, spaces,
 * punctuation and symbols don't matter ("RED HEART", "red-heart" and
 * "Red Heart!" are all the same). The guess then counts as a match if it is
 * at least `threshold` similar, allowing for typos.
 */
export function isFuzzyMatch(guess: string, answer: string, threshold = 0.8) {
  const a = normalize(guess)
  const b = normalize(answer)
  if (a === '' || b === '') return false
  return similarity(a, b) >= threshold
}

// "Born to be "BAU"DOL☆★" -> "borntobebaudol"
export function normalize(text: string) {
  return text
    .normalize('NFKD') // splits accents off letters and turns full-width ＡＢＣ into ABC
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '') // keep letters (any script) and digits only
}

// 1 for identical strings, down to 0 for nothing in common.
export function similarity(a: string, b: string) {
  return 1 - levenshtein(a, b) / Math.max(a.length, b.length)
}

// Fewest single-character insertions, deletions or substitutions turning a into b.
function levenshtein(a: string, b: string) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost)
    }
    previous = current
  }
  return previous[b.length]
}
