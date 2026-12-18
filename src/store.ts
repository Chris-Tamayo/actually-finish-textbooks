import { chapterContent, deckCards, getPack, packs } from './content'
import type { DeckCard } from './content/schema'
import {
  alive,
  db,
  getMeta,
  notifyChange,
  save,
  setMeta,
  softDelete,
  uid,
  type CardState,
  type CardType,
  type ChapterNotes,
  type ChapterProgress,
  type Enrollment,
  type OwnCard,
  type Plan,
  type PlanDay,
  type RecallAttempt,
  SYNCED_TABLES,
} from './db'
import { addDays, parseDay, toDay } from './lib/dates'
import { buildSchedule, dayKey, doneSections, planChapters, readingDates, type PlanChapter } from './lib/plan'
import { advanceRecall, firstRecallDue } from './lib/recall'
import { grade, LEECH_LAPSES, newCard, type Grade } from './lib/srs'

export const progressId = (bookId: string, chapterId: string) => `${bookId}/${chapterId}`

export interface Settings {
  newPerDay: number
  maxReviewsPerDay: number
  retention: number
}
export const DEFAULT_SETTINGS: Settings = { newPerDay: 15, maxReviewsPerDay: 200, retention: 0.9 }
export const getSettings = async (): Promise<Settings> => ({ ...DEFAULT_SETTINGS, ...(await getMeta<Partial<Settings>>('settings', {})) })

const clamp = (v: number, lo: number, hi: number, fallback: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback)

/** Saves review settings, clamped to sane ranges (retention 0.8 to 0.95). Returns what was stored. */
export async function saveSettings(next: Partial<Settings>): Promise<Settings> {
  const merged = { ...(await getSettings()), ...next }
  const out: Settings = {
    newPerDay: Math.round(clamp(merged.newPerDay, 0, 200, DEFAULT_SETTINGS.newPerDay)),
    maxReviewsPerDay: Math.round(clamp(merged.maxReviewsPerDay, 0, 2000, DEFAULT_SETTINGS.maxReviewsPerDay)),
    retention: Math.round(clamp(merged.retention, 0.8, 0.95, DEFAULT_SETTINGS.retention) * 100) / 100,
  }
  await setMeta('settings', out)
  return out
}

function weightOf(bookId: string, chapterId: string) {
  return chapterContent(bookId, chapterId)?.weight ?? 'core'
}

// ---------- Library and progress ----------

/** Start a book. A book saved to Want to read moves to Reading; a book On hold is resumed. */
export async function enroll(bookId: string) {
  const existing = await db.enrollments.get(bookId)
  if (existing && !existing.deleted && !existing.shelf) {
    if (existing.pausedAt) await resumeBook(bookId)
    return
  }
  await save(db.enrollments, { id: bookId, bookId, startedAt: Date.now(), updatedAt: 0 })
}

/**
 * Put a started book On hold: it leaves Reading and Today's reading assignments, and keeps all its
 * progress, notes, cards and plan. Cards from chapters already read stay in reviews, so what was
 * learned isn't forgotten while the book waits.
 */
export async function pauseBook(bookId: string, now = Date.now()) {
  const existing = await db.enrollments.get(bookId)
  if (!existing || existing.deleted || existing.shelf || existing.pausedAt) return
  await save(db.enrollments, { ...existing, pausedAt: now })
}

/**
 * Take a book off hold. Its reading plan's target date moves out by the days it was on hold, so the
 * plan picks up where it left off instead of showing the book as behind.
 */
export async function resumeBook(bookId: string, now = Date.now()) {
  const existing = await db.enrollments.get(bookId)
  if (!existing || existing.deleted || !existing.pausedAt) return
  const { pausedAt, ...rest } = existing
  await save(db.enrollments, rest)
  const plan = await getPlan(bookId)
  const days = Math.round((parseDay(toDay(now)).getTime() - parseDay(toDay(pausedAt)).getTime()) / 86_400_000)
  if (plan && days > 0) await pushTarget(plan, days)
}

/**
 * Start a book over: chapter progress, recall history, card scheduling and the reading plan are
 * cleared, and the book goes back to Reading with nothing read. The user's own notes and own cards
 * are kept (they're their writing). Review history is kept too.
 */
