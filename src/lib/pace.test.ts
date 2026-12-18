import { describe, expect, it } from 'vitest'
import { DEFAULT_WPM, formatMinutes, minutesFor, minutesTargetDate, nthReadingDate, readingSpeed, scheduleMinutes } from './pace'

const log = (date: string, words: number, minutes: number) => ({ date, words, minutes })

describe('readingSpeed', () => {
  it('starts from the default pace', () => {
    expect(readingSpeed([])).toEqual({ wpm: DEFAULT_WPM, loggedMinutes: 0, fromBook: false })
  })

  it('moves toward your logged pace as you log more', () => {
    // 300 wpm logged: 30 min is half way, 5 hours is most of the way.
    expect(readingSpeed([log('2027-01-01', 9000, 30)]).wpm).toBe(225)
    expect(readingSpeed([log('2027-01-01', 90_000, 300)]).wpm).toBe(286)
  })

  it("uses the book's own logs once they cover 30 minutes, otherwise every book's", () => {
    const other = [log('2027-01-01', 30_000, 100)] // 300 wpm elsewhere
    expect(readingSpeed([log('2027-01-02', 1000, 10)], [...other, log('2027-01-02', 1000, 10)])).toMatchObject({ fromBook: false, loggedMinutes: 110 })
    const book = [log('2027-01-02', 3000, 30)] // 100 wpm in this book
    expect(readingSpeed(book, [...other, ...book])).toEqual({ wpm: 125, loggedMinutes: 30, fromBook: true })
  })

  it('counts only the 20 most recent logs and ignores bad ones', () => {
    const old = Array.from({ length: 20 }, (_, i) => log(`2026-01-${String(i + 1).padStart(2, '0')}`, 1000, 10))
    const recent = Array.from({ length: 20 }, (_, i) => log(`2027-01-${String(i + 1).padStart(2, '0')}`, 3000, 10))
    expect(readingSpeed([...old, ...recent, log('2027-02-01', 5000, 0)]).loggedMinutes).toBe(200)
    expect(readingSpeed([...old, ...recent]).wpm).toBe(Math.round((600_000 / 10 + 30 * DEFAULT_WPM) / 230))
  })
})

describe('minutesFor and formatMinutes', () => {
  it('rounds to 5 minutes, at least 5', () => {
    expect(minutesFor(4800, 150)).toBe(30)
    expect(minutesFor(5300, 150)).toBe(35)
    expect(minutesFor(100, 150)).toBe(5)
    expect(minutesFor(0, 150)).toBe(0)
  })

  it('formats hours and minutes', () => {
    expect(formatMinutes(25)).toBe('25 min')
    expect(formatMinutes(60)).toBe('1 hr')
    expect(formatMinutes(70)).toBe('1 hr 10 min')
  })
})

describe('minutesTargetDate', () => {
  // 2026-12-14 is a Monday
  it('finds the reading day that gets through the words at that pace', () => {
    const chapters = [{ id: '01', length: 9000 }, { id: '02', length: 9000 }]
    // 30 min x 150 wpm = 4500 words a day, so 4 reading days: Mon, Wed, Sat, then Mon.
    expect(minutesTargetDate(chapters, 30, 150, [1, 3, 6], '2026-12-14')).toBe('2026-12-21')
    expect(minutesTargetDate(chapters, 1000, 150, [1, 3, 6], '2026-12-14')).toBe('2026-12-14')
  })

  it('is undefined with nothing to do or no pace', () => {
    expect(minutesTargetDate([], 30, 150, [1], '2026-12-14')).toBeUndefined()
    expect(minutesTargetDate([{ id: '01', length: 100 }], 0, 150, [1], '2026-12-14')).toBeUndefined()
    expect(nthReadingDate('2026-12-14', 1, [])).toBeUndefined()
  })
})

describe('scheduleMinutes', () => {
  it('adds up the chapters on each date and averages over dates', () => {
    const s = [
      { date: 'd1', load: 3000 },
      { date: 'd1', load: 1500 },
      { date: 'd2', load: 6000 },
      { date: 'd3' },
    ]
    const { byDate, average } = scheduleMinutes(s, 150)
    expect([...byDate]).toEqual([
      ['d1', 30],
      ['d2', 40],
    ])
    expect(average).toBe(35)
    expect(scheduleMinutes(s, 150, (d) => d.date === 'd2').average).toBe(30)
    expect(scheduleMinutes([], 150).average).toBe(0)
  })
})
