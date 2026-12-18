import type { ReactNode } from 'react'
import { DoneForToday } from '../components/LogTime'
import { getPack } from '../content'
import type { BookPack as Pack } from '../content/schema'
import type { ChapterProgress, Plan, PlanDay } from '../db'
import { formatDay, toDay } from '../lib/dates'
import { formatMinutes, minutesFor } from '../lib/pace'
import { dayDone, dayRange, planStatus, todaysAssignment, type PlanStatus } from '../lib/plan'
import { longDate, reviewMinutes, weekStrip } from '../lib/today'
import { href } from '../router'
import { activityDays, afterReadingDue, bookProgress, doneToday, enrolledBookIds, getPlan, hasWordCounts, nextReviewDue, readingSpeedFor, reviewQueue, streak, todaysRecall } from '../store'
import { useLive } from '../useLive'
import './TodayPage.css'

interface BookToday {
  pack: Pack
  progress: Record<string, ChapterProgress>
  plan?: Plan
  readIds: Set<string>
  status?: PlanStatus
  assignment?: PlanDay
  /** About how long the assignment takes, in minutes, when the book has word counts. */
  minutes?: number
  /** A chapter marked Reading or, for a book with no plan, the next unread one. Used when there's no plan assignment today. */
  reading?: string
}

async function load(today: string) {
  const books: BookToday[] = []
  for (const id of await enrolledBookIds()) {
    const pack = getPack(id)
    if (!pack) continue
    const progress = await bookProgress(id)
    const plan = await getPlan(id)
    const readIds = new Set(pack.book.chapters.filter((c) => progress[c.id]?.status === 'read').map((c) => c.id))
    const reading = (pack.book.chapters.find((c) => progress[c.id]?.status === 'reading') ?? (plan ? undefined : pack.book.chapters.find((c) => !readIds.has(c.id))))?.id
    const assignment = plan && todaysAssignment(plan.schedule, readIds, today, new Set(plan.checked ?? []))
    const wpm = assignment?.load && hasWordCounts(id) ? (await readingSpeedFor(id)).wpm : undefined
    books.push({
      pack,
      progress,
      plan,
      readIds,
      reading,
      status: plan && planStatus(plan.schedule, readIds, today, new Set(plan.checked ?? [])),
      assignment,
      minutes: wpm && assignment?.load ? minutesFor(assignment.load, wpm) : undefined,
    })
  }
  const [queue, recall, done, days, streakDays, nextDue, afterReading] = await Promise.all([
    reviewQueue(),
    todaysRecall(today),
    doneToday(today),
    activityDays(),
    streak(today),
    nextReviewDue(),
    afterReadingDue(),
  ])
  return { books, queue, recall, done, days, streak: streakDays, nextDue, afterReading }
}

function chapterOf(pack: Pack, chapterId: string) {
  return pack.book.chapters.find((c) => c.id === chapterId)
}

const ICON = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

