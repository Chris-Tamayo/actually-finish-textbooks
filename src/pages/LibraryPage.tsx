import { getPack, packs } from '../content'
import { isSolid } from '../lib/chapter-status'
import { toDay } from '../lib/dates'
import { planStatus, todaysAssignment } from '../lib/plan'
import { shortName } from '../lib/today'
import { href } from '../router'
import { bookProgress, enroll, enrolledBookIds, getPlan } from '../store'
import { useLive } from '../useLive'
import './LibraryPage.css'

/** Reference page: shows the patterns other pages follow (useLive for data, store for writes, ui components). */
export function LibraryPage() {
  const data = useLive(async () => {
    const enrolled = new Set(await enrolledBookIds())
    const books = await Promise.all(packs.map(async (p) => ({ id: p.book.id, progress: await bookProgress(p.book.id), plan: await getPlan(p.book.id) })))
    return { enrolled, books }
  }, [])
  if (!data) return null
  const today = toDay()

  return (
    <div className="page">
      <h1>Library</h1>
      <div className="book-grid">
        {data.books.map(({ id, progress, plan }) => {
          const { book, chapters } = getPack(id)!
          const total = book.chapters.length
          const readIds = new Set(book.chapters.filter((c) => progress[c.id]?.status === 'read').map((c) => c.id))
          const solid = book.chapters.filter((c) => isSolid(progress[c.id], chapters[c.id]?.weight)).length
          const withContent = Object.keys(chapters).length
          const started = data.enrolled.has(id)
          const checked = new Set(plan?.checked ?? [])
          const status = plan && planStatus(plan.schedule, readIds, today, checked)
          const nextId = (plan && todaysAssignment(plan.schedule, readIds, today, checked)?.chapterId) ?? book.chapters.find((c) => !readIds.has(c.id))?.id
          const next = book.chapters.find((c) => c.id === nextId)
          const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`
          return (
            <section key={id} className="card book-card" aria-label={book.title}>
              <div className="book-card-top">
                <span className="cover" aria-hidden="true">
                  {shortName(book.title)}
                </span>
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
                <button className="btn primary" onClick={() => enroll(id)}>
                  Start this book
                </button>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