export async function resetBook(bookId: string) {
  // Progress and card states are overwritten as fresh rather than deleted, so later writes to the same ids start clean.
  for (const p of await db.progress.where('bookId').equals(bookId).toArray()) {
    await save(db.progress, { id: p.id, bookId, chapterId: p.chapterId, status: 'not-started', recallStage: 0, reviewEnabled: false, updatedAt: 0 })
  }
  for (const c of await db.cardStates.where('bookId').equals(bookId).toArray()) {
    if (!c.deleted) await save(db.cardStates, { ...c, fsrs: newCard(new Date()) })
  }
  for (const a of await db.attempts.where('bookId').equals(bookId).toArray()) if (!a.deleted) await save(db.attempts, { ...a, deleted: true })
  await deletePlan(bookId)
  await save(db.enrollments, { id: bookId, bookId, startedAt: Date.now(), updatedAt: 0 })
}

/** Save a book to Want to read. Does nothing if it's already in the library. */
export async function wantToRead(bookId: string) {
  const existing = await db.enrollments.get(bookId)
  if (existing && !existing.deleted) return
  await save(db.enrollments, { id: bookId, bookId, startedAt: Date.now(), shelf: 'want', updatedAt: 0 })
}

/** Take a book off Want to read. Started books stay: their progress lives on. */
export async function removeWant(bookId: string) {
  const existing = await db.enrollments.get(bookId)
  if (existing && !existing.deleted && existing.shelf === 'want') await save(db.enrollments, { ...existing, deleted: true })
}

/** Every book in the user's library, started or saved, oldest first. */
export async function libraryEntries(): Promise<Enrollment[]> {
  return alive(await db.enrollments.toArray())
    .filter((e) => getPack(e.bookId))
    .sort((a, b) => a.startedAt - b.startedAt)
}

/** Started books that aren't On hold, oldest first: the ones Today assigns reading for. */
export async function activeBookIds(): Promise<string[]> {
  const ids = new Set(alive(await db.enrollments.toArray()).filter((e) => !e.pausedAt).map((e) => e.bookId))
  return (await enrolledBookIds()).filter((id) => ids.has(id))
}

/** Started books (not ones only saved to Want to read), oldest first. */
export async function enrolledBookIds(): Promise<string[]> {
  return alive(await db.enrollments.toArray())
    .filter((e) => getPack(e.bookId) && !e.shelf)
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((e) => e.bookId)
}

export async function getProgress(bookId: string, chapterId: string): Promise<ChapterProgress> {
  const id = progressId(bookId, chapterId)
  return (
    (await db.progress.get(id)) ?? {
      id,
      bookId,
      chapterId,
      status: 'not-started',
      recallStage: 0,
      reviewEnabled: false,
      updatedAt: 0,
    }
  )
}

export async function bookProgress(bookId: string): Promise<Record<string, ChapterProgress>> {
  const rows = await db.progress.where('bookId').equals(bookId).toArray()
  return Object.fromEntries(rows.map((r) => [r.chapterId, r]))
}

export async function startReading(bookId: string, chapterId: string) {
  await enroll(bookId)
  const p = await getProgress(bookId, chapterId)
  if (p.status === 'not-started') await save(db.progress, { ...p, status: 'reading', startedAt: Date.now() })
}

export async function markRead(bookId: string, chapterId: string) {
  await enroll(bookId)
  const p = await getProgress(bookId, chapterId)
  if (p.status === 'read') return
  const today = toDay()
  await save(db.progress, {
    ...p,
    status: 'read',
    startedAt: p.startedAt ?? Date.now(),
    readAt: Date.now(),
    recallStage: 0,
    nextRecallDue: firstRecallDue(today, weightOf(bookId, chapterId)),
    reviewEnabled: true,
  })
}

export async function markUnread(bookId: string, chapterId: string) {
  const p = await getProgress(bookId, chapterId)
  await save(db.progress, { ...p, status: 'reading', readAt: undefined, nextRecallDue: undefined, recallStage: 0 })
}

