import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppDB, db, useDb } from './db'
import { addDays, toDay } from './lib/dates'
import { Rating } from './lib/srs'
import * as store from './store'

// Store tests use their own cards only, so they don't change as book content packs grow.
vi.mock('./content', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./content')>()),
  deckCards: () => [],
  chapterContent: () => undefined,
}))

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

  it('grading writes card state and a review log, and a session empties the queue', async () => {
    await store.setReviewEnabled(BOOK, '05', true)
    await store.addOwnCard({ bookId: BOOK, chapterId: '05', type: 'basic', front: 'Leader?', back: 'Takes writes.' })
    await store.addOwnCard({ bookId: BOOK, chapterId: '05', type: 'cloze', front: 'A {{c1::follower}} copies the leader.', back: '' })
    const now = new Date()
    const q = await store.reviewQueue(now)
    expect(q.fresh).toHaveLength(2)
    const [a, b] = q.fresh
    await store.gradeCard(a, Rating.Again, now)
    const s = await db.cardStates.get(a.id)
    expect(s?.fsrs.reps).toBe(1)
    expect(s?.fsrs.lapses).toBe(0)
    expect(s?.dirty).toBe(1)
    const logs = await db.reviewLogs.where('cardId').equals(a.id).toArray()
    expect(logs).toMatchObject([{ bookId: BOOK, rating: Rating.Again, wasNew: true, dirty: 1 }])
    // Graded Again: due again within minutes, so not yet due now, and no longer new.
    expect((await store.reviewQueue(now)).fresh.map((c) => c.id)).toEqual([b.id])
    await store.gradeCard(b, Rating.Easy, now)
    const later = new Date(now.getTime() + 30_000)
    const empty = await store.reviewQueue(later)
    expect(empty.due).toHaveLength(0)
    expect(empty.fresh).toHaveLength(0)
    expect(await store.nextReviewDue()).toBe(s!.fsrs.due)
    expect(await db.reviewLogs.count()).toBe(2)
  })

  it('a deck card copied to an own card is suspended and replaced', async () => {
    await store.setReviewEnabled(BOOK, '05', true)
    const deck: store.ReviewCard = { id: 'ddia-1e.05.c1', bookId: BOOK, chapterId: '05', type: 'basic', front: 'F', back: 'B', tags: [], source: 'deck' }
    const own = await store.copyToOwnCard(deck, { front: 'F2', back: 'B2' })
    expect((await db.cardStates.get(deck.id))?.suspended).toBe(true)
    expect((await store.getOwnCard(own.id))?.front).toBe('F2')
    expect((await store.reviewQueue()).fresh.map((c) => c.id)).toEqual([own.id])
  })

  it('starring keeps scheduling, survives grading, and lists starred cards from any chapter', async () => {
    const a = await store.addOwnCard({ bookId: BOOK, chapterId: '03', type: 'basic', front: 'LSM?', back: 'Log-structured merge tree.' })
    await store.addOwnCard({ bookId: BOOK, chapterId: '03', type: 'basic', front: 'B-tree?', back: 'Page-based index.' })
    const [card] = (await store.chapterCards(BOOK, '03')).filter((c) => c.id === a.id)
    await store.setStarred(card, true)
    expect((await store.starredCards()).map((c) => c.id)).toEqual([a.id])
    // Starring a never-reviewed card doesn't make it count as reviewed.
    await store.setReviewEnabled(BOOK, '03', true)
    expect((await store.reviewQueue()).fresh).toHaveLength(2)
    const [starred] = await store.starredCards()
    await store.gradeCard(starred, Rating.Good)
    expect((await db.cardStates.get(a.id))?.starred).toBe(true)
    await store.setStarred((await store.starredCards())[0], false)
    expect(await store.starredCards()).toHaveLength(0)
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

  it('unchecking a chapter checked in the same visit puts it back as it was', async () => {
    const before = await store.getProgress(BOOK, '04')
    await store.markRead(BOOK, '04')
    await store.uncheckChapter(BOOK, '04', before)
    const after = await store.getProgress(BOOK, '04')
    expect(after).toMatchObject({ status: 'not-started', reviewEnabled: false, recallStage: 0 })
    expect(after.nextRecallDue).toBeUndefined()
    expect(after.readAt).toBeUndefined()
  })

  it('unchecking without the earlier state sends a read chapter back to Reading', async () => {
    await store.markRead(BOOK, '04')
    await store.uncheckChapter(BOOK, '04')
    const after = await store.getProgress(BOOK, '04')
    expect(after).toMatchObject({ status: 'reading', recallStage: 0 })
    expect(after.nextRecallDue).toBeUndefined()
    // A chapter that isn't Read is left alone.
    await store.uncheckChapter(BOOK, '05')
    expect((await store.getProgress(BOOK, '05')).status).toBe('not-started')
  })

  it('a chapter checked off without the finish flow waits on Today until its after-reading recall is done', async () => {
    await store.markRead(BOOK, '01')
    await store.finishChapter({ bookId: BOOK, chapterId: '02', text: 'dump', hit: [], missed: [] })
    expect((await store.afterReadingDue()).map((d) => d.chapterId)).toEqual(['01'])
    expect((await store.afterReadingDue())[0].title).toMatch(/^Ch 1: /)
    // Doing the finish flow later clears it, without changing the recall schedule.
    const due = (await store.getProgress(BOOK, '01')).nextRecallDue
    await store.finishChapter({ bookId: BOOK, chapterId: '01', text: 'later', hit: [], missed: [] })
    expect(await store.afterReadingDue()).toEqual([])
    expect((await store.getProgress(BOOK, '01')).nextRecallDue).toBe(due)
    // Unchecking also clears it.
    await store.markRead(BOOK, '03')
    await store.uncheckChapter(BOOK, '03')
    expect(await store.afterReadingDue()).toEqual([])
  })

  it('hasRecalled is true once the chapter has any recall attempt', async () => {
    expect(await store.hasRecalled(BOOK, '01')).toBe(false)
    await store.markRead(BOOK, '01')
    expect(await store.hasRecalled(BOOK, '01')).toBe(false)
    await store.finishChapter({ bookId: BOOK, chapterId: '01', text: 'dump', hit: [], missed: [] })
    expect(await store.hasRecalled(BOOK, '01')).toBe(true)
    expect(await store.hasRecalled(BOOK, '02')).toBe(false)
  })

  it('a tag filter narrows the queue and fills the new-card allowance from tagged cards', async () => {
    await store.setReviewEnabled(BOOK, '05', true)
    for (let i = 0; i < 3; i++) await store.addOwnCard({ bookId: BOOK, chapterId: '05', type: 'basic', front: `Plain ${i}?`, back: 'x' })
    const term = await store.addOwnCard({ bookId: BOOK, chapterId: '05', type: 'basic', front: 'Define quorum.', back: 'Enough nodes.', tags: [store.TERM_TAG] })
    await store.saveSettings({ newPerDay: 2 })
    const deckTerms = (await store.chapterCards(BOOK, '05')).filter((c) => c.source === 'deck' && c.tags.includes(store.TERM_TAG)).map((c) => c.id)
    const q = await store.reviewQueue(new Date(), { tag: store.TERM_TAG })
    expect(q.fresh.every((c) => c.tags.includes(store.TERM_TAG))).toBe(true)
    expect(q.fresh.map((c) => c.id)).toEqual([...deckTerms, term.id].slice(0, 2))
    // Without the filter the allowance goes to whatever is first in line.
    expect((await store.reviewQueue()).fresh).toHaveLength(2)
  })

  it('Want to read saves a book without starting it; starting moves it to Reading', async () => {
    await store.wantToRead(BOOK)
    expect(await store.enrolledBookIds()).toEqual([])
    expect((await store.libraryEntries()).map((e) => [e.bookId, e.shelf])).toEqual([[BOOK, 'want']])
    // Saving again, or saving a started book, changes nothing.
    await store.wantToRead(BOOK)
    expect(await store.libraryEntries()).toHaveLength(1)
    await store.enroll(BOOK)
    expect(await store.enrolledBookIds()).toEqual([BOOK])
    expect((await store.libraryEntries())[0].shelf).toBeUndefined()
    await store.wantToRead(BOOK)
    expect((await store.libraryEntries())[0].shelf).toBeUndefined()
  })

  it('checking a chapter of a saved book starts it', async () => {
    await store.wantToRead(BOOK)
    await store.markRead(BOOK, '01')
    expect(await store.enrolledBookIds()).toEqual([BOOK])
  })

  it('removeWant takes a saved book off the list but never removes a started one', async () => {
    await store.wantToRead(BOOK)
    await store.removeWant(BOOK)
    expect(await store.libraryEntries()).toEqual([])
    expect((await db.enrollments.get(BOOK))?.dirty).toBe(1)
    // It can be saved or started again afterwards.
    await store.wantToRead(BOOK)
    expect(await store.libraryEntries()).toHaveLength(1)
    await store.enroll(BOOK)
    await store.removeWant(BOOK)
    expect(await store.enrolledBookIds()).toEqual([BOOK])
  })

  it('plan days can be checked off, and a re-plan keeps going from them', async () => {
    const plan = await store.makePlan(BOOK, addDays(toDay(), 60), [0, 1, 2, 3, 4, 5, 6])
    const first = plan.schedule[0]
    await store.setDayDone(BOOK, first, true)
    expect((await store.getPlan(BOOK))?.checked).toEqual([`${first.date}|${first.chapterId}`])
    await store.setDayDone(BOOK, first, false)
    expect((await store.getPlan(BOOK))?.checked).toEqual([])
    // Without section data a re-plan still plans every unread chapter.
    const again = await store.replan((await store.getPlan(BOOK))!)
    expect(new Set(again.schedule.map((d) => d.chapterId)).size).toBe(12)
    expect(again.checked).toBeUndefined()
  })

  it('doneToday counts today\'s reviews and recall attempts, and streak counts activity days', async () => {
    expect(await store.doneToday()).toEqual({ reviews: 0, recall: false })
    expect(await store.streak()).toBe(0)
    await store.setReviewEnabled(BOOK, '05', true)
    await store.addOwnCard({ bookId: BOOK, chapterId: '05', type: 'basic', front: 'Leader?', back: 'Takes writes.' })
    const q = await store.reviewQueue()
    await store.gradeCard(q.fresh[0], Rating.Good)
    await store.saveAttempt({ kind: 'chapter-check', bookId: BOOK, chapterId: '05', text: '', hit: [], missed: [] })
    expect(await store.doneToday()).toEqual({ reviews: 1, recall: true })
    expect(await store.doneToday(addDays(toDay(), 1))).toEqual({ reviews: 0, recall: false })
    expect(await store.streak()).toBe(1)
    expect(await store.streak(addDays(toDay(), 1))).toBe(1)
    expect(await store.streak(addDays(toDay(), 2))).toBe(0)
    expect((await store.activityDays()).has(toDay())).toBe(true)
  })

  it('On hold keeps a book out of Today, keeps its progress and reviews, and resume shifts its plan', async () => {
    await store.markRead(BOOK, '01')
    const plan = await store.makePlan(BOOK, addDays(toDay(), 60), [0, 1, 2, 3, 4, 5, 6])
    const tenDaysAgo = Date.now() - 10 * 86_400_000
    await store.pauseBook(BOOK, tenDaysAgo)
    expect(await store.activeBookIds()).toEqual([])
    expect(await store.enrolledBookIds()).toEqual([BOOK])
    expect((await store.getProgress(BOOK, '01')).status).toBe('read')
    expect((await store.getProgress(BOOK, '01')).reviewEnabled).toBe(true)
    // Pausing twice keeps the first date.
    await store.pauseBook(BOOK)
    expect((await store.libraryEntries())[0].pausedAt).toBe(tenDaysAgo)
    await store.resumeBook(BOOK)
    expect(await store.activeBookIds()).toEqual([BOOK])
    expect((await store.libraryEntries())[0].pausedAt).toBeUndefined()
    expect((await store.getPlan(BOOK))?.targetDate).toBe(addDays(plan.targetDate, 10))
  })

  it('starting or checking a chapter of a book on hold resumes it', async () => {
    await store.enroll(BOOK)
    await store.pauseBook(BOOK)
    await store.markRead(BOOK, '02')
    expect(await store.activeBookIds()).toEqual([BOOK])
  })

  it('only started books can go on hold', async () => {
    await store.wantToRead(BOOK)
    await store.pauseBook(BOOK)
    expect((await store.libraryEntries())[0].pausedAt).toBeUndefined()
  })

  it('reset clears progress, recall, card scheduling and the plan, and keeps notes and own cards', async () => {
    await store.markRead(BOOK, '05')
    const own = await store.addOwnCard({ bookId: BOOK, chapterId: '05', type: 'basic', front: 'Leader?', back: 'Takes writes.' })
    const [card] = (await store.reviewQueue()).fresh
    await store.gradeCard(card, Rating.Good)
    await store.saveAttempt({ bookId: BOOK, kind: 'after-reading', chapterId: '05', text: 'dump', hit: [], missed: [] })
    await store.updateNotes(BOOK, '05', (n) => ({ ...n, scratch: 'mine' }))
    await store.makePlan(BOOK, addDays(toDay(), 30), [1, 3, 5])
    await store.pauseBook(BOOK)

    await store.resetBook(BOOK)
    const p = await store.getProgress(BOOK, '05')
    expect(p.status).toBe('not-started')
    expect(p.reviewEnabled).toBe(false)
    expect(p.nextRecallDue).toBeUndefined()
    expect(await store.hasRecalled(BOOK, '05')).toBe(false)
    expect(await store.getPlan(BOOK)).toBeUndefined()
    expect(await store.activeBookIds()).toEqual([BOOK])
    expect((await store.reviewQueue()).fresh).toHaveLength(0)
    expect((await store.getNotes(BOOK, '05')).scratch).toBe('mine')
    expect(await store.getOwnCard(own.id)).toBeDefined()

    // Reading again starts clean: the card comes back as new.
    await store.markRead(BOOK, '05')
    const again = await store.reviewQueue()
    expect(again.due).toHaveLength(0)
    expect(again.fresh.map((c) => c.id)).toContain(card.id)
    expect((await store.getProgress(BOOK, '05')).deleted).toBeUndefined()
  })
})
