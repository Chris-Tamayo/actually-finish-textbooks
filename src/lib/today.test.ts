import { describe, expect, it } from 'vitest'
import { longDate, reviewMinutes, shortName, weekStart, weekStrip } from './today'

describe('today helpers', () => {
  it('estimates review time at about ten seconds a card', () => {
    expect(reviewMinutes(0)).toBe(0)
    expect(reviewMinutes(1)).toBe(1)
    expect(reviewMinutes(30)).toBe(5)
  })

  it('weeks start on Monday', () => {
    expect(weekStart('2026-12-17')).toBe('2026-12-14') // Thursday
    expect(weekStart('2026-12-14')).toBe('2026-12-14') // Monday
    expect(weekStart('2026-12-20')).toBe('2026-12-14') // Sunday
  })

  it('marks done, today, planned and off days', () => {
    const cells = weekStrip(
      '2026-12-17',
      new Set(['2026-12-14', '2026-12-16']),
      new Map([
        ['2026-12-15', '3'],
        ['2026-12-19', '4'],
      ]),
    )
    expect(cells.map((c) => c.initial).join('')).toBe('MTWTFSS')
    expect(cells.map((c) => c.state)).toEqual(['done', 'off', 'done', 'today', 'off', 'planned', 'off'])
    expect(cells[5].chapter).toBe('4')
  })

  it('a day with activity shows as done even when it is today', () => {
    expect(weekStrip('2026-12-17', new Set(['2026-12-17']), new Map())[3].state).toBe('done')
  })

  it('formats the header date', () => {
    expect(longDate('2026-12-17', 'en-US')).toBe('Thursday, December 17')
  })

  it('makes cover initials from the main words of a title', () => {
    expect(shortName('Designing Data-Intensive Applications')).toBe('DDIA')
    expect(shortName('The Art of Computer Programming')).toBe('ACP')
    expect(shortName('Structure and Interpretation of Computer Programs')).toBe('SICP')
  })
})
