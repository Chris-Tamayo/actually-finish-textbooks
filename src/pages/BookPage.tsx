import { useRef, useState } from 'react'
import { BackLink } from '../components/BackLink'
import { BookCover } from '../components/BookCover'
import { getPack } from '../content'
import type { ChapterProgress } from '../db'
import { chapterTrail, isSolid } from '../lib/chapter-status'
import { formatDay, toDay } from '../lib/dates'
import { dayDone, dayRange, planStatus } from '../lib/plan'
import { href } from '../router'
import { bookProgress, getPlan, libraryEntries, markRead, uncheckChapter } from '../store'
import { useLive } from '../useLive'
import './BookPage.css'
import { BookStatus } from './BookStatus'
import { BookTabs } from './BookTabs'
import { NotFound } from './Placeholder'

const CHECK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
)

export function BookPage({ bookId }: { bookId: string }) {
  const pack = getPack(bookId)
  const data = useLive(
    async () => ({ progress: await bookProgress(bookId), plan: await getPlan(bookId), entry: (await libraryEntries()).find((e) => e.bookId === bookId) }),
    [bookId],
  )
  // Progress from before each chapter was checked in this visit, so unchecking puts it back exactly.
  const before = useRef(new Map<string, ChapterProgress>())
  // After checking a chapter: offer its after-reading recall now or later (later = a task on Today).
  const [prompt, setPrompt] = useState<{ chapterId: string; label: string }>()
  if (!pack) return <NotFound />
  if (!data) return null
  const { book } = pack
  const today = toDay()
  const prog = data.progress
  const weightOf = (id: string) => pack.chapters[id]?.weight
  const readIds = new Set(book.chapters.filter((c) => prog[c.id]?.status === 'read').map((c) => c.id))
  const solid = book.chapters.filter((c) => isSolid(prog[c.id], weightOf(c.id))).length
  const total = book.chapters.length
  const checked = new Set(data.plan?.checked ?? [])
  const status = data.plan && planStatus(data.plan.schedule, readIds, today, checked)
  const firstDay = new Map<string, string>()
  for (const d of data.plan?.schedule ?? []) if (!firstDay.has(d.chapterId)) firstDay.set(d.chapterId, d.date)
  // Next few reading days: anything overdue first, then today and later.
  const firstUnread = data.plan?.schedule.find((x) => !dayDone(x, readIds, checked))
  const upcoming = (data.plan?.schedule ?? [])
    .filter((d) => !dayDone(d, readIds, checked) && (d.date >= today || d === firstUnread))
    .filter((d, i, all) => all.findIndex((x) => x.chapterId === d.chapterId) === i)
    .slice(0, 3)
  // Mark chapters without study material only when some chapters do have it; otherwise say it once.
  const withContent = Object.keys(pack.chapters).length
  const groups = book.groups.length ? book.groups : [{ id: '', title: '' }]

  const toggle = async (chapterId: string, label: string) => {
    if (prog[chapterId]?.status === 'read') {
      await uncheckChapter(bookId, chapterId, before.current.get(chapterId))
      before.current.delete(chapterId)
      if (prompt?.chapterId === chapterId) setPrompt(undefined)
      return
    }
    before.current.set(chapterId, prog[chapterId] ?? { id: `${bookId}/${chapterId}`, bookId, chapterId, status: 'not-started', recallStage: 0, reviewEnabled: false, updatedAt: 0 })
    await markRead(bookId, chapterId)
    setPrompt({ chapterId, label })
  }

  return (
    <div className="page book-page">
      <BackLink fallback={data.entry ? ['books'] : ['browse']} label={data.entry ? 'My books' : 'Browse'} />
      <header className="book-head">
        <BookCover title={book.title} isbn={book.isbn} coverId={book.coverId} size="lg" />
        <div>
          <h1>{book.title}</h1>
          <p className="muted">
            {book.authors.join(', ')}
            {book.edition ? ` · ${book.edition}` : ''}
            {book.year ? ` · ${book.year}` : ''}
          </p>
          <BookStatus bookId={bookId} entry={data.entry} readCount={readIds.size} chapterCount={total} />
        </div>
      </header>
      <BookTabs bookId={bookId} current="chapters" />
      <div className="cols">
        <div className="col-main">
          {groups.map((g) => {
            const chapters = book.chapters.filter((c) => !g.id || c.group === g.id)
            return (
              <section key={g.id} aria-label={g.title || 'Chapters'}>
                <ol className="chapter-path">
                  {g.title && (
                    <li className="group-label" aria-hidden="true">
                      <span className="label caps">{g.title}</span>
                    </li>
                  )}
                  {chapters.map((c) => {
                    const p = prog[c.id]
                    const done = p?.status === 'read'
                    const trail = chapterTrail(p, today, weightOf(c.id), firstDay.get(c.id))
                    const label = `Ch ${c.number}: ${c.title}`
                    return (
                      <li key={c.id} className={done ? 'done' : ''}>
                        <button
                          type="button"
                          className={`check ${done ? 'done' : p?.status === 'reading' ? 'current' : ''}`}
                          aria-pressed={done}
                          aria-label={`${label}: read`}
                          title={done ? 'Read. Tap to uncheck' : 'Mark as read'}
                          onClick={() => void toggle(c.id, label)}
                        >
                          {done && CHECK}
                        </button>
                        <a className="path-link" href={href('book', bookId, 'ch', c.id)}>
                          <span className="list-row-main">
                            <span className="list-row-title">
                              <span className="ch-num num">{c.number}</span> {c.title}
                            </span>
                            {withContent > 0 && !pack.chapters[c.id] && <span className="list-row-meta">Study material coming soon</span>}
                          </span>
                          {trail && <span className={`list-row-end status-${trail.tone}`}>{trail.text}</span>}
                        </a>
                      </li>
                    )
                  })}
                </ol>
              </section>
            )
          })}
        </div>
        <div className="col-side">
          <section className="panel" aria-label="Progress">
            <div className="book-progress-head">
              <strong className="num">
                {readIds.size} of {total} read
              </strong>
              {status && <span className={`small ${status.daysBehind > 0 ? 'status-due' : 'muted'}`}>{status.label}</span>}
            </div>
            <div className="segbar" role="img" aria-label={`${solid} solid, ${readIds.size} read, of ${total} chapters`}>
              {book.chapters.map((c) => {
                const p = prog[c.id]
                const cls = isSolid(p, weightOf(c.id)) ? 'solid' : p?.status === 'read' ? 'read' : p?.status === 'reading' ? 'reading' : ''
                return <span key={c.id} className={cls} title={`Ch ${c.number}`} />
              })}
            </div>
            <p className="legend small muted">
              <span className="dot solid" aria-hidden="true" /> Solid {solid} <span className="dot read" aria-hidden="true" /> Read {readIds.size - solid}
            </p>
            {data.plan && status && !status.finished && <p className="small muted">Plan: finish by {formatDay(data.plan.targetDate)}</p>}
            {upcoming.length > 0 && (
              <ul className="list">
                {upcoming.map((d) => {
                  const c = book.chapters.find((x) => x.id === d.chapterId)
                  return (
                    <li key={`${d.date}-${d.chapterId}`}>
                      <a className="list-row" href={href('book', bookId, 'ch', d.chapterId)}>
                        <span className="list-row-main">
                          <span className="list-row-title small">
                            Ch {c?.number}: {c?.title}
                          </span>
                          {(dayRange(d, c?.sections) || d.parts > 1) && (
                            <span className="list-row-meta">{dayRange(d, c?.sections) ?? (d.part > 1 ? `day ${d.part} of ${d.parts}` : `${d.parts} reading days`)}</span>
                          )}
                        </span>
                        <span className="list-row-end">{d.date === today ? 'Today' : d.date < today ? 'Catch up' : formatDay(d.date)}</span>
                      </a>
                    </li>
                  )
                })}
              </ul>
            )}
            <a className={`btn ${data.plan ? '' : 'primary'}`} href={href('book', bookId, 'plan')}>
              {data.plan ? 'View plan' : 'Make a reading plan'}
            </a>
          </section>
          {withContent === 0 && <p className="muted small">Study material for this book is still being written. You can already plan, take notes and make your own cards.</p>}
          <p className="muted small">Get the book from the publisher or your library. This site holds study notes written in our own words, not book content.</p>
        </div>
      </div>
      {prompt && (
        <div className="recall-prompt" role="dialog" aria-label="Recall this chapter">
          <p>
            <strong>{prompt.label}</strong> is Read. Recall it now, while it's fresh? It takes about 10 minutes.
          </p>
          <div className="recall-prompt-actions">
            <button type="button" className="btn ghost small" onClick={() => setPrompt(undefined)}>
              Later
            </button>
            <a className="btn primary small" href={href('finish', bookId, prompt.chapterId)}>
              Do recall now
            </a>
          </div>
        </div>
      )}
    </div>
  )
}
