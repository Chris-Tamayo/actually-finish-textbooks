import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CardFace } from '../components/CardFace'
import { Card, Empty } from '../components/ui'
import { getPack } from '../content'
import { advance, comesBackThisSession, type SessionStats } from '../lib/session'
import { newCard, previewIntervals, Rating, type Grade } from '../lib/srs'
import { href } from '../router'
import {
  copyToOwnCard,
  fromOwn,
  getOwnCard,
  getSettings,
  gradeCard,
  isLeech,
  nextReviewDue,
  reviewQueue,
  setSuspended,
  updateOwnCard,
  type ReviewCard,
} from '../store'
import { useLive } from '../useLive'
import './ReviewPage.css'

const GRADES: { g: Grade; label: string; key: string }[] = [
  { g: Rating.Again, label: 'Again', key: '1' },
  { g: Rating.Hard, label: 'Hard', key: '2' },
  { g: Rating.Good, label: 'Good', key: '3' },
  { g: Rating.Easy, label: 'Easy', key: '4' },
]

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable)
}

export function chapterLabel(bookId: string, chapterId: string) {
  const pack = getPack(bookId)
  const ch = pack?.book.chapters.find((c) => c.id === chapterId)
  return { book: pack?.book.title ?? bookId, chapter: ch ? `Ch ${ch.number}: ${ch.title}` : `Chapter ${chapterId}` }
}

function formatWhen(iso: string, now = new Date()) {
  const d = new Date(iso)
  const ms = d.getTime() - now.getTime()
  if (ms <= 0) return 'now'
  const sameDay = d.toDateString() === now.toDateString()
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (sameDay) return `today at ${time}`
  const tomorrow = new Date(now)
  tomorrow.setDate(now.getDate() + 1)
  if (d.toDateString() === tomorrow.toDateString()) return `tomorrow at ${time}`
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

/** #/review: one session over the review queue (spec 5.4). */
export function ReviewPage() {
  const [session, setSession] = useState<ReviewCard[]>()
  const [retention, setRetention] = useState<number>()
  const [stats, setStats] = useState<SessionStats>({ reviewed: 0, again: 0 })
  const [newLeft, setNewLeft] = useState(0)
  const [turn, setTurn] = useState(0)
  const update = (fn: (q: ReviewCard[]) => ReviewCard[]) => {
    setSession((q) => (q ? fn(q) : q))
    setTurn((t) => t + 1)
  }

  // Snapshot the queue once per session, so grading doesn't reshuffle the cards under you.
  const start = useCallback(async () => {
    const [q, settings] = await Promise.all([reviewQueue(), getSettings()])
    setRetention(settings.retention)
    setNewLeft(q.newLeftToday)
    setStats({ reviewed: 0, again: 0 })
    setSession([...q.due, ...q.fresh])
  }, [])
  useEffect(() => void start(), [start])

  if (!session || retention === undefined) return null
  const card = session[0]

  return (
    <div className="page">
      <h1>Review</h1>
      {card ? (
        <>
          <p className="muted small rv-count">
            {session.length} left{stats.reviewed > 0 ? ` · ${stats.reviewed} reviewed` : ''}
          </p>
          <ReviewOne
            key={turn}
            card={card}
            retention={retention}
            onGraded={(graded, rating) => {
              setStats((s) => ({ reviewed: s.reviewed + 1, again: s.again + (rating === Rating.Again ? 1 : 0) }))
              update((q) => advance(q, graded, comesBackThisSession(graded.state!.fsrs.due)))
            }}
            onReplaced={(next) => update((q) => (next ? [next, ...q.slice(1)] : q.slice(1)))}
          />
        </>
      ) : stats.reviewed > 0 ? (
        <SessionEnd stats={stats} onAgain={start} />
      ) : (
        <NothingDue newLeft={newLeft} />
      )}
    </div>
  )
}

function ReviewOne({
  card,
  retention,
  onGraded,
  onReplaced,
}: {
  card: ReviewCard
  retention: number
  onGraded: (graded: ReviewCard, rating: Grade) => void
  /** The card was rewritten (show the new version) or suspended (undefined: drop it). */
  onReplaced: (next?: ReviewCard) => void
}) {
  const [revealed, setRevealed] = useState(false)
  const [typed, setTyped] = useState('')
  const [typing, setTyping] = useState(false)
  const [rewriting, setRewriting] = useState(false)
  const busy = useRef(false)
  const gradeRow = useRef<HTMLDivElement>(null)
  const intervals = useMemo(() => previewIntervals(card.state?.fsrs ?? newCard(), new Date(), retention), [card, retention])
  const where = chapterLabel(card.bookId, card.chapterId)
  const leech = isLeech(card)

  const reveal = useCallback(() => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    setRevealed(true)
  }, [])

  const grade = useCallback(
    async (rating: Grade) => {
      if (busy.current) return
      busy.current = true
      const state = await gradeCard(card, rating)
      onGraded({ ...card, state }, rating)
    },
    [card, onGraded],
  )

  useEffect(() => {
    if (revealed) gradeRow.current?.querySelector<HTMLButtonElement>('button[data-grade="3"]')?.focus()
  }, [revealed])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (rewriting) return
      if (isTyping(e)) {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !revealed) {
          e.preventDefault()
          reveal()
        } else if (e.key === 'Escape') (e.target as HTMLElement).blur()
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const onControl = e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement
      if (!revealed && (e.key === ' ' || (e.key === 'Enter' && !onControl))) {
        e.preventDefault()
        reveal()
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault()
        void grade(Number(e.key) as Grade)
      } else if (!revealed && e.key === 't') {
        e.preventDefault()
        setTyping(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, rewriting, reveal, grade])

  return (
    <Card className="rv-card">
      <div className="rv-meta small muted">
        <span>{where.book}</span>
        <span aria-hidden>·</span>
        <a href={href('book', card.bookId, 'ch', card.chapterId)}>{where.chapter}</a>
        {!card.state || card.state.fsrs.reps === 0 ? <span className="pill">new</span> : null}
        {card.source === 'own' && <span className="pill dim">my card</span>}
      </div>

      {leech && (
        <LeechBar
          card={card}
          rewriting={rewriting}
          setRewriting={setRewriting}
          onReplaced={onReplaced}
        />
      )}

      {!rewriting && <CardFace card={card} revealed={revealed} />}

      {!rewriting && !revealed && (
        <>
          {typing ? (
            <textarea
              className="rv-typed"
              rows={3}
              autoFocus
              value={typed}
              placeholder="Type your answer, then Ctrl+Enter to reveal"
              onChange={(e) => setTyped(e.target.value)}
            />
          ) : (
            <button type="button" className="btn small rv-type-btn" onClick={() => setTyping(true)}>
              Type my answer <kbd>T</kbd>
            </button>
          )}
          <button type="button" className="btn primary rv-show" onClick={reveal}>
            Show answer <kbd>Space</kbd>
          </button>
        </>
      )}

      {!rewriting && revealed && typed.trim() && (
        <div className="rv-yours">
          <div className="small muted">Your answer</div>
          <pre>{typed}</pre>
        </div>
      )}

      {!rewriting && revealed && (
        <div className="rv-grades" ref={gradeRow} role="group" aria-label="How well did you recall it?">
          {GRADES.map(({ g, label, key }) => (
            <button key={g} type="button" data-grade={key} className={`btn rv-grade g${key}`} onClick={() => void grade(g)}>
              <span>{label}</span>
              <span className="small muted">{intervals[g]}</span>
              <kbd>{key}</kbd>
            </button>
          ))}
        </div>
      )}
    </Card>
  )
}

