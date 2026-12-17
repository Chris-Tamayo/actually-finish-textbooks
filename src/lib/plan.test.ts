import { describe, expect, it } from 'vitest'
import { buildSchedule, dayKey, dayRange, doneSections, planChapters, paceTargetDate, planStatus, readingDates, todaysAssignment, type PlanChapter } from './plan'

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
  it('with word counts, the pace is in average chapters', () => {
    // Two chapters averaging 5,000 words, one a week on one day a week: two reading days.
    expect(paceTargetDate([{ id: 'a', length: 4000 }, { id: 'b', length: 6000 }], 1, [1], '2026-12-14', 5000)).toBe('2026-12-21')
  })
  it('nothing to schedule', () => {
    expect(paceTargetDate([], 1, [1], '2026-12-14')).toBeUndefined()
    expect(paceTargetDate(ch(2), 1, [], '2026-12-14')).toBeUndefined()
    expect(paceTargetDate(ch(2), 0, [1], '2026-12-14')).toBeUndefined()
  })
})

/** A chapter with sections of the given word counts (level 1 unless marked with a minus sign: -300 = level 2). */
const withSections = (id: string, words: number[]): PlanChapter => ({
  id,
  length: words.reduce((s, w) => s + Math.abs(w), 0),
  sections: words.map((w, index) => ({ index, words: Math.abs(w), level: w < 0 ? 2 : 1 })),
})
const days = (n: number) => Array.from({ length: n }, (_, i) => `d${String(i + 1).padStart(2, '0')}`)
const loadByDate = (s: ReturnType<typeof buildSchedule>) => {
  const m = new Map<string, number>()
  for (const d of s) m.set(d.date, (m.get(d.date) ?? 0) + (d.load ?? 0))
  return [...m.values()]
}

describe('buildSchedule with word counts and sections', () => {
  it('a long chapter gets more days than a short one', () => {
    const s = buildSchedule([{ id: 'long', length: 9000 }, { id: 'short', length: 3000 }], days(4))
    expect(s.filter((d) => d.chapterId === 'long')).toHaveLength(3)
    expect(s.filter((d) => d.chapterId === 'short')).toHaveLength(1)
  })

  it('splits at section boundaries into roughly equal days', () => {
    const s = buildSchedule([withSections('05', [1000, 1000, 1000, 1000, 1000, 1000])], days(3))
    expect(s.map((d) => d.segments!.map((x) => x.section))).toEqual([[0, 1], [2, 3], [4, 5]])
    expect(loadByDate(s)).toEqual([2000, 2000, 2000])
  })

  it('folds a small remnant of a chapter into the day before', () => {
    // Two days of 2,000 words; chapter A ends with a 300-word section that would otherwise be day 2's opener.
    const s = buildSchedule([withSections('A', [1000, 900, 300]), withSections('B', [1000, 800])], days(2))
    const day1 = s.filter((d) => d.date === 'd01')
    expect(day1.map((d) => d.chapterId)).toEqual(['A'])
    expect(day1[0].segments!.map((x) => x.section)).toEqual([0, 1, 2])
  })

  it('prefers to stop before a top-level heading over a subheading', () => {
    // Target per day is 1,500. Stopping after 1,400 (before a level 2) or 1,600 (before a level 1): pick the level 1 break.
    const s = buildSchedule([withSections('C', [800, 600, -200, 1400])], days(2))
    expect(s[0].segments!.map((x) => x.section)).toEqual([0, 1, 2])
  })

  it('cuts a section longer than a day into equal parts', () => {
    const s = buildSchedule([withSections('D', [500, 4000, 500])], days(3))
    const parts = s.flatMap((d) => d.segments!).filter((x) => x.section === 1)
    expect(parts.map((x) => `${x.part}/${x.parts}`)).toEqual(['1/2', '2/2'])
  })

  it('a day can finish one chapter and start the next, in reading order', () => {
    const s = buildSchedule([withSections('A', [1000, 1000, 1000]), withSections('B', [1000, 1000, 1000])], days(2))
    expect(s.map((d) => `${d.date}:${d.chapterId}`)).toEqual(['d01:A', 'd02:B'])
    const s2 = buildSchedule([withSections('A', [1000, 1000]), withSections('B', [1000, 1000, 1000, 1000])], days(3))
    expect(s2.filter((d) => d.date === 'd01').map((d) => d.chapterId)).toEqual(['A'])
    expect(loadByDate(s2)).toEqual([2000, 2000, 2000])
  })

  it('falls back to whole chapters by relative length without section data', () => {
    const s = buildSchedule(ch(3), days(3))
    expect(s.every((d) => d.segments === undefined)).toBe(true)
  })
})

