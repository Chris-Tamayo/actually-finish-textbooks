import type { ChapterProgress } from '../db'
import { formatDay } from './dates'
import { RECALL_INTERVALS } from './recall'

export type Weight = keyof typeof RECALL_INTERVALS

export interface Trail {
  text: string
  tone: 'solid' | 'due' | 'reading' | 'muted'
}

export const isSolid = (p: ChapterProgress | undefined, weight: Weight = 'core') => !!p && p.status === 'read' && p.recallStage >= RECALL_INTERVALS[weight].length

/**
 * The trailing status of a chapter row on the chapter path (docs/DESIGN.md, Chapter path):
 * Solid, Check due, Recall n/N, Read, Reading, the planned day, or nothing.
 */
export function chapterTrail(p: ChapterProgress | undefined, today: string, weight: Weight = 'core', plannedDay?: string): Trail | undefined {
  if (p?.status === 'read') {
    const total = RECALL_INTERVALS[weight].length
    if (p.recallStage >= total) return { text: 'Solid', tone: 'solid' }
    if (p.nextRecallDue && p.nextRecallDue <= today) return { text: 'Check due', tone: 'due' }
    return { text: p.recallStage ? `Recall ${p.recallStage}/${total}` : 'Read', tone: 'muted' }
  }
  if (p?.status === 'reading') return { text: 'Reading', tone: 'reading' }
  if (plannedDay) return { text: plannedDay === today ? 'Today' : plannedDay < today ? 'Catch up' : formatDay(plannedDay), tone: 'muted' }
  return undefined
}
