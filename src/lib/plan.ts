import type { PlanDay } from '../db'
import { addDays, daysBetween, weekday } from './dates'

export interface PlanChapter {
  id: string
  /** Reading load: words when the book has word counts, otherwise a relative length (1 = average chapter). */
  length: number
  /**
   * The chapter's sections still to read, in order, with their load. `index` points into the chapter's
   * sections in book.json. When present, their loads add up to `length`.
   */
  sections?: { index: number; words: number; level?: 1 | 2 }[]
}

/** The parts of book.json's chapter list that plans use. */
export interface ChapterLength {
  id: string
  relativeLength?: number
  words?: number
  sections?: { words: number; level?: 1 | 2 }[]
}

/**
 * The chapters left to plan, in book order, with their reading load. Read chapters are left out, and so
 * are sections already checked off in an earlier plan (`doneSections`), so a re-plan picks up mid-chapter.
 * Loads are in words when the book has word counts; a chapter without them counts as the average
 * chapter times its `relativeLength`. Without any word counts, loads are relative lengths (equal chapters
 * by default).
 */
export function planChapters(chapters: ChapterLength[], readIds: Set<string>, doneSections: Map<string, Set<number>> = new Map()): PlanChapter[] {
  const wordsOf = (c: ChapterLength) => c.words ?? (c.sections?.length ? c.sections.reduce((s, x) => s + x.words, 0) : undefined)
  const known = chapters.map(wordsOf).filter((w): w is number => !!w)
  const avg = known.length ? known.reduce((s, w) => s + w, 0) / known.length : undefined
  const out: PlanChapter[] = []
  for (const c of chapters) {
    if (readIds.has(c.id)) continue
    const done = doneSections.get(c.id) ?? new Set<number>()
    if (c.sections?.length) {
      const left = c.sections.map((s, index) => ({ index, words: s.words, ...(s.level && { level: s.level }) })).filter((s) => !done.has(s.index))
      if (!left.length) continue
      out.push({ id: c.id, length: left.reduce((s, x) => s + x.words, 0), sections: left })
    } else {
      out.push({ id: c.id, length: wordsOf(c) ?? (c.relativeLength ?? 1) * (avg ?? 1) })
    }
  }
  return out
}

/** Sections fully covered by checked-off days of a plan, per chapter (a split section needs all its parts). */
export function doneSections(schedule: PlanDay[], checked: Set<string>): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>()
  const parts = new Map<string, Set<number>>()
  for (const d of schedule) {
    if (!checked.has(dayKey(d))) continue
    for (const s of d.segments ?? []) {
      const set = out.get(d.chapterId) ?? new Set<number>()
      if (!s.parts) set.add(s.section)
      else {
        const k = `${d.chapterId}|${s.section}`
        const got = parts.get(k) ?? new Set<number>()
        got.add(s.part!)
        parts.set(k, got)
        if (got.size === s.parts) set.add(s.section)
      }
      out.set(d.chapterId, set)
    }
  }
  return out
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

/** A piece of reading: a section (or a whole chapter without section data), or one piece of a long one. */
interface Unit {
  chapterId: string
  size: number
  section?: number
  level?: 1 | 2
  part?: number
  parts?: number
}

/** Units bigger than this many days' load get cut into equal pieces. */
const SPLIT_AT = 1.25
/** A chapter remnant smaller than this share of a day's load is folded into the day before. */
export const REMNANT = 0.25
/** Cost of a break before a level 2 heading or inside a split section, as a share of a day's load. */
const PENALTY = { level2: 0.15, piece: 0.1 }

function toUnits(chapters: PlanChapter[], perDay: number): Unit[] {
  const units: Unit[] = []
  for (const c of chapters) {
    const pieces: Unit[] = c.sections?.length
      ? c.sections.map((s) => ({ chapterId: c.id, size: s.words, section: s.index, level: s.level }))
      : [{ chapterId: c.id, size: c.length }]
    for (const u of pieces) {
      const n = u.size > SPLIT_AT * perDay ? Math.max(2, Math.round(u.size / perDay)) : 1
      if (n <= 1) units.push(u)
      else for (let k = 1; k <= n; k++) units.push({ ...u, size: u.size / n, part: k, parts: n })
    }
  }
  return units
}