/** Put a chapter's progress back as it was. */
export async function restoreProgress(prev: ChapterProgress) {
  const cur = await getProgress(prev.bookId, prev.chapterId)
  return save(db.progress, { ...prev, id: cur.id })
}

/**
 * Uncheck a chapter on the book page's chapter path. With `prev` (its progress from before it was
 * checked, in the same visit) everything goes back as it was; otherwise it goes back to Reading.
 */
export async function uncheckChapter(bookId: string, chapterId: string, prev?: ChapterProgress) {
  const p = await getProgress(bookId, chapterId)
  if (p.status !== 'read') return
  if (prev && prev.status !== 'read') return restoreProgress(prev)
  return markUnread(bookId, chapterId)
}

export async function setReviewEnabled(bookId: string, chapterId: string, enabled: boolean) {
  await enroll(bookId)
  const p = await getProgress(bookId, chapterId)
  await save(db.progress, { ...p, reviewEnabled: enabled })
}

// ---------- Notes ----------

export function emptyNotes(bookId: string, chapterId: string): ChapterNotes {
  return {
    id: progressId(bookId, chapterId),
    bookId,
    chapterId,
    questions: '',
    qa: [],
    recallDump: '',
    bigIdeas: ['', '', ''],
    connect: '',
    confusing: '',
    scratch: '',
    updatedAt: 0,
  }
}

export async function getNotes(bookId: string, chapterId: string): Promise<ChapterNotes> {
  const n = await db.notes.get(progressId(bookId, chapterId))
  return n && !n.deleted ? n : emptyNotes(bookId, chapterId)
}

export async function saveNotes(notes: ChapterNotes) {
  await save(db.notes, notes)
}

/**
 * Read-modify-write a chapter's notes in one transaction, so autosaves from different
 * sections (each holding a possibly stale copy) never overwrite each other.
 */
export async function updateNotes(bookId: string, chapterId: string, change: (n: ChapterNotes) => ChapterNotes) {
  return db.transaction('rw', db.notes, async () => save(db.notes, change(await getNotes(bookId, chapterId))))
}

// ---------- Cards ----------

/** A card as the review screen sees it, whether authored (deck) or the user's own. */
export interface ReviewCard {
  id: string
  bookId: string
  chapterId: string
  type: CardType
  front: string
  back: string
  tags: string[]
  source: 'deck' | 'own'
  state?: CardState
}

export function fromDeck(bookId: string, chapterId: string, c: DeckCard): ReviewCard {
  return { id: c.id, bookId, chapterId, type: c.type, front: c.front, back: c.back, tags: c.tags, source: 'deck' }
}

export function fromOwn(c: OwnCard): ReviewCard {
  return { ...c, source: 'own' }
}

export async function chapterCards(bookId: string, chapterId: string): Promise<ReviewCard[]> {
  const own = alive(await db.ownCards.where('chapterId').equals(chapterId).toArray()).filter((c) => c.bookId === bookId)
  const cards = [...deckCards(bookId, chapterId).map((c) => fromDeck(bookId, chapterId, c)), ...own.map(fromOwn)]
  const states = await db.cardStates.bulkGet(cards.map((c) => c.id))
  return cards.map((c, i) => ({ ...c, state: states[i] ?? undefined }))
}

export async function addOwnCard(input: { bookId: string; chapterId: string; type: CardType; front: string; back: string; tags?: string[] }) {
  return save(db.ownCards, { id: uid(), tags: [], createdAt: Date.now(), updatedAt: 0, ...input })
}

export async function updateOwnCard(card: OwnCard) {
  return save(db.ownCards, card)
}

export async function deleteOwnCard(id: string) {
  await softDelete(db.ownCards, id)
}

export async function setSuspended(card: ReviewCard, suspended: boolean) {
  const state = card.state ?? { id: card.id, bookId: card.bookId, chapterId: card.chapterId, fsrs: newCard(), updatedAt: 0 }
  await save(db.cardStates, { ...state, suspended })
}

export async function setStarred(card: ReviewCard, starred: boolean) {
  const state = card.state ?? { id: card.id, bookId: card.bookId, chapterId: card.chapterId, fsrs: newCard(), updatedAt: 0 }
  return save(db.cardStates, { ...state, starred })
}

