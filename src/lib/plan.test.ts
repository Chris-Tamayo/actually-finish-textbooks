import { describe, expect, it } from 'vitest'
import { buildSchedule, paceTargetDate, planStatus, readingDates, todaysAssignment } from './plan'

const ch = (n: number, length = 1) => Array.from({ length: n }, (_, i) => ({ id: String(i + 1).padStart(2, '0'), length }))

describe('readingDates', () => {
  it('keeps only chosen weekdays, inclusive', () => {
    // 2026-12-14 is a Monday
    expect(readingDates('2026-12-14', '2026-12-20', [1, 3, 6])).toEqual(['2026-12-14', '2026-12-16', '2026-12-19'])
  })
})

describe('buildSchedule', () => {
  it('one chapter per day when counts match', () => {
    const s = buildSchedule(ch(3), ['2026-01-01', '2026-01-02', '2026-01-03'])
    expect(s.map((d) => d.chapterId)).toEqual(['01', '02', '03'])
    expect(s.every((d) => d.parts === 1)).toBe(true)
  })

  it('spreads a chapter over several days', () => {
    const s = buildSchedule(ch(2), ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'])
    expect(s.map((d) => `${d.chapterId}:${d.part}/${d.parts}`)).toEqual(['01:1/3', '01:2/3', '01:3/3', '02:1/3', '02:2/3', '02:3/3'])
  })

  it('every chapter appears even when there are more chapters than days', () => {
    const s = buildSchedule(ch(5), ['d1', 'd2'])
    expect(new Set(s.map((d) => d.chapterId)).size).toBe(5)
    expect(s[s.length - 1].chapterId).toBe('05')
  })

  it('respects relative length', () => {
    const s = buildSchedule([{ id: 'a', length: 3 }, { id: 'b', length: 1 }], ['d1', 'd2', 'd3', 'd4'])
    expect(s.filter((d) => d.chapterId === 'a')).toHaveLength(3)
  })
})

describe('planStatus', () => {
  const schedule = buildSchedule(ch(3), ['2026-01-05', '2026-01-07', '2026-01-09'])
  it('on track before anything is due', () => {
    expect(planStatus(schedule, new Set(), '2026-01-05').label).toBe('On track')
  })
  it('behind when a chapter’s last day has passed unread', () => {
    const s = planStatus(schedule, new Set(), '2026-01-08')
    expect(s.daysBehind).toBe(2)
  })
  it('ahead when the next unread chapter starts later', () => {
    const s = planStatus(schedule, new Set(['01', '02']), '2026-01-06')
    expect(s.daysBehind).toBe(-1)
    expect(s.label).toBe('1 reading day ahead')
  })
  it('finished', () => {
    expect(planStatus(schedule, new Set(['01', '02', '03']), '2026-01-06').finished).toBe(true)
  })
  it('todaysAssignment returns overdue first', () => {
    expect(todaysAssignment(schedule, new Set(), '2026-01-07')?.chapterId).toBe('01')
    expect(todaysAssignment(schedule, new Set(['01']), '2026-01-07')?.chapterId).toBe('02')
    expect(todaysAssignment(schedule, new Set(['01']), '2026-01-06')).toBeUndefined()
  })
})

describe('paceTargetDate', () => {
  // 2026-12-14 is a Monday
  it('one chapter a week on three days takes three reading days per chapter', () => {
    const target = paceTargetDate(ch(2), 1, [1, 3, 6], '2026-12-14')
    // 6 reading days: Mon 14, Wed 16, Sat 19, Mon 21, Wed 23, Sat 26
    expect(target).toBe('2026-12-26')
    expect(buildSchedule(ch(2), readingDates('2026-12-14', target!, [1, 3, 6])).map((d) => d.parts)).toEqual([3, 3, 3, 3, 3, 3])
  })
  it('a fast pace can finish several chapters a day', () => {
    expect(paceTargetDate(ch(4), 4, [1], '2026-12-14')).toBe('2026-12-14')
  })
  it('weights by length and rounds up to a whole reading day', () => {
    expect(paceTargetDate([{ id: 'a', length: 1.5 }], 1, [1, 2], '2026-12-14')).toBe('2026-12-21')
  })
  it('nothing to schedule', () => {
    expect(paceTargetDate([], 1, [1], '2026-12-14')).toBeUndefined()
    expect(paceTargetDate(ch(2), 1, [], '2026-12-14')).toBeUndefined()
    expect(paceTargetDate(ch(2), 0, [1], '2026-12-14')).toBeUndefined()
  })
})
