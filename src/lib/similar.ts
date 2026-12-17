/**
 * Offline "is there already a card like this?" check for Make card (spec 6.2): word overlap between a
 * Q&A pair and a chapter's cards, with filler words removed. Instant and needs no server.
 */

const STOPWORDS = new Set(
  `a an and are as at be been but by can could did do does for from had has have how i if in into is it its
  of on or so than that the their them then there these they this those to was we were what when where which
  while who whom why will with would you your about also any each just more most not only other over same
  some such very via vs versus e.g i.e`.split(/\s+/),
)

/** Lowercased content words, with markdown, cloze markers and code fences stripped and simple plurals folded. */
export function contentWords(text: string): Set<string> {
  const plain = text
    .replace(/\{\{c\d+::(.*?)(::.*?)?\}\}/g, '$1')
    .replace(/```[a-z]*\n?/gi, ' ')
    .toLowerCase()
  const out = new Set<string>()
  for (const raw of plain.split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOPWORDS.has(raw)) continue
    out.add(fold(raw))
  }
  return out
}

/** Fold common English suffixes so "replicas" matches "replica" and "writes" matches "write". */
function fold(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 4 && /(ss|sh|ch|x)es$/.test(w)) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1)
  return w
}

/** Dice coefficient: 2|A∩B| / (|A|+|B|), from 0 (nothing shared) to 1 (same words). */
export function overlap(a: Set<string>, b: Set<string>): { score: number; shared: number } {
  if (!a.size || !b.size) return { score: 0, shared: 0 }
  let shared = 0
  for (const w of a) if (b.has(w)) shared++
  return { score: (2 * shared) / (a.size + b.size), shared }
}

export interface Candidate {
  id: string
  front: string
  back: string
}

export const SIMILAR_THRESHOLD = 0.4

/**
 * Up to `max` cards whose words overlap the draft's enough to likely be the same card, best first.
 * The question is compared with each card's front, and question plus answer with front plus back;
 * the better of the two counts. A match needs at least two shared words, or one when the question
 * itself has only one or two content words.
 */
export function similarCards<T extends Candidate>(draft: { q: string; a: string }, cards: T[], max = 3, threshold = SIMILAR_THRESHOLD): T[] {
  const q = contentWords(draft.q)
  const qa = contentWords(`${draft.q} ${draft.a}`)
  const minShared = q.size <= 2 ? 1 : 2
  return cards
    .map((c) => {
      const byFront = overlap(q, contentWords(c.front))
      const byBoth = overlap(qa, contentWords(`${c.front} ${c.back}`))
      const best = byFront.score >= byBoth.score ? byFront : byBoth
      return { c, ...best }
    })
    .filter((m) => m.score >= threshold && m.shared >= minShared)
    .sort((x, y) => y.score - x.score)
    .slice(0, max)
    .map((m) => m.c)
}