/** How bad it is to end a day just before unit `next` (0 = a natural break). */
function breakCost(prev: Unit, next: Unit | undefined, perDay: number): number {
  if (!next || next.chapterId !== prev.chapterId) return 0
  if (next.part && next.part > 1) return PENALTY.piece * perDay
  if (next.level === 2) return PENALTY.level2 * perDay
  return 0
}

/**
 * Spread the reading over the dates so each day has about the same load. Chapters with section data
 * are split at section boundaries (preferring top-level headings); a section or chapter longer than
 * about a day is cut into equal pieces ("part 1 of 2"). If less than a quarter of a day's load would be
 * left of a chapter, it is folded into the day before, so a day never holds just the last few pages.
 * A day that finishes one chapter and starts the next gets one PlanDay per chapter, in reading order.
 */
export function buildSchedule(chapters: PlanChapter[], dates: string[]): PlanDay[] {
  const total = chapters.reduce((s, c) => s + c.length, 0)
  if (!chapters.length || !dates.length || !(total > 0)) return []
  const perDay = total / dates.length
  const units = toUnits(chapters, perDay)
  const chapterLeft = (from: number, chapterId: string) => {
    let s = 0
    for (let j = from; j < units.length && units[j].chapterId === chapterId; j++) s += units[j].size
    return s
  }

  const days: { date: string; units: Unit[]; cumulative: number[] }[] = []
  let idx = 0
  let cum = 0
  dates.forEach((date, i) => {
    if (idx >= units.length) return
    const last = i === dates.length - 1
    // Aim for an equal share of what's left, so an earlier long or short day evens out over the rest.
    const target = last ? total : cum + (total - cum) / (dates.length - i)
    let end = idx + 1
    if (last) end = units.length
    else {
      // Choose where to stop: the unit boundary closest to the target, with a small cost for awkward breaks.
      let best = Infinity
      let c = cum
      for (let k = idx; k < units.length; k++) {
        c += units[k].size
        const cost = Math.abs(c - target) + breakCost(units[k], units[k + 1], perDay)
        if (cost < best) {
          best = cost
          end = k + 1
        }
        if (c > target + perDay) break
      }
      // Fold a small remnant of the chapter we stopped in into this day.
      const tail = units[end - 1]
      if (end < units.length && units[end].chapterId === tail.chapterId && chapterLeft(end, tail.chapterId) < REMNANT * perDay) {
        while (end < units.length && units[end].chapterId === tail.chapterId) end++
      }
    }
    const taken = units.slice(idx, end)
    const cumulative: number[] = []
    for (const u of taken) cumulative.push((cum += u.size))
    days.push({ date, units: taken, cumulative })
    idx = end
  })

  const out: PlanDay[] = []
  for (const d of days) {
    let i = 0
    while (i < d.units.length) {
      const chapterId = d.units[i].chapterId
      const mine: Unit[] = []
      let cumulative = 0
      while (i < d.units.length && d.units[i].chapterId === chapterId) {
        mine.push(d.units[i])
        cumulative = d.cumulative[i]
        i++
      }
      const withSections = mine.some((u) => u.section !== undefined)
      out.push({
        date: d.date,
        chapterId,
        part: 0,
        parts: 0,
        cumulative,
        load: mine.reduce((s, u) => s + u.size, 0),
        ...(withSections && { segments: mine.map((u) => ({ section: u.section!, ...(u.parts && { part: u.part, parts: u.parts }) })) }),
      })
    }
  }
  for (const c of chapters) {
    const mine = out.filter((d) => d.chapterId === c.id)
    mine.forEach((d, i) => {
      d.part = i + 1
      d.parts = mine.length
    })
  }
  return out
}

/** Key of a plan day for check-offs. */
export const dayKey = (d: Pick<PlanDay, 'date' | 'chapterId'>) => `${d.date}|${d.chapterId}`

