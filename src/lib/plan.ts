import type { PlanDay } from '../db'
import { addDays, daysBetween, weekday } from './dates'

export interface PlanChapter {
  id: string
  length: number
}

/** All reading days from `from` to `to` inclusive that fall on one of `weekdays`. */
export function readingDates(from: string, to: string, weekdays: number[]): string[] {
  const out: string[] = []
  const n = daysBetween(from, to)
  for (let i = 0; i <= n; i++) {
    const d = addDays(from, i)
    if (weekdays.includes(weekday(d))) out.push(d)
  }
  return out
}

/**
 * Spread chapters across reading days by length. A long chapter can span several days
 * ("day 2 of 3"); a day can also finish one chapter and start the next, in which case the
 * day is assigned to the chapter it ends in.
 */
export function buildSchedule(chapters: PlanChapter[], dates: string[]): PlanDay[] {
  if (!chapters.length || !dates.length) return []
  const total = chapters.reduce((s, c) => s + c.length, 0)
  const perDay = total / dates.length
  const ends: number[] = []
  let acc = 0
  for (const c of chapters) ends.push((acc += c.length))

  const days: PlanDay[] = []
  dates.forEach((date, i) => {
    const cumulative = i === dates.length - 1 ? total : perDay * (i + 1)
    // The chapter being read at the end of this day's quota.
    let idx = ends.findIndex((e) => e >= cumulative - 1e-9)
    if (idx < 0) idx = chapters.length - 1
    days.push({ date, chapterId: chapters[idx].id, part: 0, parts: 0, cumulative })
  })
  // Make sure every chapter appears at least once: if a short chapter was skipped over
  // inside one day, attach it to that day by inserting the earlier chapter id first.
  for (const c of chapters) {
    if (!days.some((d) => d.chapterId === c.id)) {
      const endOfC = ends[chapters.indexOf(c)]
      const day = days.find((d) => d.cumulative >= endOfC) ?? days[days.length - 1]
      days.splice(days.indexOf(day), 0, { ...day, chapterId: c.id, cumulative: endOfC })
    }
  }
  days.sort((a, b) => (a.date === b.date ? a.cumulative - b.cumulative : a.date < b.date ? -1 : 1))
  for (const c of chapters) {
    const mine = days.filter((d) => d.chapterId === c.id)
    mine.forEach((d, i) => {
      d.part = i + 1
      d.parts = mine.length
    })
  }
  return days
}

export interface PlanStatus {
  /** Positive = behind by this many reading days; negative = ahead. */
  daysBehind: number
  label: string
  finished: boolean
}

/**
 * Behind means a chapter's last scheduled day has passed and it isn't Read. Being in the middle of a
 * multi-day chapter is never "behind". Ahead means the next unread chapter isn't scheduled to start yet.
 */
export function planStatus(schedule: PlanDay[], readIds: Set<string>, today: string): PlanStatus {
  const order = [...new Set(schedule.map((d) => d.chapterId))]
  const dates = [...new Set(schedule.map((d) => d.date))].sort()
  const firstDay = (id: string) => schedule.find((d) => d.chapterId === id)!.date
  const lastDay = (id: string) => schedule.filter((d) => d.chapterId === id).pop()!.date
  const unread = order.filter((id) => !readIds.has(id))
  if (!unread.length) return { daysBehind: 0, label: 'Finished', finished: true }

  const overdue = unread.filter((id) => lastDay(id) < today)
  let daysBehind = 0
  if (overdue.length) {
    const since = lastDay(overdue[0])
    daysBehind = dates.filter((d) => d > since && d < today).length + 1
  } else {
    const start = firstDay(unread[0])
    if (start > today) daysBehind = -dates.filter((d) => d >= today && d < start).length
  }
  const n = Math.abs(daysBehind)
  const unit = `reading day${n === 1 ? '' : 's'}`
  const label = daysBehind > 0 ? `${n} ${unit} behind` : daysBehind < 0 ? `${n} ${unit} ahead` : 'On track'
  return { daysBehind, label, finished: false }
}

/** What to read today: the first unread chapter scheduled on or before today, if today is a reading day or we're behind. */
export function todaysAssignment(schedule: PlanDay[], readIds: Set<string>, today: string): PlanDay | undefined {
  const todays = schedule.filter((d) => d.date === today && !readIds.has(d.chapterId))
  const overdue = schedule.filter((d) => d.date < today && !readIds.has(d.chapterId))
  return overdue[0] ?? todays[0]
}

/**
 * Target date for a pace of `chaptersPerWeek`: the reading day on which the remaining chapters
 * (weighted by length) would be done at that pace, counting from `from` inclusive.
 * Undefined when there is nothing to schedule.
 */
export function paceTargetDate(chapters: PlanChapter[], chaptersPerWeek: number, weekdays: number[], from: string): string | undefined {
  const days = new Set(weekdays)
  if (!chapters.length || !days.size || !(chaptersPerWeek > 0)) return undefined
  const total = chapters.reduce((s, c) => s + c.length, 0)
  const needed = Math.max(1, Math.ceil((total * days.size) / chaptersPerWeek - 1e-9))
  let d = from
  for (let found = 0; ; d = addDays(d, 1)) {
    if (days.has(weekday(d)) && ++found === needed) return d
  }
}
