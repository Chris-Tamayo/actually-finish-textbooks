import { BookCover } from '../components/BookCover'
import { Empty } from '../components/ui'
import { getPack } from '../content'
import { isSolid } from '../lib/chapter-status'
import { formatDay, toDay } from '../lib/dates'
import { SHELVES, shelfOf, type Shelf } from '../lib/library'
import { planStatus, todaysAssignment } from '../lib/plan'
import { href } from '../router'
import { bookProgress, enroll, getPlan, libraryEntries, removeWant, resumeBook } from '../store'
import { useLive } from '../useLive'
import './LibraryPage.css'

/**
 * `#/books`: the user's books, in sections: Reading, On hold, Want to read, Finished (docs/DESIGN.md, My books).
 * Reference page: shows the patterns other pages follow (useLive for data, store for writes, ui components).
 */
export function LibraryPage() {
  const data = useLive(async () => {
    const entries = await libraryEntries()
    const books = await Promise.all(
      entries.map(async (e) => {
        const { book } = getPack(e.bookId)!
        const progress = await bookProgress(e.bookId)
        const read = book.chapters.filter((c) => progress[c.id]?.status === 'read').length
        return { id: e.bookId, progress, pausedAt: e.pausedAt, plan: await getPlan(e.bookId), shelf: shelfOf(e, read, book.chapters.length) }
      }),
    )
    return { books }
  }, [])
  if (!data) return null
  const today = toDay()
  const on = (s: Shelf) => data.books.filter((b) => b.shelf === s)

  return (
    <div className="page">
      <header className="library-head">
        <h1>My books</h1>
        <a className="btn" href={href('browse')}>
          Browse books
        </a>
      </header>
      {data.books.length === 0 ? (
        <div className="card">
          <Empty>No books yet. Browse the books on the site, then start one or save it for later.</Empty>
          <a className="btn primary" href={href('browse')}>
            Browse books
          </a>
        </div>
      ) : (
        SHELVES.map((s) => {
          const shown = on(s.id)
          // Reading always shows, so an empty one can point to Browse; the other sections only when they have books.
          if (!shown.length && s.id !== 'reading') return null
          return (
            <section key={s.id} className="shelf" aria-labelledby={`shelf-${s.id}`}>
              <h2 id={`shelf-${s.id}`} className="shelf-title">
                {s.label}
              </h2>
              {shown.length === 0 ? (
                <p className="muted small">
                  Nothing in progress right now. <a href={href('browse')}>Browse books</a>
                </p>
              ) : (
                <div className="book-grid">
                  {shown.map((b) => (
                    <BookCard key={b.id} {...b} today={today} />
                  ))}
                </div>
              )}
            </section>
          )
        })
      )}
    </div>
  )
}

type CardProps = {
  id: string
  progress: Awaited<ReturnType<typeof bookProgress>>
  plan: Awaited<ReturnType<typeof getPlan>>
  shelf: Shelf
  pausedAt?: number
  today: string
}

function BookCard({ id, progress, plan, shelf, pausedAt, today }: CardProps) {
  const { book, chapters } = getPack(id)!
  const total = book.chapters.length
  const readIds = new Set(book.chapters.filter((c) => progress[c.id]?.status === 'read').map((c) => c.id))
  const solid = book.chapters.filter((c) => isSolid(progress[c.id], chapters[c.id]?.weight)).length
  const started = shelf !== 'want'
  const checked = new Set(plan?.checked ?? [])
  const status = shelf === 'reading' && plan ? planStatus(plan.schedule, readIds, today, checked) : undefined
  const nextId = (plan && todaysAssignment(plan.schedule, readIds, today, checked)?.chapterId) ?? book.chapters.find((c) => !readIds.has(c.id))?.id
  const next = book.chapters.find((c) => c.id === nextId)
  const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`
  return (
    <section className="card book-card" aria-label={book.title}>
      <div className="book-card-top">
        <BookCover title={book.title} isbn={book.isbn} coverId={book.coverId} />
        <div className="book-card-title">
          <h3>
            <a href={href('book', id)}>{book.title}</a>
          </h3>
          <p className="muted small">
            {book.authors.join(', ')}
            {book.edition ? ` · ${book.edition}` : ''}
          </p>
          {!started && <p className="muted small">{total} chapters</p>}
        </div>
      </div>
      {started && (
        <>
          <div className="bar" role="img" aria-label={`${solid} solid, ${readIds.size} read, of ${total} chapters`}>
            <div className="bar-fill solid" style={{ width: pct(solid) }} />
            <div className="bar-fill read" style={{ width: pct(readIds.size - solid) }} />
          </div>
          <p className="small book-card-status">
            <span className="num">
              {readIds.size} of {total} chapters
            </span>
            {shelf === 'reading' &&
              (status ? <span className={status.daysBehind > 0 ? 'status-due' : 'muted'}>{status.label}</span> : <a href={href('book', id, 'plan')}>Make a plan</a>)}
            {shelf === 'paused' && pausedAt && <span className="muted">On hold since {formatDay(toDay(pausedAt))}</span>}
          </p>
        </>
      )}
      {shelf === 'reading' && next && (
        <a className="list-row book-card-next" href={href('book', id, 'ch', next.id)}>
          <span className="label">Next</span>
          <span className="list-row-main">
            <span className="list-row-title small">
              Ch {next.number}: {next.title}
            </span>
          </span>
        </a>
      )}
      {shelf === 'paused' && (
        <div className="row">
          <button type="button" className="btn" onClick={() => resumeBook(id)}>
            Resume
          </button>
        </div>
      )}
      {shelf === 'want' && (
        <div className="row">
          <button type="button" className="btn primary" onClick={() => enroll(id)}>
            Start this book
          </button>
          <button type="button" className="btn ghost" onClick={() => removeWant(id)}>
            Remove
          </button>
        </div>
      )}
    </section>
  )
}
