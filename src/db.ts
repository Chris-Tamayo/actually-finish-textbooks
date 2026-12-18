import Dexie, { type Table } from 'dexie'

/** Every synced record carries these. `dirty` = changed locally and not yet pushed. */
export interface Synced {
  id: string
  updatedAt: number
  deleted?: boolean
  dirty?: 0 | 1
}

export type ChapterStatus = 'not-started' | 'reading' | 'read'

export interface Enrollment extends Synced {
  bookId: string
  /** When the book was started, or saved for later while `shelf` is 'want'. */
  startedAt: number
  /** 'want': saved to Want to read, not started. Absent: started (Reading, or Finished once every chapter is read). */
  shelf?: 'want'
}

export interface ChapterProgress extends Synced {
  bookId: string
  chapterId: string
  status: ChapterStatus
  startedAt?: number
  readAt?: number
  /** 0 = just read, 1..2 = recall checks done, 3 = Solid. */
  recallStage: number
  /** Local date (YYYY-MM-DD) the next recall check is due, if any. */
  nextRecallDue?: string
  /** Cards from this chapter are in the review queue (true once Read, or added by hand). */
  reviewEnabled: boolean
  /** Reading time you logged for this chapter when ticking a plan day off or finishing it. Tunes plan time estimates. */
  reading?: { date: string; words: number; minutes: number }[]
}

export interface StoredFsrsCard {
  due: string
  stability: number
  difficulty: number
  elapsed_days: number
  scheduled_days: number
  learning_steps: number
  reps: number
  lapses: number
  state: number
  last_review?: string
}

export interface CardState extends Synced {
  /** Same as the card id (deck card id or own card id). */
  bookId: string
  chapterId: string
  fsrs: StoredFsrsCard
  suspended?: boolean
  /** Flagged by the user to study again (Quizlet-style star). Doesn't change scheduling. */
  starred?: boolean
}

export type CardType = 'basic' | 'cloze' | 'code' | 'compare'

export interface OwnCard extends Synced {
  bookId: string
  chapterId: string
  type: CardType
  front: string
  back: string
  tags: string[]
  createdAt: number
}

export interface QA {
  id: string
  q: string
  a: string
  /** Own card made from this pair with "Make card", if any. */
  cardId?: string
}

export interface CompareTable {
  columns: string[]
  rows: { label: string; cells: string[] }[]
}

/** One notes page per chapter (spec 6.2). */
export interface ChapterNotes extends Synced {
  bookId: string
  chapterId: string
  questions: string
  qa: QA[]
  recallDump: string
  bigIdeas: [string, string, string]
  connect: string
  confusing: string
  scratch: string
  compare?: CompareTable
}

export interface PlanDay {
  date: string
  chapterId: string
  /** This is day `part` of the `parts` days the chapter is spread over. */
  part: number
  parts: number
  /** Cumulative units of reading done by the end of this day, per the plan. */
  cumulative: number
  /** Reading load of this day's share of the chapter (words when the book has word counts). */
  load?: number
  /**
   * The chapter's sections read this day, by index into the chapter's `sections` in book.json. A long
   * section can be split: `part` of `parts`. Absent when the chapter has no section data.
   */
  segments?: { section: number; part?: number; parts?: number }[]
}

export interface Plan extends Synced {
  bookId: string
  targetDate: string
  readingDays: number[]
  createdAt: number
  schedule: PlanDay[]
  /** Days checked off as read, by `dayKey` (date|chapterId). */
  checked?: string[]
}

export interface RecallAttempt extends Synced {
  bookId: string
  kind: 'after-reading' | 'chapter-check' | 'synthesis'
  chapterId?: string
  synthesisId?: string
  text: string
  hit: string[]
  missed: string[]
  createdAt: number
}

export interface ReviewLog extends Synced {
  cardId: string
  bookId: string
  rating: number
  wasNew: boolean
  reviewedAt: number
}

export interface Meta {
  key: string
  value: unknown
}

export class AppDB extends Dexie {
  enrollments!: Table<Enrollment, string>
  progress!: Table<ChapterProgress, string>
  cardStates!: Table<CardState, string>
  ownCards!: Table<OwnCard, string>
  notes!: Table<ChapterNotes, string>
  plans!: Table<Plan, string>
  attempts!: Table<RecallAttempt, string>
  reviewLogs!: Table<ReviewLog, string>
  meta!: Table<Meta, string>

  constructor(name = 'aft') {
    super(name)
    this.version(1).stores({
      enrollments: 'id, dirty',
      progress: 'id, bookId, dirty',
      cardStates: 'id, bookId, chapterId, fsrs.due, dirty',
      ownCards: 'id, bookId, chapterId, dirty',
      notes: 'id, bookId, dirty',
      plans: 'id, dirty',
      attempts: 'id, bookId, chapterId, synthesisId, dirty',
      reviewLogs: 'id, cardId, reviewedAt, dirty',
      meta: 'key',
    })
  }
}

export { SYNCED_TABLES, type SyncedTable } from './shared/sync-contract'

export let db = new AppDB()

/** For tests. */
export function useDb(next: AppDB) {
  db = next
}

/** Write a record, stamping it for sync. */
export async function save<T extends Synced>(table: Table<T, string>, rec: T): Promise<T> {
  const out = { ...rec, updatedAt: Date.now(), dirty: 1 as const }
  await table.put(out)
  notifyChange()
  return out
}

export async function softDelete<T extends Synced>(table: Table<T, string>, id: string) {
  const rec = await table.get(id)
  if (rec) await save(table, { ...rec, deleted: true })
}

export function alive<T extends Synced>(rows: T[]): T[] {
  return rows.filter((r) => !r.deleted)
}

export function uid(): string {
  return crypto.randomUUID()
}

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const row = await db.meta.get(key)
  return (row?.value as T) ?? fallback
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value })
  notifyChange()
}

// A tiny change bus so the UI can refresh and the sync loop can push.
type Listener = () => void
const listeners = new Set<Listener>()
export function onChange(fn: Listener) {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
export function notifyChange() {
  for (const fn of listeners) fn()
}
