/**
 * Flashcard practice for one chapter, sorted like Quizlet's Flashcards mode: each card goes to
 * Know or Still learning. When a round ends, the next round is just the Still learning cards,
 * until you know them all. Practice is separate from the FSRS schedule (spec 6.3), so it never
 * changes when a card comes up in Review.
 */
export type Sort = 'know' | 'learning'

export interface Practice<C extends { id: string }> {
  /** 1 for the first pass over the cards, 2 for the first Still learning round, and so on. */
  round: number
  /** Cards left in this round, current card first. */
  queue: C[]
  /** How many cards this round started with. */
  roundSize: number
  /** Ids sorted into Know, in any round. */
  known: string[]
  /** Cards sorted into Still learning this round: the next round. */
  learning: C[]
  /** This round's sorts, newest last, for undo. */
  history: { card: C; sort: Sort }[]
}

export type Random = () => number

/** Fisher-Yates shuffle. Returns a new array. */
export function shuffle<T>(xs: readonly T[], random: Random = Math.random): T[] {
  const out = [...xs]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function startPractice<C extends { id: string }>(cards: readonly C[], opts: { shuffle?: boolean; random?: Random } = {}): Practice<C> {
  const queue = opts.shuffle ? shuffle(cards, opts.random) : [...cards]
  return { round: 1, queue, roundSize: queue.length, known: [], learning: [], history: [] }
}

/** Sort the current card. Does nothing once the round is over. */
export function sortCard<C extends { id: string }>(p: Practice<C>, sort: Sort): Practice<C> {
  const [card, ...rest] = p.queue
  if (!card) return p
  return {
    ...p,
    queue: rest,
    known: sort === 'know' ? [...p.known, card.id] : p.known,
    learning: sort === 'learning' ? [...p.learning, card] : p.learning,
    history: [...p.history, { card, sort }],
  }
}

/** Take back the last sort of this round and show that card again. */
export function undoSort<C extends { id: string }>(p: Practice<C>): Practice<C> {
  const last = p.history[p.history.length - 1]
  if (!last) return p
  return {
    ...p,
    queue: [last.card, ...p.queue],
    known: last.sort === 'know' ? p.known.filter((id) => id !== last.card.id) : p.known,
    learning: last.sort === 'learning' ? p.learning.filter((c) => c.id !== last.card.id) : p.learning,
    history: p.history.slice(0, -1),
  }
}

/** Reorder the cards left in this round. */
export function shuffleRest<C extends { id: string }>(p: Practice<C>, random?: Random): Practice<C> {
  return { ...p, queue: shuffle(p.queue, random) }
}

export const roundDone = (p: Practice<{ id: string }>) => p.queue.length === 0

/** 1-based position of the current card in this round. */
export const position = (p: Practice<{ id: string }>) => p.roundSize - p.queue.length + 1

/** Start the next round with this round's Still learning cards. */
export function nextRound<C extends { id: string }>(p: Practice<C>, opts: { shuffle?: boolean; random?: Random } = {}): Practice<C> {
  const queue = opts.shuffle ? shuffle(p.learning, opts.random) : p.learning
  return { round: p.round + 1, queue, roundSize: queue.length, known: p.known, learning: [], history: [] }
}

/** Cards worth practicing in a chapter: everything but suspended cards, optionally starred only. */
export function practiceCards<C extends { state?: { suspended?: boolean; starred?: boolean } }>(cards: readonly C[], starredOnly = false): C[] {
  return cards.filter((c) => !c.state?.suspended && (!starredOnly || c.state?.starred))
}
