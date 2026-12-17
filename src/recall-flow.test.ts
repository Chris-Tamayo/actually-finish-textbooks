import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookPack, ChapterContent } from './content/schema'

// A small fake pack so the flow can be tested with key ideas and deck cards (no real chapter content exists yet).
const chapter: ChapterContent = {
  chapterId: '01',
  weight: 'core',
  summary: 'A summary.',
  preReadingQuestions: [],
  keyIdeas: [
    { id: 'tb.01.k1', text: 'Reliability means working correctly under faults.' },
    { id: 'tb.01.k2', text: 'Scalability is about coping with load growth.' },
  ],
  terms: [],
  cards: [
    { id: 'tb.01.c1', type: 'basic', front: 'Reliability?', back: 'Works under faults.', keyIdeaId: 'tb.01.k1', tags: [] },
    { id: 'tb.01.c2', type: 'basic', front: 'Scalability?', back: 'Copes with load.', keyIdeaId: 'tb.01.k2', tags: [] },
  ],
  quiz: [],
  applyPrompts: [],
  compareTables: [],
}
const pack: BookPack = {
  book: {
    id: 'tb',
    title: 'Test Book',
    authors: ['A'],
    tags: [],
    groups: [],
    chapters: [
      { id: '01', number: 1, title: 'One' },
      { id: '02', number: 2, title: 'Two' },
    ],
  },
  chapters: { '01': chapter },
  synthesis: [{ id: 'tb.s1', afterChapter: '01', chapterIds: ['01'], prompt: 'Connect it all.', keyPoints: ['A', 'B'] }],
}

vi.mock('./content', () => ({
  packs: [pack],
  getPack: (id: string) => (id === 'tb' ? pack : undefined),
  chapterContent: (b: string, c: string) => (b === 'tb' ? pack.chapters[c] : undefined),
  deckCards: (b: string, c: string) => (b === 'tb' ? (pack.chapters[c]?.cards ?? []) : []),
}))

const dbm = await import('./db')
const { AppDB, useDb } = dbm
// `db` is reassigned by useDb, so always read it through the module.
const db = () => dbm.db
const { addDays, toDay } = await import('./lib/dates')
const { Rating } = await import('./lib/srs')
const store = await import('./store')

let n = 0
beforeEach(() => useDb(new AppDB(`flow-${n++}`)))

describe('after-reading flow', () => {
  it('finishing chapter 1 sets it Read, schedules a check for tomorrow, and enables its cards', async () => {
    expect((await store.reviewQueue()).fresh).toHaveLength(0)
    await store.finishChapter({ bookId: 'tb', chapterId: '01', text: 'reliability, scaling', hit: ['tb.01.k1'], missed: ['tb.01.k2'] })
    const p = await store.getProgress('tb', '01')
    expect(p.status).toBe('read')
    expect(p.reviewEnabled).toBe(true)
    expect(p.nextRecallDue).toBe(addDays(toDay(), 1))
    expect((await store.reviewQueue()).fresh.map((c) => c.id).sort()).toEqual(['tb.01.c1', 'tb.01.c2'])
    const attempts = await db().attempts.toArray()
    expect(attempts).toHaveLength(1)
    expect(attempts[0]).toMatchObject({ kind: 'after-reading', chapterId: '01', missed: ['tb.01.k2'] })
    // An after-reading attempt doesn't use up the day's recall check.
    expect(await store.todaysRecall(addDays(toDay(), 1))).toMatchObject({ kind: 'chapter-check', chapterId: '01' })
  })

  it('a chapter check moves Read to Recalled 1/3 with the next check 7 days out', async () => {
    await store.finishChapter({ bookId: 'tb', chapterId: '01', text: '', hit: [], missed: [] })
    await store.saveAttempt({ bookId: 'tb', kind: 'chapter-check', chapterId: '01', text: 'recall', hit: ['tb.01.k1', 'tb.01.k2'], missed: [] })
    const p = await store.getProgress('tb', '01')
    expect(p.recallStage).toBe(1)
    expect(p.nextRecallDue).toBe(addDays(toDay(), 7))
    // At most one check a day.
    expect(await store.todaysRecall()).toBeUndefined()
  })

  it('missed key ideas pull their cards forward', async () => {
    await store.finishChapter({ bookId: 'tb', chapterId: '01', text: '', hit: [], missed: [] })
    const q = await store.reviewQueue()
    for (const c of q.fresh) await store.gradeCard(c, Rating.Easy)
    const before = await db().cardStates.bulkGet(['tb.01.c1', 'tb.01.c2'])
    expect(before.every((s) => new Date(s!.fsrs.due) > new Date())).toBe(true)
    await store.saveAttempt({ bookId: 'tb', kind: 'chapter-check', chapterId: '01', text: '', hit: ['tb.01.k1'], missed: ['tb.01.k2'] })
    const [c1, c2] = await db().cardStates.bulkGet(['tb.01.c1', 'tb.01.c2'])
    expect(new Date(c1!.fsrs.due) > new Date()).toBe(true)
    expect(new Date(c2!.fsrs.due) <= new Date()).toBe(true)
    expect((await store.reviewQueue()).due.map((c) => c.id)).toEqual(['tb.01.c2'])
  })

  it('a synthesis review is listed after its chapter is read and cleared once attempted', async () => {
    await store.finishChapter({ bookId: 'tb', chapterId: '01', text: '', hit: [], missed: [] })
    expect((await store.recallDueList()).some((r) => r.synthesisId === 'tb.s1')).toBe(true)
    await store.saveAttempt({ bookId: 'tb', kind: 'synthesis', synthesisId: 'tb.s1', text: 'x', hit: ['A'], missed: ['B'] })
    expect((await store.recallDueList()).some((r) => r.synthesisId === 'tb.s1')).toBe(false)
  })
})
