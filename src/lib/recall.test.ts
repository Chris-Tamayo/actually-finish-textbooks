import { describe, expect, it } from 'vitest'
import { advanceRecall, firstRecallDue, SOLID, stageLabel } from './recall'

describe('recall checks', () => {
  it('core chapter: +1, +7, +30 then Solid', () => {
    expect(firstRecallDue('2026-01-01')).toBe('2026-01-02')
    expect(advanceRecall(0, '2026-01-02')).toEqual({ stage: 1, nextDue: '2026-01-09' })
    expect(advanceRecall(1, '2026-01-09')).toEqual({ stage: 2, nextDue: '2026-02-08' })
    expect(advanceRecall(2, '2026-02-08')).toEqual({ stage: SOLID })
  })
  it('late checks count from when you did them', () => {
    expect(advanceRecall(0, '2026-01-20').nextDue).toBe('2026-01-27')
  })
  it('light chapter: a single check at +7', () => {
    expect(firstRecallDue('2026-01-01', 'light')).toBe('2026-01-08')
    expect(advanceRecall(0, '2026-01-08', 'light')).toEqual({ stage: SOLID })
    expect(stageLabel(SOLID, 'light')).toBe('Solid')
  })
  it('labels', () => {
    expect(stageLabel(0)).toBe('Read')
    expect(stageLabel(1)).toBe('Recalled 1/3')
    expect(stageLabel(3)).toBe('Solid')
  })
})
