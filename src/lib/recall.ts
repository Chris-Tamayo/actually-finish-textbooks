import { addDays } from './dates'

/** Days between recall checks for a chapter, by weight (spec 6.3, layer 2). */
export const RECALL_INTERVALS: Record<'core' | 'supporting' | 'light', number[]> = {
  core: [1, 7, 30],
  supporting: [1, 7, 30],
  light: [7],
}

export const SOLID = 3

export function stageLabel(stage: number, weight: keyof typeof RECALL_INTERVALS = 'core'): string {
  const total = RECALL_INTERVALS[weight].length
  if (stage >= total) return 'Solid'
  if (stage === 0) return 'Read'
  return `Recalled ${stage}/${total}`
}

/** When a chapter is marked Read: first check is due. */
export function firstRecallDue(readDay: string, weight: keyof typeof RECALL_INTERVALS = 'core'): string {
  return addDays(readDay, RECALL_INTERVALS[weight][0])
}

/**
 * After completing check number `stage + 1` on `doneDay`, return the new stage and the next due date.
 * The next interval counts from when you actually did the check, so a late check never piles up.
 */
export function advanceRecall(
  stage: number,
  doneDay: string,
  weight: keyof typeof RECALL_INTERVALS = 'core',
): { stage: number; nextDue?: string } {
  const intervals = RECALL_INTERVALS[weight]
  const next = stage + 1
  if (next >= intervals.length) return { stage: SOLID }
  return { stage: next, nextDue: addDays(doneDay, intervals[next]) }
}
