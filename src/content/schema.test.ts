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
  it('accepts an optional preview and warns when it grows into a summary', () => {
    const ok = validatePack({ book, chapters: { '01.json': { ...chapter, preview: 'Three short sentences. Framing only. No detail.' } } })
    expect(ok.pack?.chapters['01']?.preview).toBe('Three short sentences. Framing only. No detail.')
    expect(ok.issues.some((i) => /preview/.test(i.message))).toBe(false)
    const long = validatePack({ book, chapters: { '01.json': { ...chapter, preview: Array(95).fill('word').join(' ') } } })
    expect(long.pack).toBeDefined()
    expect(long.issues.some((i) => i.level === 'warning' && /preview: 95 words/.test(i.message))).toBe(true)
    expect(validatePack({ book, chapters: { '01.json': { ...chapter, preview: '' } } }).pack).toBeUndefined()
  })
  it('accepts a valid ISBN-13 and rejects a bad one', () => {
    expect(validatePack({ book: { ...book, isbn: '9781449373320' }, chapters: {} }).pack?.book.isbn).toBe('9781449373320')
    const bad = validatePack({ book: { ...book, isbn: '978-1449373320' }, chapters: {} })
    expect(bad.pack).toBeUndefined()
    expect(bad.issues.some((i) => /ISBN-13/.test(i.message))).toBe(true)
  })
  it('checks synthesis references', () => {
    const { issues } = validatePack({
      book,
      chapters: {},
      synthesis: { bookId: 'test-1e', items: [{ id: 'test-1e.s1', afterChapter: '09', chapterIds: ['01'], prompt: 'p' }] },
    })
    expect(issues.some((i) => /unknown chapter 09/.test(i.message))).toBe(true)
  })

  it('accepts author compare tables and checks their ids and cell counts', () => {
    const table = {
      id: 'test-1e.01.t1',
      title: 'B-tree vs LSM-tree',
      columns: ['Writes', 'Reads'],
      rows: [
        { label: 'B-tree', cells: ['In place', 'Fast'] },
        { label: 'LSM-tree', cells: ['Sequential', 'Check several segments'] },
      ],
    }
    const ok = validatePack({ book, chapters: { '01.json': { ...chapter, compareTables: [table] } } })
    expect(ok.issues.filter((i) => i.level === 'error')).toEqual([])
    expect(ok.pack?.chapters['01']?.compareTables[0].rows[1].label).toBe('LSM-tree')
    // Defaults to no tables.
    expect(validatePack({ book, chapters: { '01.json': chapter } }).pack?.chapters['01']?.compareTables).toEqual([])

    const bad = { ...table, id: 'test-1e.01.x1', rows: [table.rows[0], { label: 'LSM-tree', cells: ['Sequential'] }] }
    const res = validatePack({ book, chapters: { '01.json': { ...chapter, compareTables: [bad] } } })
    const msgs = res.issues.map((i) => i.message).join('\n')
    expect(msgs).toMatch(/should start with test-1e\.01\.t/)
    expect(msgs).toMatch(/has 1 cells for 2 columns/)
  })

  it('accepts chapter word counts and sections, and warns when they disagree', () => {
    const withSections = (words: number) => ({
      ...book,
      chapters: [{ ...book.chapters[0], words, sections: [{ title: 'Intro', level: 1, words: 400, page: 'xii' }, { title: 'Details', level: 2, words: 600 }] }],
    })
    const ok = validatePack({ book: withSections(1000), chapters: {} })
    expect(ok.issues).toEqual([])
    expect(ok.pack?.book.chapters[0].sections?.[1]).toMatchObject({ title: 'Details', level: 2, words: 600 })
    const off = validatePack({ book: withSections(2000), chapters: {} })
    expect(off.issues.map((i) => i.message).join()).toMatch(/section words add up to 1000, but the chapter has 2000/)
    const bad = validatePack({ book: { ...book, chapters: [{ ...book.chapters[0], sections: [{ title: 'X', level: 3, words: 10 }] }] }, chapters: {} })
    expect(bad.pack).toBeUndefined()
  })
})
