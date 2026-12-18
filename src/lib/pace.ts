import type { PlanDay } from '../db'
import type { PlanChapter } from './plan'
import { addDays, weekday } from './dates'

/**
 * Words a minute assumed before you've logged any reading. Adults read ordinary nonfiction silently at
 * about 240 words a minute (Brysbaert, 2019); careful reading of a technical book, with code, diagrams
 * and the odd re-read, is a good deal slower, so plans start from 150.
 */
export const DEFAULT_WPM = 150
/** Minutes a day the plan editor suggests. */
export const DEFAULT_MINUTES = 30
/**
 * How many minutes of reading the default pace counts as, when it's blended with yours. Your own pace
 * takes over as you log more: after 30 logged minutes it's half yours, after 5 hours about 90%.
 */
const PRIOR_MINUTES = 30
/** Only the most recent logs count, so the estimate follows you as you get faster (or the book gets harder). */
const RECENT = 20
/** A book's own logs are used once they cover this many minutes; before that, logs from every book. */
const BOOK_MINUTES = 30

export interface ReadingLog {
  /** Local date (YYYY-MM-DD) the reading was done. */
  date: string
  words: number
  minutes: number
}

export interface ReadingSpeed {
  wpm: number
  /** Minutes of logged reading behind the estimate (0 = the default pace). */
  loggedMinutes: number
  /** Whether the logs came from this book alone. */
  fromBook: boolean
}

const valid = (l: ReadingLog) => l.words > 0 && l.minutes > 0 && Number.isFinite(l.words) && Number.isFinite(l.minutes)

/**
 * Your reading speed: the default pace blended with your logged reading (words over minutes, most recent
 * first), using this book's logs once there are enough of them, otherwise logs from every book.
 */
export function readingSpeed(bookLogs: ReadingLog[], allLogs: ReadingLog[] = bookLogs): ReadingSpeed {
  const recent = (logs: ReadingLog[]) => logs.filter(valid).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, RECENT)
  const book = recent(bookLogs)
  const fromBook = book.reduce((s, l) => s + l.minutes, 0) >= BOOK_MINUTES
  const logs = fromBook ? book : recent(allLogs)
  const words = logs.reduce((s, l) => s + l.words, 0)
  const minutes = logs.reduce((s, l) => s + l.minutes, 0)
  const wpm = (words + PRIOR_MINUTES * DEFAULT_WPM) / (minutes + PRIOR_MINUTES)
  return { wpm: Math.round(wpm), loggedMinutes: minutes, fromBook: fromBook && minutes > 0 }
}

/** Minutes to read `words` at `wpm`, rounded to 5 (at least 5). */
export function minutesFor(words: number, wpm: number): number {
  if (!(words > 0) || !(wpm > 0)) return 0
  return Math.max(5, Math.round(words / wpm / 5) * 5)
}

/** "25 min", "1 hr", "1 hr 10 min". */
export function formatMinutes(min: number): string {
  const m = Math.round(min)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest ? `${h} hr ${rest} min` : `${h} hr`
}

/** The `n`th date (1-based) from `from` inclusive that falls on one of `weekdays`. */
export function nthReadingDate(from: string, n: number, weekdays: number[]): string | undefined {
  const days = new Set(weekdays)
  if (!days.size || !(n >= 1)) return undefined
  let d = from
  for (let found = 0; ; d = addDays(d, 1)) {
    if (days.has(weekday(d)) && ++found === n) return d
  }
}

/**
 * Target date for reading about `minutesPerDay` on each reading day at `wpm`: the reading day on which
 * the remaining words would be done, counting from `from` inclusive. Loads must be words.
 */
export function minutesTargetDate(chapters: PlanChapter[], minutesPerDay: number, wpm: number, weekdays: number[], from: string): string | undefined {
  const words = chapters.reduce((s, c) => s + c.length, 0)
  if (!chapters.length || !(minutesPerDay > 0) || !(wpm > 0) || !(words > 0)) return undefined
  return nthReadingDate(from, Math.max(1, Math.ceil(words / (minutesPerDay * wpm) - 1e-9)), weekdays)
}

/**
 * Reading time per date of a schedule (a date can hold more than one chapter), and the average over its
 * dates, both rounded like `minutesFor`. Days without a load (plans saved before loads were stored) are
 * left out. Pass `skip` to leave out days already done.
 */
export function scheduleMinutes(
  schedule: Pick<PlanDay, 'date' | 'load'>[],
  wpm: number,
  skip: (d: Pick<PlanDay, 'date' | 'load'>) => boolean = () => false,
): { byDate: Map<string, number>; average: number } {
  const words = new Map<string, number>()
  for (const d of schedule) if (d.load && !skip(d)) words.set(d.date, (words.get(d.date) ?? 0) + d.load)
  const byDate = new Map([...words].map(([date, w]) => [date, minutesFor(w, wpm)]))
  const total = [...words.values()].reduce((s, w) => s + w, 0)
  return { byDate, average: words.size ? minutesFor(total / words.size, wpm) : 0 }
}
