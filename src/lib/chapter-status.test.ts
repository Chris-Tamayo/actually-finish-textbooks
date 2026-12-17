import { describe, expect, it } from 'vitest'
import type { ChapterProgress } from '../db'
import { chapterTrail, isSolid } from './chapter-status'
import { RECALL_INTERVALS } from './recall'

const TODAY = '2026-12-17'
const prog = (over: Partial<ChapterProgress>): ChapterProgress => ({ id: 'b/01', bookId: 'b', chapterId: '01', status: 'read', recallStage: 0, reviewEnabled: true, updatedAt: 0, ...over }) as ChapterProgress

describe('chapterTrail', () => {
  it('shows nothing for an unplanned, unstarted chapter', () => {
    expect(chapterTrail(undefined, TODAY)).toBeUndefined()
  })
  it('shows the planned day, Today or Catch up', () => {
    expect(chapterTrail(undefined, TODAY, 'core', TODAY)).toEqual({ text: 'Today', tone: 'muted' })
    expect(chapterTrail(undefined, TODAY, 'core', '2026-12-10')?.text).toBe('Catch up')
    expect(chapterTrail(undefined, TODAY, 'core', '2026-12-19')?.text).toMatch(/19/)
  })
  it('marks reading, read, recall stages, check due and solid', () => {
    const total = RECALL_INTERVALS.core.length
    expect(chapterTrail(prog({ status: 'reading' }), TODAY)?.tone).toBe('reading')
    expect(chapterTrail(prog({ nextRecallDue: '2026-12-18' }), TODAY)?.text).toBe('Read')
    expect(chapterTrail(prog({ recallStage: 2, nextRecallDue: '2027-01-18' }), TODAY)?.text).toBe(`Recall 2/${total}`)
    expect(chapterTrail(prog({ recallStage: 1, nextRecallDue: TODAY }), TODAY)).toEqual({ text: 'Check due', tone: 'due' })
    expect(chapterTrail(prog({ recallStage: total }), TODAY)).toEqual({ text: 'Solid', tone: 'solid' })
    expect(isSolid(prog({ recallStage: total }))).toBe(true)
    expect(isSolid(prog({ recallStage: total - 1 }))).toBe(false)
  })
})
