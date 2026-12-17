import { describe, expect, it } from 'vitest'
import { cardTypeLabel, clozeBack, clozeFront } from './cloze'
import { grade, humanInterval, newCard, previewIntervals, Rating } from './srs'

describe('srs', () => {
  it('good answers push the due date out', () => {
    const now = new Date('2026-01-01T10:00:00Z')
    let c = newCard(now)
    let t = now
    for (let i = 0; i < 4; i++) {
      c = grade(c, Rating.Good, t)
      t = new Date(c.due)
    }
    expect(c.reps).toBe(4)
    expect(new Date(c.due).getTime() - now.getTime()).toBeGreaterThan(7 * 86_400_000)
  })
  it('again counts a lapse once in review', () => {
    const now = new Date('2026-01-01T10:00:00Z')
    let c = grade(newCard(now), Rating.Easy, now)
    c = grade(c, Rating.Again, new Date(c.due))
    expect(c.lapses).toBe(1)
  })
  it('previews an interval per button', () => {
    const p = previewIntervals(newCard())
    expect(Object.keys(p)).toHaveLength(4)
  })
  it('formats intervals', () => {
    expect(humanInterval(5 * 60_000)).toBe('5m')
    expect(humanInterval(3 * 86_400_000)).toBe('3d')
  })
})

describe('cloze', () => {
  it('hides and reveals', () => {
    const t = 'Writes go to the {{c1::leader}} first.'
    expect(clozeFront(t)).toBe('Writes go to the **[…]** first.')
    expect(clozeBack(t)).toBe('Writes go to the **leader** first.')
    expect(clozeFront('{{c1::B-tree::index}}')).toBe('**[index]**')
  })
})

describe('cardTypeLabel', () => {
  it('names card types in plain words, never "cloze"', () => {
    expect(cardTypeLabel('cloze')).toBe('Fill in the blank')
    expect(cardTypeLabel('basic')).toBe('Question')
    expect(cardTypeLabel('mystery')).toBe('mystery')
  })
})