/** Every starred card that still exists and isn't suspended, from any chapter, interleaved across chapters. */
export async function starredCards(): Promise<ReviewCard[]> {
  const starred = alive(await db.cardStates.toArray()).filter((s) => s.starred && !s.suspended)
  const chapters = new Map(starred.map((s) => [`${s.bookId}/${s.chapterId}`, s]))
  const ids = new Set(starred.map((s) => s.id))
  const out: ReviewCard[] = []
  for (const s of chapters.values()) out.push(...(await chapterCards(s.bookId, s.chapterId)).filter((c) => ids.has(c.id)))
  return interleave(out)
}

export function isLeech(card: ReviewCard) {
  return (card.state?.fsrs.lapses ?? 0) >= LEECH_LAPSES
}

/** Every card in the review queue scope: chapters with reviews enabled, across enrolled books. */
async function cardsInScope(): Promise<ReviewCard[]> {
  const enabled = alive(await db.progress.toArray()).filter((p) => p.reviewEnabled)
  const out: ReviewCard[] = []
  for (const p of enabled) out.push(...(await chapterCards(p.bookId, p.chapterId)))
  return out
}

function newIntroducedToday(logs: { wasNew: boolean; reviewedAt: number }[]) {
  const today = toDay()
  return logs.filter((l) => l.wasNew && toDay(l.reviewedAt) === today).length
}

export interface Queue {
  due: ReviewCard[]
  fresh: ReviewCard[]
  newLeftToday: number
}

/** Due cards first (oldest due first), then new cards up to today's cap. Interleaved across chapters and books. */
/** Tag on deck cards that test a term's definition; drives the Review "Terms only" filter. */
export const TERM_TAG = 'term'

/**
 * Due and new cards in scope. With `tag`, only cards carrying it, and the new-card
 * allowance is filled from those cards, so a filter never comes back empty just
 * because other new cards were first in line.
 */
export async function reviewQueue(now = new Date(), opts: { tag?: string } = {}): Promise<Queue> {
  const settings = await getSettings()
  const cards = (await cardsInScope()).filter((c) => !c.state?.suspended && (!opts.tag || (c.tags ?? []).includes(opts.tag)))
  const due = cards
    .filter((c) => c.state && c.state.fsrs.reps > 0 && new Date(c.state.fsrs.due) <= now)
    .sort((a, b) => a.state!.fsrs.due.localeCompare(b.state!.fsrs.due))
    .slice(0, settings.maxReviewsPerDay)
  // Cards in learning steps that are due later today also count as due when their time comes;
  // new cards are ones never reviewed.
  const logs = await db.reviewLogs.where('reviewedAt').above(now.getTime() - 86_400_000).toArray()
  const newLeftToday = Math.max(0, settings.newPerDay - newIntroducedToday(logs))
  const fresh = interleave(cards.filter((c) => !c.state || c.state.fsrs.reps === 0)).slice(0, newLeftToday)
  return { due: interleave(due), fresh, newLeftToday }
}

/** Round-robin across chapters so review isn't blocked by chapter. */
function interleave(cards: ReviewCard[]): ReviewCard[] {
  const groups = new Map<string, ReviewCard[]>()
  for (const c of cards) {
    const k = `${c.bookId}/${c.chapterId}`
    groups.set(k, [...(groups.get(k) ?? []), c])
  }
  const lists = [...groups.values()]
  const out: ReviewCard[] = []
  for (let i = 0; out.length < cards.length; i++) for (const l of lists) if (l[i]) out.push(l[i])
  return out
}

export async function gradeCard(card: ReviewCard, rating: Grade, now = new Date()) {
  const settings = await getSettings()
  const prev = card.state?.fsrs ?? newCard(now)
  const wasNew = prev.reps === 0
  const fsrs = grade(prev, rating, now, settings.retention)
  const state: CardState = { id: card.id, bookId: card.bookId, chapterId: card.chapterId, fsrs, suspended: card.state?.suspended, starred: card.state?.starred, updatedAt: 0 }
  await save(db.cardStates, state)
  await save(db.reviewLogs, { id: uid(), cardId: card.id, bookId: card.bookId, rating, wasNew, reviewedAt: now.getTime(), updatedAt: 0 })
  return state
}

