import { describe, expect, it } from 'vitest'
import { validatePack } from './schema'

const book = {
  id: 'test-1e',
  title: 'Test',
  authors: ['A'],
  groups: [{ id: 'g1', title: 'Part 1' }],
  chapters: [{ id: '01', number: 1, title: 'One', group: 'g1' }],
}
const chapter = {
  chapterId: '01',
  weight: 'light',
  summary: 'A short summary.',
  keyIdeas: [{ id: 'test-1e.01.k1', text: 'An idea.' }],
  cards: [
    { id: 'test-1e.01.c1', type: 'basic', front: 'Q?', back: 'A.', keyIdeaId: 'test-1e.01.k1' },
    { id: 'test-1e.01.c2', type: 'cloze', front: 'The {{c1::answer}}.' },
  ],
  quiz: [{ id: 'test-1e.01.q1', type: 'mcq', question: '?', options: ['x', 'y'], answer: 'x', explanation: 'because' }],
}

describe('validatePack', () => {
  it('accepts a valid pack', () => {
    const { pack, issues } = validatePack({ book, chapters: { '01.json': chapter } })
    expect(issues.filter((i) => i.level === 'error')).toEqual([])
    expect(pack?.chapters['01']?.cards).toHaveLength(2)
  })
  it('rejects duplicate ids, bad prefixes and dangling references', () => {
    const bad = {
      ...chapter,
      cards: [
        { id: 'test-1e.01.c1', type: 'basic', front: 'Q', back: 'A', keyIdeaId: 'nope' },
        { id: 'test-1e.01.c1', type: 'basic', front: 'Q', back: 'A' },
        { id: 'other.01.c3', type: 'cloze', front: 'no cloze' },
      ],
    }
    const { pack, issues } = validatePack({ book, chapters: { '01.json': bad } })
    expect(pack).toBeUndefined()
    const msgs = issues.map((i) => i.message).join('\n')
    expect(msgs).toMatch(/duplicate id/)
    expect(msgs).toMatch(/unknown key idea/)
    expect(msgs).toMatch(/should start with/)
    expect(msgs).toMatch(/needs \{\{c1::/)
  })
  it('warns, never fails, on unusual amounts for a core chapter', () => {
    const { pack, issues } = validatePack({ book, chapters: { '01.json': { ...chapter, weight: 'core' } } })
    expect(pack).toBeDefined()
    expect(issues.some((i) => i.level === 'warning' && /typical/.test(i.message))).toBe(true)
  })
  it('checks synthesis references', () => {
    const { issues } = validatePack({
      book,
      chapters: {},
      synthesis: { bookId: 'test-1e', items: [{ id: 'test-1e.s1', afterChapter: '09', chapterIds: ['01'], prompt: 'p' }] },
    })
    expect(issues.some((i) => /unknown chapter 09/.test(i.message))).toBe(true)
  })
})
