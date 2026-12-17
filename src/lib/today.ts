import { addDays, weekday } from './dates'

/** Rough review time: about 10 seconds a card, at least a minute. */
export function reviewMinutes(cards: number): number {
  return cards > 0 ? Math.max(1, Math.round((cards * 10) / 60)) : 0
}

export interface WeekCell {
  date: string
  /** Weekday initial, M T W T F S S. */
  initial: string
  state: 'done' | 'today' | 'planned' | 'off'
  /** Chapter number planned that day, if any. */
  chapter?: string
}

const INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/** Monday of the week that holds `day`. */
export function weekStart(day: string): string {
  return addDays(day, -((weekday(day) + 6) % 7))
}

/**
 * The week strip on Today (docs/DESIGN.md, Week strip): Monday to Sunday of this week.
 * A day with study activity is done; today is outlined unless already done; a future day with
 * planned reading is planned and shows its chapter number.
 */
export function weekStrip(today: string, activity: Set<string>, planned: Map<string, string>): WeekCell[] {
  const start = weekStart(today)
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i)
    const state: WeekCell['state'] = activity.has(date) ? 'done' : date === today ? 'today' : date > today && planned.has(date) ? 'planned' : 'off'
    return { date, initial: INITIALS[weekday(date)], state, chapter: planned.get(date) }
  })
}

/** "Thursday, December 17" for the Today header. */
export function longDate(day: string, locale?: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' })
}

const SMALL_WORDS = new Set(['a', 'an', 'and', 'the', 'of', 'for', 'to', 'in', 'on', 'with'])

/** Short name for a cover tile: initials of the title's main words, "DDIA" for Designing Data-Intensive Applications. */
export function shortName(title: string, max = 4): string {
  const words = title.split(/[\s-]+/).filter((w) => w && !SMALL_WORDS.has(w.toLowerCase()))
  return words
    .map((w) => w[0].toUpperCase())
    .join('')
    .slice(0, max)
}
