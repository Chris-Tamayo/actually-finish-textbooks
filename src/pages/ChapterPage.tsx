import { useState } from 'react'
import { Timer } from '../components/ui'
import { chapterContent, getPack } from '../content'
import { formatDay } from '../lib/dates'
import { stageLabel } from '../lib/recall'
import { href } from '../router'
import { chapterCards, getNotes, getProgress, setReviewEnabled, startReading } from '../store'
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

/** Chris's default reading session length. */
const SESSION_MINUTES = 30

/** `#/book/:bookId/ch/:chapterId[/notes|study|cards]` */
export function ChapterPage({ bookId, chapterId, tab }: { bookId: string; chapterId: string; tab?: string }) {
  const [session, setSession] = useState<'off' | 'on' | 'done'>('off')
  const pack = getPack(bookId)
  const idx = pack?.book.chapters.findIndex((c) => c.id === chapterId) ?? -1
  const data = useLive(
    async () => ({
      progress: await getProgress(bookId, chapterId),
      notes: await getNotes(bookId, chapterId),
      cards: await chapterCards(bookId, chapterId),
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
  const { progress: p, notes, cards } = data
  const isRead = p.status === 'read'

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
            <button
              className="btn primary"
              onClick={async () => {
                await startReading(bookId, chapterId)
                setSession('on')
              }}
            >
              Start reading
            </button>
          )}
          {p.status === 'reading' && session === 'off' && (
            <button className="btn" onClick={() => setSession('on')}>
              Start a {SESSION_MINUTES}-min session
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
        {session !== 'off' && !isRead && (
          <div className="reading-session">
            <p className="small muted">
              {session === 'done'
                ? 'Session done. If you reached the end of the chapter, finish it now while it is fresh.'
                : `Reading session: ${SESSION_MINUTES} minutes. Write Q&A notes as you go.`}
            </p>
            <Timer minutes={SESSION_MINUTES} autoStart onDone={() => setSession('done')} />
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
      {active === 'study' && <StudyTab bookId={bookId} chapterId={chapterId} content={content} isRead={isRead} />}
      {active === 'cards' && <CardsTab bookId={bookId} chapterId={chapterId} cards={cards} content={content} reviewEnabled={p.reviewEnabled} />}

      <nav className="chapter-nav row small">
        {prev ? <a href={href('book', bookId, 'ch', prev.id)}>← Ch {prev.number}</a> : <span />}
        <span className="spacer" />
        {next && <a href={href('book', bookId, 'ch', next.id)}>Ch {next.number} →</a>}
      </nav>
    </div>
  )
}
