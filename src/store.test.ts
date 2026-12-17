import { beforeEach, describe, expect, it } from 'vitest'
import { AppDB, db, useDb } from './db'
import { addDays, toDay } from './lib/dates'
import { Rating } from './lib/srs'
import * as store from './store'

let n = 0
beforeEach(() => {
  useDb(new AppDB(`test-${n++}`))
})

const BOOK = 'ddia-1e'

describe('store', () => {
  it('marking a chapter read enables reviews and schedules a recall check', async () => {
    await store.markRead(BOOK, '01')
    const p = await store.getProgress(BOOK, '01')
    expect(p.status).toBe('read')
    expect(p.reviewEnabled).toBe(true)
    expect(p.nextRecallDue).toBe(addDays(toDay(), 1))
    expect(await store.enrolledBookIds()).toEqual([BOOK])
    expect((await db.progress.get(p.id))?.dirty).toBe(1)
  })

  it('own cards enter the queue only once their chapter is enabled, then follow FSRS', async () => {
    await store.addOwnCard({ bookId: BOOK, chapterId: '05', type: 'basic', front: 'What is a follower?', back: 'A replica.' })
    expect((await store.reviewQueue()).fresh).toHaveLength(0)
    await store.setReviewEnabled(BOOK, '05', true)
    const q = await store.reviewQueue()
    expect(q.fresh).toHaveLength(1)
    await store.gradeCard(q.fresh[0], Rating.Good)
    const after = await store.reviewQueue()
    expect(after.fresh).toHaveLength(0)
    expect(after.newLeftToday).toBe(store.DEFAULT_SETTINGS.newPerDay - 1)
  })

  it('recall checks: due list, one per day, and stage advance', async () => {
    await store.markRead(BOOK, '02')
    const tomorrow = addDays(toDay(), 1)
    expect(await store.todaysRecall(toDay())).toBeUndefined()
    const due = await store.todaysRecall(tomorrow)
    expect(due?.chapterId).toBe('02')
    await store.saveAttempt({ bookId: BOOK, kind: 'chapter-check', chapterId: '02', text: 'stuff', hit: [], missed: [] })
    const p = await store.getProgress(BOOK, '02')
    expect(p.recallStage).toBe(1)
    expect(p.nextRecallDue).toBe(addDays(toDay(), 7))
  })

  it('finishChapter marks Read and saves an after-reading attempt', async () => {
    await store.finishChapter({ bookId: BOOK, chapterId: '03', text: 'logs and trees', hit: [], missed: [] })
    expect((await store.getProgress(BOOK, '03')).status).toBe('read')
    const [a] = await db.attempts.toArray()
    expect(a).toMatchObject({ kind: 'after-reading', chapterId: '03', text: 'logs and trees' })
  })

  it('plans cover the unread chapters', async () => {
    await store.markRead(BOOK, '01')
    const plan = await store.makePlan(BOOK, '2027-03-31', [1, 3, 6], '2027-01-04')
    const ids = new Set(plan.schedule.map((d) => d.chapterId))
    expect(ids.has('01')).toBe(false)
    expect(ids.size).toBe(11)
  })

  it('the editor preview matches makePlan and saves nothing', async () => {
    const preview = store.previewSchedule(await store.remainingChapters(BOOK), '2027-03-31', [1, 3, 6], '2027-01-04')
    expect(await store.getPlan(BOOK)).toBeUndefined()
    const plan = await store.makePlan(BOOK, '2027-03-31', [1, 3, 6], '2027-01-04')
    expect(plan.schedule).toEqual(preview)
    expect((await store.remainingChapters(BOOK)).map((c) => c.id)).toHaveLength(12)
  })

  it('re-plan from a behind state starts today; push moves the target a week; delete removes it', async () => {
    const start = addDays(toDay(), -21)
    const old = await store.makePlan(BOOK, addDays(toDay(), 60), [0, 1, 2, 3, 4, 5, 6], start)
    expect(old.schedule[0].date).toBe(start)
    const re = await store.replan(old)
    expect(re.schedule[0].date).toBe(toDay())
    expect(re.targetDate).toBe(old.targetDate)
    const pushed = await store.pushTarget(re, 7)
    expect(pushed.targetDate).toBe(addDays(old.targetDate, 7))
    await store.deletePlan(BOOK)
    expect(await store.getPlan(BOOK)).toBeUndefined()
  })

  it('notes round-trip', async () => {
    const notes = await store.getNotes(BOOK, '03')
    await store.saveNotes({ ...notes, bigIdeas: ['LSM', 'B-tree', 'indexes'] })
    expect((await store.getNotes(BOOK, '03')).bigIdeas[0]).toBe('LSM')
  })

  it('export then import into an empty db restores data', async () => {
    await store.markRead(BOOK, '01')
    const backup = await store.exportAll()
    useDb(new AppDB(`test-${n++}`))
    await store.importAll(JSON.parse(JSON.stringify(backup)))
    expect((await store.getProgress(BOOK, '01')).status).toBe('read')
  })

  it('updateNotes merges concurrent section saves instead of overwriting', async () => {
    await Promise.all([
      store.updateNotes(BOOK, '03', (n) => ({ ...n, scratch: 'scratch' })),
      store.updateNotes(BOOK, '03', (n) => ({ ...n, confusing: 'SSTables?' })),
      store.updateNotes(BOOK, '03', (n) => ({ ...n, qa: [...n.qa, { id: 'q1', q: 'Why LSM?', a: 'Fast writes.' }] })),
    ])
    const notes = await store.getNotes(BOOK, '03')
    expect(notes).toMatchObject({ scratch: 'scratch', confusing: 'SSTables?', qa: [{ id: 'q1' }] })
    expect((await db.notes.get(notes.id))?.dirty).toBe(1)
  })

  it('a Q&A pair becomes an own card in the chapter, and own cards can be deleted', async () => {
    const card = await store.addOwnCard({ bookId: BOOK, chapterId: '03', type: 'basic', front: 'Why LSM?', back: 'Fast writes.' })
    await store.updateNotes(BOOK, '03', (n) => ({ ...n, qa: [{ id: 'q1', q: 'Why LSM?', a: 'Fast writes.', cardId: card.id }] }))
    expect((await store.chapterCards(BOOK, '03')).map((c) => c.id)).toContain(card.id)
    await store.deleteOwnCard(card.id)
    expect((await store.chapterCards(BOOK, '03')).map((c) => c.id)).not.toContain(card.id)
  })
})