export async function getOwnCard(id: string): Promise<OwnCard | undefined> {
  const c = await db.ownCards.get(id)
  return c && !c.deleted ? c : undefined
}

/**
 * Replace a deck card with an own card the user can edit (spec 5.4): copies the text into a new own card
 * in the same chapter and suspends the deck card. Returns the new own card.
 */
export async function copyToOwnCard(card: ReviewCard, edits?: { front: string; back: string }) {
  const own = await addOwnCard({ bookId: card.bookId, chapterId: card.chapterId, type: card.type, front: edits?.front ?? card.front, back: edits?.back ?? card.back, tags: card.tags })
  if (card.source === 'deck') await setSuspended(card, true)
  return own
}

/** When the next already-seen card in review scope comes due (ISO time), or undefined if none. */
export async function nextReviewDue(): Promise<string | undefined> {
  const dues = (await cardsInScope()).filter((c) => c.state && !c.state.suspended && c.state.fsrs.reps > 0).map((c) => c.state!.fsrs.due)
  return dues.sort()[0]
}

/** Pull a chapter's cards for specific key ideas forward (missed in a recall): make them due now. */
export async function pullForward(bookId: string, chapterId: string, keyIdeaIds: string[]) {
  const ids = deckCards(bookId, chapterId)
    .filter((c) => c.keyIdeaId && keyIdeaIds.includes(c.keyIdeaId))
    .map((c) => c.id)
  const now = new Date().toISOString()
  for (const id of ids) {
    const s = await db.cardStates.get(id)
    if (s && s.fsrs.reps > 0 && s.fsrs.due > now) await save(db.cardStates, { ...s, fsrs: { ...s.fsrs, due: now } })
  }
}

// ---------- Recall checks and synthesis ----------

export interface RecallDue {
  kind: 'chapter-check' | 'synthesis'
  bookId: string
  chapterId?: string
  synthesisId?: string
  due: string
  title: string
}

export async function recallDueList(today = toDay()): Promise<RecallDue[]> {
  const out: RecallDue[] = []
  const progress = alive(await db.progress.toArray())
  for (const p of progress) {
    if (p.status === 'read' && p.nextRecallDue && p.nextRecallDue <= today) {
      const ch = getPack(p.bookId)?.book.chapters.find((c) => c.id === p.chapterId)
      if (ch) out.push({ kind: 'chapter-check', bookId: p.bookId, chapterId: p.chapterId, due: p.nextRecallDue, title: `Ch ${ch.number}: ${ch.title}` })
    }
  }
  const attempts = alive(await db.attempts.toArray())
  for (const pack of packs) {
    const read = new Map(progress.filter((p) => p.bookId === pack.book.id && p.status === 'read').map((p) => [p.chapterId, p]))
    for (const s of pack.synthesis) {
      if (s.retired) continue
      const after = read.get(s.afterChapter)
      if (!after || attempts.some((a) => a.synthesisId === s.id)) continue
      out.push({ kind: 'synthesis', bookId: pack.book.id, synthesisId: s.id, due: toDay(after.readAt!), title: 'Synthesis review' })
    }
  }
  return out.sort((a, b) => a.due.localeCompare(b.due))
}

/**
 * Read chapters still waiting for their after-reading recall (the blank page and self-check of the
 * finish flow), oldest first. A chapter checked off on the book page lands here until its finish
 * flow is done.
 */
/** Whether the chapter has any recall attempt (the after-reading dump or a later check). */
export async function hasRecalled(bookId: string, chapterId: string): Promise<boolean> {
  return alive(await db.attempts.toArray()).some((a) => a.bookId === bookId && a.chapterId === chapterId)
}

