import { useState } from 'react'
import { BookCover } from '../components/BookCover'
import { Empty } from '../components/ui'
import { packs } from '../content'
import { matchesQuery, SHELF_LABEL, shelfOf, type Shelf } from '../lib/library'
import { href } from '../router'
import { bookProgress, enroll, libraryEntries, wantToRead } from '../store'
import { useLive } from '../useLive'
import './LibraryPage.css'


/** `#/browse`: every book on the site, to start now or save for later. */
export function BrowsePage() {
  const [query, setQuery] = useState('')
  const shelves = useLive(async () => {
    const out = new Map<string, Shelf>()
    for (const e of await libraryEntries()) {
      const book = packs.find((p) => p.book.id === e.bookId)!.book
      const progress = await bookProgress(e.bookId)
      out.set(e.bookId, shelfOf(e, book.chapters.filter((c) => progress[c.id]?.status === 'read').length, book.chapters.length))
    }
    return out
  }, [])
  if (!shelves) return null
  const books = packs.filter((p) => matchesQuery(p.book, query))

  return (
    <div className="page">
      <header className="library-head">
        <h1>Browse books</h1>
        {shelves.size > 0 && (
          <a className="btn" href={href('books')}>
            My books
          </a>
        )}
      </header>
      <p className="muted">Study companions for software engineering textbooks. Bring your own copy of the book; we provide the plan, notes prompts, cards and recall checks.</p>
      {packs.length > 3 && (
        <label className="browse-search">
          <span className="visually-hidden">Search books</span>
          <input type="search" placeholder="Search by title, author or topic" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      )}
      {books.length === 0 && (
        <div className="card">
          <Empty>No books match “{query}”.</Empty>
        </div>
      )}
      <div className="book-grid">
        {books.map(({ book }) => {
          const shelf = shelves.get(book.id)
          return (
            <section key={book.id} className="card book-card" aria-label={book.title}>
              <div className="book-card-top">
                <BookCover title={book.title} isbn={book.isbn} coverId={book.coverId} />
                <div className="book-card-title">
                  <h2>
                    <a href={href('book', book.id)}>{book.title}</a>
                  </h2>
                  {book.subtitle && <p className="small">{book.subtitle}</p>}
                  <p className="muted small">
                    {book.authors.join(', ')}
                    {book.edition ? ` · ${book.edition}` : ''}
                    {book.year ? ` · ${book.year}` : ''}
                  </p>
                  <p className="muted small">
                    {book.chapters.length} chapters
                  </p>
                </div>
              </div>
              {shelf && shelf !== 'want' ? (
                <div className="row browse-owned">
                  <span className={`pill ${shelf === 'finished' ? 'good' : shelf === 'paused' ? 'dim' : ''}`}>{SHELF_LABEL[shelf]}</span>
                  <a href={href('book', book.id)}>Open</a>
                </div>
              ) : (
                <div className="row">
                  <button type="button" className="btn primary" onClick={() => enroll(book.id)}>
                    Start this book
                  </button>
                  {shelf === 'want' ? (
                    <span className="pill">On your Want to read list</span>
                  ) : (
                    <button type="button" className="btn" onClick={() => wantToRead(book.id)}>
                      Want to read
                    </button>
                  )}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
