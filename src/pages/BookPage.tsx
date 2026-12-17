import { Bar, Card } from '../components/ui'
import { getPack } from '../content'
import { formatDay, toDay } from '../lib/dates'
import { planStatus } from '../lib/plan'
import { stageLabel } from '../lib/recall'
import { href } from '../router'
import { bookProgress, getPlan } from '../store'
import { useLive } from '../useLive'
import './BookPage.css'
import { NotFound } from './Placeholder'

const STATUS = { 'not-started': 'Not started', reading: 'Reading', read: 'Read' } as const

export function BookPage({ bookId }: { bookId: string }) {
  const pack = getPack(bookId)
  const data = useLive(async () => ({ progress: await bookProgress(bookId), plan: await getPlan(bookId) }), [bookId])
  if (!pack) return <NotFound />
  if (!data) return null
  const { book } = pack
  const read = book.chapters.filter((c) => data.progress[c.id]?.status === 'read').length
  const readIds = new Set(book.chapters.filter((c) => data.progress[c.id]?.status === 'read').map((c) => c.id))
  const today = toDay()
  const status = data.plan && planStatus(data.plan.schedule, readIds, today)
  // Next few reading days: anything overdue first, then today and later.
  const upcoming = (data.plan?.schedule ?? []).filter((d) => !readIds.has(d.chapterId) && (d.date >= today || d === data.plan!.schedule.find((x) => !readIds.has(x.chapterId)))).slice(0, 3)
  const groups = book.groups.length ? book.groups : [{ id: '', title: '' }]

  return (
    <div className="page">
      <h1>{book.title}</h1>
      <p className="muted">
        {book.authors.join(', ')}
        {book.edition ? ` · ${book.edition}` : ''}
        {book.year ? ` · ${book.year}` : ''}
      </p>
      <Card
        title="Progress"
        actions={
          <a className="btn small" href={href('book', bookId, 'plan')}>
            {data.plan ? 'View plan' : 'Make a reading plan'}
          </a>
        }
      >
        <Bar label="Chapters read" value={read} max={book.chapters.length} />
        {data.plan && status && (
          <div className="row">
            <span className={`pill ${status.finished || status.daysBehind < 0 ? 'good' : status.daysBehind > 0 ? 'warn' : ''}`}>{status.label}</span>{' '}
            {!status.finished && <span className="muted small">Plan: finish by {formatDay(data.plan.targetDate)}</span>}
          </div>
        )}
        {upcoming.length > 0 && (
          <ul className="upcoming">
            {upcoming.map((d) => {
              const c = book.chapters.find((x) => x.id === d.chapterId)
              return (
                <li key={`${d.date}-${d.chapterId}`}>
                  <span className="muted">{d.date === today ? 'Today' : d.date < today ? 'Catch up' : formatDay(d.date)}</span>{' '}
                  <a href={href('book', bookId, 'ch', d.chapterId)}>
                    Ch {c?.number}: {c?.title}
                  </a>
                  {d.parts > 1 && (
                    <span className="muted">
                      {' '}
                      · day {d.part} of {d.parts}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      {groups.map((g) => (
        <Card key={g.id} title={g.title || undefined}>
          <ol className="chapter-list">
            {book.chapters
              .filter((c) => !g.id || c.group === g.id)
              .map((c) => {
                const p = data.progress[c.id]
                const status = p?.status ?? 'not-started'
                const weight = pack.chapters[c.id]?.weight
                return (
                  <li key={c.id} className={`chapter-row ${status}`}>
                    <span className="ch-num">{c.number}</span>
                    <a href={href('book', bookId, 'ch', c.id)}>{c.title}</a>
                    <span className="pill">{STATUS[status]}</span>
                    {status === 'read' && <span className="pill good">{stageLabel(p!.recallStage, weight)}</span>}
                    {!pack.chapters[c.id] && <span className="pill dim" title="No authored study material yet">outline only</span>}
                  </li>
                )
              })}
          </ol>
        </Card>
      ))}
      <p className="muted small">Get the book from the publisher or your library. This site holds study notes written in our own words, not book content.</p>
    </div>
  )
}