export async function afterReadingDue(): Promise<{ bookId: string; chapterId: string; title: string }[]> {
  const done = new Set(alive(await db.attempts.toArray()).filter((a) => a.kind === 'after-reading' && a.chapterId).map((a) => `${a.bookId}/${a.chapterId}`))
  return alive(await db.progress.toArray())
    .filter((p) => p.status === 'read' && !done.has(`${p.bookId}/${p.chapterId}`))
    .sort((a, b) => (a.readAt ?? 0) - (b.readAt ?? 0))
    .flatMap((p) => {
      const ch = getPack(p.bookId)?.book.chapters.find((c) => c.id === p.chapterId)
      return ch ? [{ bookId: p.bookId, chapterId: p.chapterId, title: `Ch ${ch.number}: ${ch.title}` }] : []
    })
}

/** At most one a day on Today (spec 5.5). Synthesis waits until no chapter check is overdue. */
export async function todaysRecall(today = toDay()): Promise<RecallDue | undefined> {
  const doneToday = alive(await db.attempts.toArray()).some((a) => a.kind !== 'after-reading' && toDay(a.createdAt) === today)
  if (doneToday) return undefined
  const list = await recallDueList(today)
  return list.find((r) => r.kind === 'chapter-check') ?? list[0]
}

export async function saveAttempt(a: Omit<RecallAttempt, 'id' | 'createdAt' | 'updatedAt'>) {
  const attempt = await save(db.attempts, { ...a, id: uid(), createdAt: Date.now(), updatedAt: 0 })
  if (a.chapterId && a.missed.length) await pullForward(a.bookId, a.chapterId, a.missed)
  if (a.kind === 'chapter-check' && a.chapterId) {
    const p = await getProgress(a.bookId, a.chapterId)
    const next = advanceRecall(p.recallStage, toDay(), weightOf(a.bookId, a.chapterId))
    await save(db.progress, { ...p, recallStage: next.stage, nextRecallDue: next.nextDue })
  }
  return attempt
}

/**
 * Last step of the after-reading flow (spec 5.3): mark the chapter Read (enables its cards and
 * schedules the first recall check), then save the after-reading attempt (pulls missed key ideas forward).
 */
export async function finishChapter(a: { bookId: string; chapterId: string; text: string; hit: string[]; missed: string[] }) {
  await markRead(a.bookId, a.chapterId)
  return saveAttempt({ ...a, kind: 'after-reading' })
}

// ---------- Plans ----------

export async function getPlan(bookId: string): Promise<Plan | undefined> {
  const p = await db.plans.get(bookId)
  return p && !p.deleted ? p : undefined
}

/**
 * Chapters not yet Read, in book order, with their reading load (word counts and sections from
 * book.json when present, otherwise `relativeLength`). Sections checked off in the current plan are
 * left out, so re-planning picks up mid-chapter.
 */
export async function remainingChapters(bookId: string): Promise<PlanChapter[]> {
  const pack = getPack(bookId)
  if (!pack) throw new Error(`unknown book ${bookId}`)
  const progress = await bookProgress(bookId)
  const readIds = new Set(pack.book.chapters.filter((c) => progress[c.id]?.status === 'read').map((c) => c.id))
  const plan = await getPlan(bookId)
  const done = plan ? doneSections(plan.schedule, new Set(plan.checked ?? [])) : new Map()
  return planChapters(pack.book.chapters, readIds, done)
}

/** Check a plan day off as read, or uncheck it. */
export async function setDayDone(bookId: string, day: Pick<PlanDay, 'date' | 'chapterId'>, done: boolean) {
  const plan = await getPlan(bookId)
  if (!plan) return
  const key = dayKey(day)
  const checked = new Set(plan.checked ?? [])
  if (done) checked.add(key)
  else checked.delete(key)
  return save(db.plans, { ...plan, checked: [...checked] })
}

/** The schedule `makePlan` would save, without saving it. Pure, so the plan editor can preview it live. */
export function previewSchedule(remaining: PlanChapter[], targetDate: string, readingDays: number[], from = toDay()): PlanDay[] {
  return buildSchedule(remaining, readingDates(from, targetDate, readingDays))
}