function CheckMark() {
  return (
    <svg {...ICON} strokeWidth={3}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

function StreakChip({ days }: { days: number }) {
  if (days < 1) return null
  return (
    <span className="pill dim streak-chip" title="Days in a row with a review, a recall or a chapter finished">
      <svg {...ICON} className="streak-flame">
        <path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.7 2.2-4.8.3 1.6 1 2.6 2 3.1C11 9 11.2 5.8 12 3z" />
      </svg>
      <span className="num">
        {days} {days === 1 ? 'day' : 'days'}
      </span>
    </span>
  )
}

function TaskRow({ to, done, title, meta, end }: { to?: string; done?: boolean; title: ReactNode; meta?: ReactNode; end?: ReactNode }) {
  const inner = (
    <>
      <span className={`check ${done ? 'good' : ''}`}>{done && <CheckMark />}</span>
      <span className="list-row-main">
        <span className={`list-row-title ${done ? 'struck' : ''}`}>{title}</span>
        {meta && <span className="list-row-meta">{meta}</span>}
      </span>
      {end && <span className="list-row-end num">{end}</span>}
    </>
  )
  return <li>{to && !done ? <a className="list-row" href={to}>{inner}</a> : <div className="list-row">{inner}</div>}</li>
}

function dayLine(d: PlanDay, today: string) {
  const when = d.date < today ? 'Catch up' : d.date === today ? 'Today' : formatDay(d.date)
  return d.parts > 1 ? `${when} · day ${d.part} of ${d.parts}` : when
}

/** The sections a plan day covers, when the book has section data. */
const rangeOf = (pack: Pack, d: PlanDay) => dayRange(d, chapterOf(pack, d.chapterId)?.sections)

/** The reading session card: the one chapter to read now. */
function SessionCard({ book, today }: { book: BookToday; today: string }) {
  const chapterId = book.assignment?.chapterId ?? book.reading!
  const ch = chapterOf(book.pack, chapterId)
  if (!ch) return null
  const started = book.progress[chapterId]?.status === 'reading'
  const day = book.assignment
  const range = day && rangeOf(book.pack, day)
  return (
    <section className="card session-card" aria-label="Reading">
      <span className="label">{book.assignment ? "Today's reading" : started ? 'Keep reading' : 'Next chapter'}</span>
      <div className="session-main">
        <h2>
          Ch {ch.number}: {ch.title}
        </h2>
        {range && <p className="session-range">{range}</p>}
        <p className="muted small">
          {book.pack.book.title}
          {book.assignment ? ` · ${dayLine(book.assignment, today)}` : ''}
          {book.minutes ? ` · about ${formatMinutes(book.minutes)}` : ''}
        </p>
      </div>
      <div className="row">
        <a className="btn primary" href={href('book', book.pack.book.id, 'ch', chapterId)}>
          {started ? 'Resume' : 'Start reading'}
        </a>
        {day && day.part < day.parts && <DoneForToday bookId={book.pack.book.id} day={day} estimate={book.minutes} />}
        {day && day.part === day.parts && (
          <a className="btn" href={href('finish', book.pack.book.id, chapterId)}>
            Finished the chapter
          </a>
        )}
      </div>
    </section>
  )
}

function BookRow({ book }: { book: BookToday }) {
  const { pack, progress, plan, status } = book
  const total = pack.book.chapters.length
  const solid = pack.book.chapters.filter((c) => (progress[c.id]?.recallStage ?? 0) >= 3).length
  const read = book.readIds.size
  const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`
  return (
    <li className="today-book">
      <div className="today-book-head">
        <a href={href('book', pack.book.id)} className="today-book-title">
          {pack.book.title}
        </a>
        <span className="list-row-end num">
          {read} of {total} read
        </span>
      </div>
      <div className="bar" role="img" aria-label={`${solid} solid, ${read} read, of ${total} chapters`}>
        <div className="bar-fill solid" style={{ width: pct(solid) }} />
        <div className="bar-fill read" style={{ width: pct(read - solid) }} />
      </div>
      {plan && status ? (
        <span className={`small ${status.daysBehind > 0 ? 'status-due' : 'muted'}`}>
          {status.label}
          {!status.finished && ` · finish by ${formatDay(plan.targetDate)}`}
        </span>
      ) : (
        <span className="small muted">
          No reading plan yet. <a href={href('book', pack.book.id, 'plan')}>Make a plan</a>
        </span>
      )}
    </li>
  )
}

export function TodayPage() {
  const today = toDay()
  const data = useLive(() => load(today), [today])
  if (!data) return null
  const { books, queue, recall, done, afterReading } = data

  const header = (
    <header className="today-head">
      <div>
        <h1>Today</h1>
        <p className="muted">{longDate(today)}</p>
      </div>
      <StreakChip days={data.streak} />
    </header>
  )

  if (!books.length) {
    return (
      <div className="page">
        {header}
        <div className="card today-empty">
          <p className="muted">No books yet. Pick a textbook to start, and Today will show what to read and review each day.</p>
          <a className="btn primary" href={href('library', 'browse')}>
            Browse books
          </a>
        </div>
      </div>
    )
  }

  const session = books.find((b) => b.assignment) ?? books.find((b) => b.reading)
  // Other books with reading due today show as task rows.
  const otherReading = books.filter((b) => b !== session && b.assignment)
  const cards = queue.due.length + queue.fresh.length
  const reviewMeta = [queue.due.length && `${queue.due.length} due`, queue.fresh.length && `${queue.fresh.length} new`].filter(Boolean).join(' · ')
  const recallTo = recall && (recall.kind === 'synthesis' ? href('recall', recall.bookId, 's', recall.synthesisId!) : href('recall', recall.bookId, recall.chapterId!))

  const rows: ReactNode[] = []
  if (cards) rows.push(<TaskRow key="review" to={href('review')} title={`Review ${cards} ${cards === 1 ? 'card' : 'cards'}`} meta={reviewMeta} end={`${reviewMinutes(cards)} min`} />)
  else if (done.reviews) rows.push(<TaskRow key="review" done title="Reviews" meta={`${done.reviews} ${done.reviews === 1 ? 'card' : 'cards'} today`} />)
  // One row for chapters checked off without the finish flow: the oldest first, then the next ones.
  const after = afterReading[0]
  if (after) {
    const more = afterReading.length - 1
    rows.push(<TaskRow key="after-reading" to={href('finish', after.bookId, after.chapterId)} title="Recall what you read" meta={more ? `${after.title} · ${more} more` : after.title} end="10 min" />)
  }
  if (recall)
    rows.push(<TaskRow key="recall" to={recallTo} title={recall.kind === 'synthesis' ? 'Synthesis review' : 'Recall check'} meta={recall.kind === 'synthesis' ? getPack(recall.bookId)?.book.title : recall.title} end={recall.kind === 'synthesis' ? '15 min' : '10 min'} />)
  else if (done.recall) rows.push(<TaskRow key="recall" done title="Recall check" meta="Done today" />)
  for (const b of otherReading) {
    const ch = chapterOf(b.pack, b.assignment!.chapterId)
    if (ch) rows.push(<TaskRow key={`read-${b.pack.book.id}`} to={href('book', b.pack.book.id, 'ch', ch.id)} title={`Read Ch ${ch.number}: ${ch.title}`} meta={`${b.pack.book.title} · ${dayLine(b.assignment!, today)}`} />)
  }
  const pending = Boolean(session || cards || recall || otherReading.length || afterReading.length)

  // Side column: the session's book (or the first with a plan) drives the week strip and the next chapters.
  const focus = (session?.plan ? session : undefined) ?? books.find((b) => b.plan)
  const planned = new Map<string, string>()
  const focusChecked = new Set(focus?.plan?.checked ?? [])
  for (const d of focus?.plan?.schedule ?? []) if (!dayDone(d, focus!.readIds, focusChecked) && !planned.has(d.date)) planned.set(d.date, String(chapterOf(focus!.pack, d.chapterId)?.number ?? ''))
  const week = weekStrip(today, data.days, planned)
  // The next few chapters after the one being read now, each with the day it starts.
  const nextDays: PlanDay[] = []
  for (const d of focus?.plan?.schedule ?? []) {
    if (nextDays.length === 3) break
    if (focus!.readIds.has(d.chapterId) || d.date < today || d.chapterId === focus!.assignment?.chapterId || nextDays.some((x) => x.chapterId === d.chapterId)) continue
    nextDays.push(d)
  }

  return (
    <div className="page">
      {header}
      <div className="cols">
        <div className="col-main">
          {session && <SessionCard book={session} today={today} />}
          {pending ? (
            rows.length > 0 && (
              <section aria-labelledby="up-next">
                <h2 className="label" id="up-next">
                  Up next
                </h2>
                <ul className="list">{rows}</ul>
              </section>
            )
          ) : (
            <div className="card today-done">
              <span className="check good" aria-hidden="true">
                <CheckMark />
              </span>
              <div>
                <h2>All done for today</h2>
                <p className="muted small">
                  {data.nextDue ? `Next cards come due ${formatDay(toDay(new Date(data.nextDue)))}.` : 'Nothing is scheduled yet.'}
                  {rows.length ? '' : ' Read ahead or add notes if you like.'}
                </p>
              </div>
            </div>
          )}
          {!pending && rows.length > 0 && <ul className="list">{rows}</ul>}
          <section aria-labelledby="books">
            <h2 className="label" id="books">
              Books
            </h2>
            <ul className="list today-books">
              {books.map((b) => (
                <BookRow key={b.pack.book.id} book={b} />
              ))}
            </ul>
          </section>
        </div>
        <div className="col-side">
          <section aria-labelledby="this-week">
            <h2 className="label" id="this-week">
              This week
            </h2>
            <div className="week">
              {week.map((c) => (
                <div key={c.date} className="week-day">
                  <span aria-hidden="true">{c.initial}</span>
                  <span className={`week-cell ${c.state}`} title={formatDay(c.date)}>
                    {c.state === 'planned' || c.state === 'today' ? c.chapter : ''}
                    <span className="visually-hidden">
                      {formatDay(c.date)}: {c.state === 'done' ? 'studied' : c.state === 'planned' ? `planned, chapter ${c.chapter}` : c.state === 'today' ? 'today' : 'no study'}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </section>
          {focus && nextDays.length > 0 && (
            <section aria-labelledby="next-chapters">
              <h2 className="label" id="next-chapters">
                Next in {focus.pack.book.title}
              </h2>
              <ul className="list">
                {nextDays.map((d) => {
                  const ch = chapterOf(focus.pack, d.chapterId)
                  return (
                    <li key={`${d.date}-${d.chapterId}`}>
                      <a className="list-row" href={href('book', focus.pack.book.id, 'ch', d.chapterId)}>
                        <span className="ch-num num">{ch?.number}</span>
                        <span className="list-row-main">
                          <span className="list-row-title">{ch?.title}</span>
                        </span>
                        <span className="list-row-end">{d.date === today ? 'Today' : formatDay(d.date)}</span>
                      </a>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