describe('dayRange', () => {
  const sections = [{ title: 'Leaders and Followers' }, { title: 'Problems with Replication Lag' }, { title: 'Multi-Leader Replication' }]
  const day = (segments: { section: number; part?: number; parts?: number }[]) => ({ date: 'd', chapterId: '05', part: 1, parts: 2, cumulative: 0, segments })
  it('names the first and last section of the day', () => {
    expect(dayRange(day([{ section: 0 }, { section: 1 }]), sections)).toBe('Leaders and Followers → Problems with Replication Lag')
    expect(dayRange(day([{ section: 2 }]), sections)).toBe('Multi-Leader Replication')
  })
  it('names the part of a split section', () => {
    expect(dayRange(day([{ section: 0, part: 1, parts: 2 }]), sections)).toBe('Leaders and Followers (part 1 of 2)')
    expect(dayRange(day([{ section: 0, part: 2, parts: 2 }, { section: 1 }]), sections)).toBe('Leaders and Followers (part 2 of 2) → Problems with Replication Lag')
  })
  it('says nothing for a whole chapter or without section data', () => {
    expect(dayRange(day([{ section: 0 }, { section: 1 }, { section: 2 }]), sections)).toBeUndefined()
    expect(dayRange({ date: 'd', chapterId: '05', part: 1, parts: 1, cumulative: 0 }, sections)).toBeUndefined()
  })
})

describe('checking off days', () => {
  // Chapter 01 over two days, then 02 and 03.
  const schedule = buildSchedule([{ id: '01', length: 2 }, { id: '02', length: 1 }, { id: '03', length: 1 }], ['2026-01-05', '2026-01-07', '2026-01-09', '2026-01-12'])
  const key = (i: number) => dayKey(schedule[i])
  it('a past day not checked off counts as behind, even inside a multi-day chapter', () => {
    expect(planStatus(schedule, new Set(), '2026-01-07').label).toBe('1 reading day behind')
    expect(planStatus(schedule, new Set(), '2026-01-07', new Set([key(0)])).label).toBe('On track')
  })
  it('days checked ahead of schedule count as ahead', () => {
    expect(planStatus(schedule, new Set(), '2026-01-05', new Set([key(0), key(1)])).label).toBe('1 reading day ahead')
  })
  it("today's assignment skips checked days", () => {
    expect(todaysAssignment(schedule, new Set(), '2026-01-07')?.part).toBe(1)
    expect(todaysAssignment(schedule, new Set(), '2026-01-07', new Set([key(0)]))?.part).toBe(2)
    expect(todaysAssignment(schedule, new Set(), '2026-01-07', new Set([key(0), key(1)]))).toBeUndefined()
  })
  it('finished when every day is done', () => {
    expect(planStatus(schedule, new Set(['01']), '2026-01-09', new Set([key(2), key(3)])).finished).toBe(true)
  })
})

describe('planChapters', () => {
  it('uses section words, leaves out read chapters and done sections', () => {
    const refs = [
      { id: '01', words: 3000, sections: [{ words: 1000 }, { words: 2000, level: 2 as const }] },
      { id: '02', words: 5000 },
      { id: '03', sections: [{ words: 500 }, { words: 700 }, { words: 800 }] },
    ]
    const out = planChapters(refs, new Set(['02']), new Map([['03', new Set([0])]]))
    expect(out).toEqual([
      { id: '01', length: 3000, sections: [{ index: 0, words: 1000 }, { index: 1, words: 2000, level: 2 }] },
      { id: '03', length: 1500, sections: [{ index: 1, words: 700 }, { index: 2, words: 800 }] },
    ])
  })
  it('a chapter without word counts counts as the average chapter times its relative length', () => {
    const out = planChapters([{ id: 'a', words: 4000 }, { id: 'b', words: 2000 }, { id: 'c', relativeLength: 2 }], new Set())
    expect(out.map((c) => c.length)).toEqual([4000, 2000, 6000])
  })
  it('without any word counts, chapters are equal or follow relative length', () => {
    expect(planChapters([{ id: 'a' }, { id: 'b', relativeLength: 1.5 }], new Set()).map((c) => c.length)).toEqual([1, 1.5])
  })
  it('drops a chapter whose sections are all done', () => {
    expect(planChapters([{ id: 'a', sections: [{ words: 10 }] }], new Set(), new Map([['a', new Set([0])]]))).toEqual([])
  })
})

describe('doneSections', () => {
  it('collects whole sections from checked days, and a split section once all its parts are checked', () => {
    const s = buildSchedule([withSections('D', [500, 4000, 500])], days(3))
    const keys = s.map(dayKey)
    expect(doneSections(s, new Set([keys[0]])).get('D')).toEqual(new Set([0]))
    const all = doneSections(s, new Set(keys))
    expect(all.get('D')).toEqual(new Set([0, 1, 2]))
  })
})