export async function makePlan(bookId: string, targetDate: string, readingDays: number[], from = toDay()) {
  const schedule = previewSchedule(await remainingChapters(bookId), targetDate, readingDays, from)
  await enroll(bookId)
  return save(db.plans, { id: bookId, bookId, targetDate, readingDays, createdAt: Date.now(), schedule, updatedAt: 0 })
}

/** Re-plan: same target and days, from today. */
export async function replan(plan: Plan) {
  return makePlan(plan.bookId, plan.targetDate, plan.readingDays)
}

export async function pushTarget(plan: Plan, days: number) {
  return makePlan(plan.bookId, addDays(plan.targetDate, days), plan.readingDays)
}

export async function deletePlan(bookId: string) {
  const p = await db.plans.get(bookId)
  if (p) await save(db.plans, { ...p, deleted: true })
}

// ---------- Streak ----------

/** Every day (YYYY-MM-DD) with a review, a recall attempt, or a chapter finished. */
export async function activityDays(): Promise<Set<string>> {
  const days = new Set<string>()
  for (const l of await db.reviewLogs.toArray()) days.add(toDay(l.reviewedAt))
  for (const a of alive(await db.attempts.toArray())) days.add(toDay(a.createdAt))
  for (const p of alive(await db.progress.toArray())) if (p.readAt) days.add(toDay(p.readAt))
  return days
}

/** Consecutive days (ending today or yesterday) with a review, a recall, or a chapter finished. */
export async function streak(today = toDay()): Promise<number> {
  const days = await activityDays()
  let d = days.has(today) ? today : addDays(today, -1)
  let n = 0
  while (days.has(d)) {
    n++
    d = addDays(d, -1)
  }
  return n
}

/** What has been done today: cards graded and whether a recall check or synthesis was done (for Today's done rows). */
export async function doneToday(today = toDay()): Promise<{ reviews: number; recall: boolean }> {
  const start = parseDay(today).getTime()
  const end = parseDay(addDays(today, 1)).getTime()
  const reviews = await db.reviewLogs.where('reviewedAt').between(start, end, true, false).count()
  const recall = alive(await db.attempts.toArray()).some((a) => a.kind !== 'after-reading' && toDay(a.createdAt) === today)
  return { reviews, recall }
}

// ---------- Backup ----------

export async function exportAll() {
  const data: Record<string, unknown[]> = {}
  for (const t of SYNCED_TABLES) data[t] = await db[t].toArray()
  // Review settings live in meta (not synced), so the backup carries them separately.
  return { app: 'actually-finish-textbooks', version: 1, exportedAt: new Date().toISOString(), settings: await getSettings(), data }
}

export async function importAll(json: { app?: string; settings?: Partial<Settings>; data?: Record<string, unknown[]> }) {
  if (json.app !== 'actually-finish-textbooks' || !json.data) throw new Error('Not an Actually Finish Textbooks backup')
  if (json.settings) await saveSettings(json.settings)
  await db.transaction('rw', SYNCED_TABLES.map((t) => db[t]), async () => {
    for (const [t, rows] of Object.entries(json.data!)) {
      if (!(SYNCED_TABLES as readonly string[]).includes(t)) continue
      const table = db[t as (typeof SYNCED_TABLES)[number]] as unknown as import('dexie').Table<{ id: string; updatedAt: number; dirty?: number }, string>
      for (const row of rows as { id: string; updatedAt: number }[]) {
        const cur = await table.get(row.id)
        if (!cur || cur.updatedAt < row.updatedAt) await table.put({ ...row, dirty: 1 })
      }
    }
  })
  notifyChange()
}

/** Record a finished export, for the "last exported" line and the weekly reminder. */
export const markExported = (at = Date.now()) => setMeta('backup.lastExportedAt', at)
export const lastExportedAt = () => getMeta<number | undefined>('backup.lastExportedAt', undefined)

export const BACKUP_REMINDER_DAYS = 7

/**
 * Whether to nudge for a backup: there is something worth saving (a book started) and the last
 * export is missing or older than a week.
 */
export async function backupDue(now = Date.now()): Promise<boolean> {
  if ((await enrolledBookIds()).length === 0) return false
  const last = await lastExportedAt()
  return !last || now - last > BACKUP_REMINDER_DAYS * 86_400_000
}