/** Shown on cards with 4+ lapses: the card or the reading needs work, not more repetition (spec 5.4). */
function LeechBar({
  card,
  rewriting,
  setRewriting,
  onReplaced,
}: {
  card: ReviewCard
  rewriting: boolean
  setRewriting: (v: boolean) => void
  onReplaced: (next?: ReviewCard) => void
}) {
  const [front, setFront] = useState(card.front)
  const [back, setBack] = useState(card.back)

  const saveRewrite = async () => {
    if (card.source === 'own') {
      const own = await getOwnCard(card.id)
      if (own) await updateOwnCard({ ...own, front, back })
      onReplaced({ ...card, front, back })
    } else {
      // Deck cards are shared content: make an own copy and suspend the original.
      onReplaced(fromOwn(await copyToOwnCard(card, { front, back })))
    }
  }

  if (rewriting) {
    return (
      <div className="rv-rewrite">
        <p className="small">
          {card.source === 'own'
            ? 'Rewrite the card so it asks one clear thing. It stays in your reviews with its history.'
            : 'This becomes your own card in the same chapter, and the original is suspended.'}
        </p>
        <label className="small">
          Front
          <textarea rows={3} value={front} autoFocus onChange={(e) => setFront(e.target.value)} />
        </label>
        <label className="small">
          Back
          <textarea rows={3} value={back} onChange={(e) => setBack(e.target.value)} />
        </label>
        <div className="row">
          <button type="button" className="btn primary small" onClick={() => void saveRewrite()} disabled={!front.trim()}>
            Save
          </button>
          <button type="button" className="btn small" onClick={() => setRewriting(false)}>
            Cancel
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="rv-leech" role="note">
      <span className="pill warn">Leech</span>
      <span className="small">You've forgotten this {card.state?.fsrs.lapses} times. Rewrite the card or re-read the chapter.</span>
      <div className="row">
        <button type="button" className="btn small" onClick={() => setRewriting(true)}>
          {card.source === 'own' ? 'Rewrite' : 'Rewrite as my card'}
        </button>
        <button
          type="button"
          className="btn small"
          onClick={async () => {
            await setSuspended(card, true)
            onReplaced()
          }}
        >
          Suspend
        </button>
        <a className="btn small" href={href('book', card.bookId, 'ch', card.chapterId)}>
          Open chapter
        </a>
      </div>
    </div>
  )
}

function SessionEnd({ stats, onAgain }: { stats: SessionStats; onAgain: () => void }) {
  const next = useLive(async () => ({ due: await nextReviewDue(), q: await reviewQueue() }), [])
  return (
    <Card title="Session done">
      <p>
        {stats.reviewed} {stats.reviewed === 1 ? 'card' : 'cards'} reviewed, {stats.again} marked Again.
      </p>
      {next && (
        <p className="muted">
          {next.due ? `Next card due ${formatWhen(next.due)}.` : 'No cards scheduled yet.'}
          {next.q.due.length + next.q.fresh.length > 0 && ' More cards are ready now.'}
        </p>
      )}
      <div className="row">
        {next && next.q.due.length + next.q.fresh.length > 0 && (
          <button type="button" className="btn primary" onClick={onAgain}>
            Keep going
          </button>
        )}
        <a className="btn" href={href()}>
          Back to Today
        </a>
      </div>
    </Card>
  )
}

function NothingDue({ newLeft }: { newLeft: number }) {
  const due = useLive(() => nextReviewDue(), [])
  return (
    <Card>
      <Empty>Nothing to review right now.</Empty>
      <p className="muted small">
        {due ? `Next card due ${formatWhen(due)}. ` : ''}
        {newLeft === 0 ? "You've had today's new cards. " : ''}
        Cards join your reviews when you mark a chapter Read, or add a chapter's cards from its page.
      </p>
      <a className="btn" href={href('library')}>
        Go to Library
      </a>
    </Card>
  )
}