/** A day is done when it was checked off or its chapter is Read. */
export const dayDone = (d: PlanDay, readIds: Set<string>, checked: Set<string>) => readIds.has(d.chapterId) || checked.has(dayKey(d))

/**
 * What a day covers, for display: "Leaders and Followers → Problems with Replication Lag", or one
 * section with its piece ("Leaders and Followers (part 1 of 2)"). Undefined without section data, or
 * when the day covers the whole chapter.
 */
export function dayRange(d: PlanDay, sections: { title: string }[] | undefined): string | undefined {
  const segs = d.segments
  if (!segs?.length || !sections?.length) return undefined
  const whole = segs.length === sections.length && segs.every((s, i) => s.section === i && !s.parts)
  if (whole) return undefined
  const label = (s: NonNullable<PlanDay['segments']>[number]) => {
    const t = sections[s.section]?.title ?? `Section ${s.section + 1}`
    return s.parts ? `${t} (part ${s.part} of ${s.parts})` : t
  }
  const first = label(segs[0])
  const lastSeg = segs[segs.length - 1]
  if (segs.length === 1) return first
  if (lastSeg.section === segs[0].section) return `${sections[segs[0].section]?.title} (parts ${segs[0].part} to ${lastSeg.part} of ${lastSeg.parts})`
  return `${first} → ${label(lastSeg)}`
}

export interface PlanStatus {
  /** Positive = behind by this many reading days; negative = ahead. */
  daysBehind: number
  label: string
  finished: boolean
}

/**
 * Status from the days done (checked off, or their chapter Read). Behind = the number of past reading
 * dates with a day not done. Ahead = the number of future reading dates already done, counting from the
 * next one after today. Otherwise on track.
 */
export function planStatus(schedule: PlanDay[], readIds: Set<string>, today: string, checked: Set<string> = new Set()): PlanStatus {
  const done = (d: PlanDay) => dayDone(d, readIds, checked)
  if (!schedule.length || schedule.every(done)) return { daysBehind: 0, label: 'Finished', finished: true }
  const dates = [...new Set(schedule.map((d) => d.date))].sort()
  const dateDone = (date: string) => schedule.filter((d) => d.date === date).every(done)
  let daysBehind = dates.filter((d) => d < today && !dateDone(d)).length
  if (!daysBehind) {
    if (dates.includes(today) && !dateDone(today)) daysBehind = 0
    else {
      let ahead = 0
      for (const d of dates.filter((x) => x > today)) {
        if (!dateDone(d)) break
        ahead++
      }
      daysBehind = -ahead
    }
  }
  const n = Math.abs(daysBehind)
  const unit = `reading day${n === 1 ? '' : 's'}`
  const label = daysBehind > 0 ? `${n} ${unit} behind` : daysBehind < 0 ? `${n} ${unit} ahead` : 'On track'
  return { daysBehind, label, finished: false }
}

/** What to read today: the first day not done that is scheduled on or before today (catch-up first). */
export function todaysAssignment(schedule: PlanDay[], readIds: Set<string>, today: string, checked: Set<string> = new Set()): PlanDay | undefined {
  return schedule.find((d) => d.date <= today && !dayDone(d, readIds, checked))
}

/**
 * Target date for a pace of `chaptersPerWeek`: the reading day on which the remaining chapters
 * (weighted by length) would be done at that pace, counting from `from` inclusive.
 * `chapterUnit` is the load of an average chapter (its word count when loads are words), so the pace
 * stays "chapters a week". Undefined when there is nothing to schedule.
 */
export function paceTargetDate(chapters: PlanChapter[], chaptersPerWeek: number, weekdays: number[], from: string, chapterUnit = 1): string | undefined {
  const days = new Set(weekdays)
  if (!chapters.length || !days.size || !(chaptersPerWeek > 0) || !(chapterUnit > 0)) return undefined
  const total = chapters.reduce((s, c) => s + c.length, 0) / chapterUnit
  const needed = Math.max(1, Math.ceil((total * days.size) / chaptersPerWeek - 1e-9))
  let d = from
  for (let found = 0; ; d = addDays(d, 1)) {
    if (days.has(weekday(d)) && ++found === needed) return d
  }
}
