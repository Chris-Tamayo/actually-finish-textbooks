import { Bar, Card } from '../components/ui'
import { packs } from '../content'
import { href } from '../router'
import { bookProgress, enroll, enrolledBookIds } from '../store'
import { useLive } from '../useLive'

/** Reference page: shows the patterns other pages follow (useLive for data, store for writes, ui components). */
export function LibraryPage() {
  const data = useLive(async () => {
    const enrolled = new Set(await enrolledBookIds())
    const progress = Object.fromEntries(await Promise.all(packs.map(async (p) => [p.book.id, await bookProgress(p.book.id)] as const)))
    return { enrolled, progress }
  }, [])
  if (!data) return null

  return (
    <div className="page">
      <h1>Library</h1>
      <div className="grid">
        {packs.map(({ book, chapters }) => {
          const prog = data.progress[book.id]
          const read = book.chapters.filter((c) => prog[c.id]?.status === 'read').length
          const solid = book.chapters.filter((c) => (prog[c.id]?.recallStage ?? 0) >= 3).length
          const withContent = Object.keys(chapters).length
          const started = data.enrolled.has(book.id)
          return (
            <Card key={book.id} className="book-card">
              <h2>
                <a href={href('book', book.id)}>{book.title}</a>
              </h2>
              <p className="muted">
                {book.authors.join(', ')}
                {book.edition ? ` · ${book.edition}` : ''}
              </p>
              <p className="muted small">
                {book.chapters.length} chapters · study material for {withContent}
              </p>
              {started ? (
                <>
                  <Bar label="Read" value={read} max={book.chapters.length} />
                  <Bar label="Solid" value={solid} max={book.chapters.length} tone="good" />
                  <a className="btn" href={href('book', book.id)}>
                    Open
                  </a>
                </>
              ) : (
                <button className="btn primary" onClick={() => enroll(book.id)}>
                  Start this book
                </button>
              )}
            </Card>
          )
        })}
      </div>
    </div>
  )
}
