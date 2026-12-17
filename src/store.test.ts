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

  it('plans cover the unread chapters', async () => {
    await store.markRead(BOOK, '01')
    const plan = await store.makePlan(BOOK, '2027-03-31', [1, 3, 6], '2027-01-04')
    const ids = new Set(plan.schedule.map((d) => d.chapterId))
    expect(ids.has('01')).toBe(false)
    expect(ids.size).toBe(11)
  })

  it('notes round-trip', async () => {
    const notes = await store.getNotes(BOOK, '03')
    await store.saveNotes({ ...notes, bigIdeas: ['LSM', 'B-tree', 'indexes'] })
    expect((await store.getNotes(BOOK, '03')).bigIdeas[0]).toBe('LSM')
  })

  it('export then import into an empty db restores data', async () => {
    await store.markRead(BOOK, '01')
    await store.saveSettings({ newPerDay: 30 })
    const backup = await store.exportAll()
    useDb(new AppDB(`test-${n++}`))
    await store.importAll(JSON.parse(JSON.stringify(backup)))
    expect((await store.getProgress(BOOK, '01')).status).toBe('read')
    expect((await store.getSettings()).newPerDay).toBe(30)
  })

  it('settings are merged with defaults and clamped', async () => {
    expect(await store.getSettings()).toEqual(store.DEFAULT_SETTINGS)
    await store.saveSettings({ newPerDay: 25, retention: 0.99 })
    expect(await store.getSettings()).toEqual({ ...store.DEFAULT_SETTINGS, newPerDay: 25, retention: 0.95 })
    await store.saveSettings({ maxReviewsPerDay: -5, newPerDay: Number.NaN })
    const s = await store.getSettings()
    expect(s.maxReviewsPerDay).toBe(0)
    expect(s.newPerDay).toBe(store.DEFAULT_SETTINGS.newPerDay)
  })

  it('backup reminder: only with data, and weekly after an export', async () => {
    const now = Date.now()
    expect(await store.backupDue(now)).toBe(false)
    await store.enroll(BOOK)
    expect(await store.backupDue(now)).toBe(true)
    await store.markExported(now)
    expect(await store.lastExportedAt()).toBe(now)
    expect(await store.backupDue(now + 6 * 86_400_000)).toBe(false)
    expect(await store.backupDue(now + 8 * 86_400_000)).toBe(true)
  })

  it('import keeps newer local edits', async () => {
    await store.markRead(BOOK, '01')
    const backup = await store.exportAll()
    const p = await store.getProgress(BOOK, '01')
    await db.progress.put({ ...p, updatedAt: p.updatedAt + 1000, status: 'reading', dirty: 0 })
    await store.importAll(JSON.parse(JSON.stringify(backup)))
    expect((await store.getProgress(BOOK, '01')).status).toBe('reading')
  })
})
