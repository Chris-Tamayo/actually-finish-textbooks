import { describe, expect, it } from 'vitest'
import { nextRound, position, practiceCards, roundDone, shuffle, shuffleRest, sortCard, startPractice, undoSort } from './flashcards'

const cards = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
const ids = (xs: { id: string }[]) => xs.map((c) => c.id)
/** A fixed sequence of random numbers, so shuffles are repeatable. */
const seq = (...xs: number[]) => {
  let i = 0
  return () => xs[i++ % xs.length]
}

describe('flashcard practice', () => {
  it('starts in order, or shuffled when asked', () => {
    expect(ids(startPractice(cards).queue)).toEqual(['a', 'b', 'c', 'd'])
    const s = startPractice(cards, { shuffle: true, random: seq(0) })
    expect(ids(s.queue).sort()).toEqual(['a', 'b', 'c', 'd'])
    expect(ids(s.queue)).not.toEqual(['a', 'b', 'c', 'd'])
    expect(s.roundSize).toBe(4)
  })

  it('sorts cards into Know and Still learning and tracks the position', () => {
    let p = startPractice(cards)
    expect(position(p)).toBe(1)
    p = sortCard(p, 'know')
    p = sortCard(p, 'learning')
    expect(position(p)).toBe(3)
    expect(p.known).toEqual(['a'])
    expect(ids(p.learning)).toEqual(['b'])
    expect(ids(p.queue)).toEqual(['c', 'd'])
  })

  it('ends a round when every card is sorted, and ignores sorts after that', () => {
    let p = startPractice(cards.slice(0, 1))
    p = sortCard(p, 'know')
    expect(roundDone(p)).toBe(true)
    expect(sortCard(p, 'learning')).toBe(p)
  })

  it('undoes the last sort and shows that card again', () => {
    let p = startPractice(cards)
    p = sortCard(p, 'know')
    p = sortCard(p, 'learning')
    p = undoSort(p)
    expect(ids(p.queue)).toEqual(['b', 'c', 'd'])
    expect(p.learning).toEqual([])
    p = undoSort(p)
    expect(ids(p.queue)).toEqual(['a', 'b', 'c', 'd'])
    expect(p.known).toEqual([])
    expect(undoSort(p)).toBe(p)
  })

  it('runs the next round on the Still learning cards only, keeping what you know', () => {
    let p = startPractice(cards)
    for (const s of ['know', 'learning', 'know', 'learning'] as const) p = sortCard(p, s)
    p = nextRound(p)
    expect(p.round).toBe(2)
    expect(ids(p.queue)).toEqual(['b', 'd'])
    expect(p.roundSize).toBe(2)
    expect(p.known).toEqual(['a', 'c'])
    expect(p.learning).toEqual([])
    // Undo doesn't reach back into the last round.
    expect(undoSort(p)).toBe(p)
    p = sortCard(sortCard(p, 'know'), 'know')
    expect(roundDone(p)).toBe(true)
    expect(p.learning).toEqual([])
    expect(p.known).toEqual(['a', 'c', 'b', 'd'])
  })

  it('shuffles only the cards left in the round', () => {
    let p = sortCard(startPractice(cards), 'know')
    p = shuffleRest(p, seq(0))
    expect(ids(p.queue).sort()).toEqual(['b', 'c', 'd'])
    expect(p.known).toEqual(['a'])
  })

  it('shuffle keeps every item and leaves the input alone', () => {
    const xs = [1, 2, 3, 4, 5]
    const out = shuffle(xs, seq(0.9, 0.1, 0.5))
    expect([...out].sort()).toEqual(xs)
    expect(xs).toEqual([1, 2, 3, 4, 5])
  })

  it('practices every card but suspended ones, or only starred ones', () => {
    const cs = [{ id: 'a' }, { id: 'b', state: { suspended: true } }, { id: 'c', state: { starred: true } }, { id: 'd', state: { starred: true, suspended: true } }]
    expect(ids(practiceCards(cs))).toEqual(['a', 'c'])
    expect(ids(practiceCards(cs, true))).toEqual(['c'])
  })
})
