import { describe, expect, it } from 'vitest'
import { advance, comesBackThisSession, LEARN_AHEAD_MS } from './session'

describe('review session', () => {
  it('drops graded cards that are due later', () => {
    expect(advance(['a', 'b', 'c'], 'a2', false)).toEqual(['b', 'c'])
  })
  it('re-inserts short-step cards a few places later, or at the end', () => {
    expect(advance(['a', 'b', 'c', 'd', 'e'], 'a2', true)).toEqual(['b', 'c', 'd', 'a2', 'e'])
    expect(advance(['a', 'b'], 'a2', true)).toEqual(['b', 'a2'])
    expect(advance(['a'], 'a2', true)).toEqual(['a2'])
  })
  it('learn-ahead window', () => {
    const now = new Date('2027-01-01T10:00:00Z')
    expect(comesBackThisSession(new Date(now.getTime() + 60_000).toISOString(), now)).toBe(true)
    expect(comesBackThisSession(new Date(now.getTime() + LEARN_AHEAD_MS + 1).toISOString(), now)).toBe(false)
  })
})
