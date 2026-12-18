import { DoneForToday } from '../components/LogTime'
import { chapterContent, getPack } from '../content'
import { formatDay, toDay } from '../lib/dates'
import { formatMinutes, minutesFor } from '../lib/pace'
import { dayRange, todaysAssignment } from '../lib/plan'
import { stageLabel } from '../lib/recall'
import { href } from '../router'
import { bookProgress, chapterCards, getNotes, getPlan, getProgress, hasRecalled, hasWordCounts, readingSpeedFor, setReviewEnabled, startReading } from '../store'
import { useLive } from '../useLive'
import { CardsTab } from './chapter/CardsTab'
import { NotesTab } from './chapter/NotesTab'
import { StudyTab } from './chapter/StudyTab'
import { NotFound } from './Placeholder'
import './ChapterPage.css'

const STATUS = { 'not-started': 'Not started', reading: 'Reading', read: 'Read' } as const
const TABS = [
  ['notes', 'Notes'],
  ['study', 'Study'],
  ['cards', 'Cards'],
] as const
type Tab = (typeof TABS)[number][0]

/** `#/book/:bookId/ch/:chapterId[/notes|study|cards]` */
export function ChapterPage({ bookId, chapterId, tab }: { bookId: string; chapterId: string; tab?: string }) {
  const pack = getPack(bookId)
  const idx = pack?.book.chapters.findIndex((c) => c.id === chapterId) ?? -1
  const data = useLive(
    async () => ({
      progress: await getProgress(bookId, chapterId),
      notes: await getNotes(bookId, chapterId),
      cards: await chapterCards(bookId, chapterId),
      plan: await getPlan(bookId),
      progressAll: await bookProgress(bookId),
      recalled: await hasRecalled(bookId, chapterId),
      wpm: hasWordCounts(bookId) ? (await readingSpeedFor(bookId)).wpm : undefined,
    }),
    [bookId, chapterId],
  )
  if (!pack || idx < 0) return <NotFound />
  if (!data) return null

  const ch = pack.book.chapters[idx]
  const prev = pack.book.chapters[idx - 1]
  const next = pack.book.chapters[idx + 1]
  const content = chapterContent(bookId, chapterId)
  const active: Tab = TABS.some(([t]) => t === tab) ? (tab as Tab) : 'notes'
  const { progress: p, notes, cards, plan } = data
  const today = toDay()
  const readIds = new Set(Object.values(data.progressAll).filter((x) => x.status === 'read').map((x) => x.chapterId))
  const todayDay = plan && todaysAssignment(plan.schedule.filter((d) => d.chapterId === chapterId), readIds, today, new Set(plan.checked ?? []))
  const isRead = p.status === 'read'
  const todayMinutes = data.wpm && todayDay?.load ? minutesFor(todayDay.load, data.wpm) : undefined

  return (
    <div className="page chapter-page">
      <nav className="crumbs small">
        <a href={href('book', bookId)}>{pack.book.title}</a>
      </nav>
      <header className="chapter-head">
        <h1>
          <span className="chapter-num">Ch {ch.number}</span> {ch.title}
        </h1>
        <div className="row">
          <span className={`pill ${isRead ? 'good' : p.status === 'reading' ? '' : 'dim'}`}>{STATUS[p.status]}</span>
          {isRead && <span className="pill good">{stageLabel(p.recallStage, content?.weight)}</span>}
          {isRead && p.nextRecallDue && <span className="small muted">Next recall check {formatDay(p.nextRecallDue)}</span>}
          {!isRead && p.reviewEnabled && <span className="pill">Cards in reviews</span>}
          {!content && <span className="pill dim">Study material coming soon</span>}
        </div>
      </header>
      <section className="chapter-actions" aria-label="Reading">
        <div className="row">
          {p.status === 'not-started' && (
            <button className="btn primary" onClick={() => startReading(bookId, chapterId)}>
              Start reading
            </button>
          )}
          {!isRead && (
            <a className={`btn ${p.status === 'reading' ? 'primary' : ''}`} href={href('finish', bookId, chapterId)}>
              Finish reading
            </a>
          )}
          {!isRead && (
            <button
              className="btn ghost"
              onClick={() => setReviewEnabled(bookId, chapterId, !p.reviewEnabled)}
              title="For a chapter you read before using the app: review its cards without marking it Read."
            >
              {p.reviewEnabled ? 'Remove cards from reviews' : 'Add cards to reviews'}
            </button>
          )}
          {isRead && <span className="muted small">Read. Its cards are in your reviews.</span>}
        </div>
        {todayDay && !isRead && (
          <div className="reading-session">
            <p className="small">
              <span className="label">{todayDay.date < today ? 'Catch up' : "Today's reading"}</span>
              <br />
              {dayRange(todayDay, ch.sections) ?? (todayDay.parts > 1 ? `Day ${todayDay.part} of ${todayDay.parts} of this chapter` : 'The whole chapter')}
              {todayMinutes ? <span className="muted"> · about {formatMinutes(todayMinutes)}</span> : null}
            </p>
            {todayDay.part < todayDay.parts && <DoneForToday bookId={bookId} day={todayDay} estimate={todayMinutes} className="btn small" />}
            {todayDay.part === todayDay.parts && <p className="small muted">That's the end of the chapter. Finish reading when you're done, to recall it while it's fresh.</p>}
          </div>
        )}
      </section>

      <nav className="seg chapter-tabs" aria-label="Chapter sections">
        {TABS.map(([t, label]) => (
          <a key={t} aria-current={active === t ? 'page' : undefined} href={href('book', bookId, 'ch', chapterId, t)}>
            {label}
            {t === 'notes' && notes.qa.length > 0 ? ` (${notes.qa.length})` : ''}
            {t === 'cards' ? ` (${cards.length})` : ''}
          </a>
        ))}
      </nav>

      {active === 'notes' && <NotesTab bookId={bookId} chapterId={chapterId} notes={notes} content={content} cards={cards} />}
      {active === 'study' && <StudyTab bookId={bookId} chapterId={chapterId} content={content} recalled={data.recalled} />}
      {active === 'cards' && <CardsTab bookId={bookId} chapterId={chapterId} cards={cards} content={content} reviewEnabled={p.reviewEnabled} />}

      <nav className="chapter-nav row small">
        {prev ? <a href={href('book', bookId, 'ch', prev.id)}>← Ch {prev.number}</a> : <span />}
        <span className="spacer" />
        {next && <a href={href('book', bookId, 'ch', next.id)}>Ch {next.number} →</a>}
      </nav>
    </div>
  )
}
