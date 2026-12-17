import { BookCover } from '../components/BookCover'
import { Empty } from '../components/ui'
import { getPack } from '../content'
import { isSolid } from '../lib/chapter-status'
import { toDay } from '../lib/dates'
import { SHELVES, shelfOf, type Shelf } from '../lib/library'
import { planStatus, todaysAssignment } from '../lib/plan'
import { href } from '../router'
import { bookProgress, enroll, getPlan, libraryEntries, removeWant } from '../store'
import { useLive } from '../useLive'
import './LibraryPage.css'

const EMPTY: Record<Shelf, string> = {
  reading: 'No books in progress.',
  want: 'Nothing saved for later. Save books from Browse to keep a list.',
  finished: 'No finished books yet. A book lands here when every chapter is checked off.',
}

/**
 * `#/library[/want|/finished]`: the user's books on three tabs (docs/DESIGN.md, Library).
 * Reference page: shows the patterns other pages follow (useLive for data, store for writes, ui components).
 */
export function LibraryPage({ shelf }: { shelf: Shelf }) {
  const data = useLive(async () => {
    const entries = await libraryEntries()
    const books = await Promise.all(
      entries.map(async (e) => {
        const { book } = getPack(e.bookId)!
        const progress = await bookProgress(e.bookId)
        const read = book.chapters.filter((c) => progress[c.id]?.status === 'read').length
        return { id: e.bookId, progress, plan: await getPlan(e.bookId), shelf: shelfOf(e, read, book.chapters.length) }
      }),
    )
    return { books }
  }, [])
  if (!data) return null
  const today = toDay()
  const count = (s: Shelf) => data.books.filter((b) => b.shelf === s).length
  const shown = data.books.filter((b) => b.shelf === shelf)

  return (
    <div className="page">
      <header className="library-head">
        <h1>Library</h1>
        <a className="btn primary" href={href('library', 'browse')}>
          Browse books
        </a>
      </header>
      {data.books.length === 0 ? (
        <div className="card">
          <Empty>No books yet. Browse the books on the site, then start one or save it for later.</Empty>
        </div>
      ) : (
        <>
          <nav className="seg library-tabs" aria-label="Library shelves">
            {SHELVES.map((s) => (
              <a key={s.id} href={s.id === 'reading' ? href('library') : href('library', s.id)} aria-current={s.id === shelf ? 'page' : undefined}>
                {s.label}
                {count(s.id) > 0 && <span className="num seg-count"> {count(s.id)}</span>}
              </a>
            ))}
          </nav>
          {shown.length === 0 && (
            <div className="card">
              <Empty>{EMPTY[shelf]}</Empty>
              {shelf !== 'finished' && (
                <a className="btn" href={href('library', 'browse')}>
                  Browse books
                </a>
              )}
            </div>
          )}
        </>
      )}
      <div className="book-grid">
        {shown.map(({ id, progress, plan, shelf: bookShelf }) => {
          const { book, chapters } = getPack(id)!
          const total = book.chapters.length
          const readIds = new Set(book.chapters.filter((c) => progress[c.id]?.status === 'read').map((c) => c.id))
          const solid = book.chapters.filter((c) => isSolid(progress[c.id], chapters[c.id]?.weight)).length
          const withContent = Object.keys(chapters).length
          const started = bookShelf !== 'want'
          const checked = new Set(plan?.checked ?? [])
          const status = plan && planStatus(plan.schedule, readIds, today, checked)
          const nextId = (plan && todaysAssignment(plan.schedule, readIds, today, checked)?.chapterId) ?? book.chapters.find((c) => !readIds.has(c.id))?.id
          const next = book.chapters.find((c) => c.id === nextId)
          const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`
          return (
            <section key={id} className="card book-card" aria-label={book.title}>
              <div className="book-card-top">
                <BookCover title={book.title} isbn={book.isbn} />
                <div className="book-card-title">
                  <h2>
                    <a href={href('book', id)}>{book.title}</a>
                  </h2>
                  <p className="muted small">
                    {book.authors.join(', ')}
                    {book.edition ? ` · ${book.edition}` : ''}
                  </p>
                  <p className="muted small">
                    {total} chapters · study material for {withContent}
                  </p>
                </div>
              </div>
              {started ? (
                <>
                  <div className="bar" role="img" aria-label={`${solid} solid, ${readIds.size} read, of ${total} chapters`}>
                    <div className="bar-fill solid" style={{ width: pct(solid) }} />
                    <div className="bar-fill read" style={{ width: pct(readIds.size - solid) }} />
                  </div>
                  <p className="small book-card-status">
                    <span className="num">
                      {readIds.size} of {total} read
                    </span>
                    {status ? <span className={status.daysBehind > 0 ? 'status-due' : 'muted'}>{status.label}</span> : <a href={href('book', id, 'plan')}>Make a plan</a>}
                  </p>
                  {next && (
                    <a className="list-row book-card-next" href={href('book', id, 'ch', next.id)}>
                      <span className="label">Next</span>
                      <span className="list-row-main">
                        <span className="list-row-title small">
                          Ch {next.number}: {next.title}
                        </span>
                      </span>
                    </a>
                  )}
                </>
              ) : (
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
        })}
      </div>
    </div>
  )
}
