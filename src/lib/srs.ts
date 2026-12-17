import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from 'ts-fsrs'
import type { StoredFsrsCard } from '../db'

export { Rating, State }
export type { Grade }

export const DEFAULT_RETENTION = 0.9

export function scheduler(retention = DEFAULT_RETENTION) {
  return fsrs(generatorParameters({ request_retention: retention, enable_fuzz: true }))
}

export function toStored(c: Card): StoredFsrsCard {
  return {
    due: c.due.toISOString(),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    last_review: c.last_review?.toISOString(),
  }
}

export function fromStored(s: StoredFsrsCard): Card {
  return {
    ...s,
    state: s.state as State,
    due: new Date(s.due),
    last_review: s.last_review ? new Date(s.last_review) : undefined,
  }
}

export function newCard(now = new Date()): StoredFsrsCard {
  return toStored(createEmptyCard(now))
}

export function grade(card: StoredFsrsCard, rating: Grade, now = new Date(), retention = DEFAULT_RETENTION): StoredFsrsCard {
  return toStored(scheduler(retention).next(fromStored(card), now, rating).card)
}

/** Human-readable next interval for each grade, for the buttons. */
export function previewIntervals(card: StoredFsrsCard, now = new Date(), retention = DEFAULT_RETENTION): Record<Grade, string> {
  const preview = scheduler(retention).repeat(fromStored(card), now)
  const out = {} as Record<Grade, string>
  for (const g of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Grade[]) {
    out[g] = humanInterval(preview[g].card.due.getTime() - now.getTime())
  }
  return out
}

export function humanInterval(ms: number): string {
  const min = ms / 60_000
  if (min < 60) return `${Math.max(1, Math.round(min))}m`
  const h = min / 60
  if (h < 24) return `${Math.round(h)}h`
  const d = h / 24
  if (d < 30) return `${Math.round(d)}d`
  const mo = d / 30
  if (mo < 12) return `${Math.round(mo)}mo`
  return `${(d / 365).toFixed(1)}y`
}

export const LEECH_LAPSES = 4
