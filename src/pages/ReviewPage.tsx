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
  setStarred,
  setSuspended,
  starredCards,
  TERM_TAG,
  updateOwnCard,
  type ReviewCard,
} from '../store'
import { useLive } from '../useLive'
import './ReviewPage.css'

/**
 * Two buttons, like Quizlet's Know / Still learning. They map to FSRS Good and Again: pass/fail grading
 * is fully supported by FSRS, and Hard/Easy only fine-tune intervals (spec 5.4).
 */
const TYPE_LABEL: Record<string, string> = { basic: 'Basic', cloze: 'Fill in', code: 'Code', compare: 'Compare' }

const GRADES: { g: Grade; label: string; key: string; dir: 'left' | 'right' }[] = [
  { g: Rating.Again, label: 'Still learning', key: '1', dir: 'left' },
  { g: Rating.Good, label: 'Know', key: '2', dir: 'right' },
]
const SWIPE_PX = 80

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

/**
 * #/review: one session over the review queue (spec 5.4).
 * #/review/starred: a session over every starred card, due or not (Quizlet-style "study starred").
 * #/review/terms: the review queue narrowed to cards tagged as terms (definitions only).
 * Starred sessions grade with FSRS too; reviewing early is fine, it just grows the interval less.
 */
export type ReviewMode = 'due' | 'terms' | 'starred'
const TAG: Partial<Record<ReviewMode, string>> = { terms: TERM_TAG }

export function ReviewPage({ mode = 'due' }: { mode?: ReviewMode }) {
  const starred = mode === 'starred'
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
    const [q, settings, stars] = await Promise.all([reviewQueue(new Date(), { tag: TAG[mode] }), getSettings(), starred ? starredCards() : undefined])
    setRetention(settings.retention)
    setNewLeft(q.newLeftToday)
    setStats({ reviewed: 0, again: 0 })
    setSession(stars ?? [...q.due, ...q.fresh])
  }, [starred, mode])
  useEffect(() => void start(), [start])

  if (!session || retention === undefined) return null
  const card = session[0]

  return (
    <div className="page focus review-screen">
      <div className="rv-top">
        <h1>{starred ? 'Starred cards' : mode === 'terms' ? 'Terms' : 'Review'}</h1>
        <ModeSwitch mode={mode} />
      </div>
      {card ? (
        <>
          <div className="rv-progress">
            <div className="bar" aria-hidden="true">
              <div className="bar-fill accent" style={{ width: `${(stats.reviewed / (stats.reviewed + session.length)) * 100}%` }} />
            </div>
            <span className="small muted num rv-count">
              {stats.reviewed + 1} of {stats.reviewed + session.length}
            </span>
          </div>
          <ReviewOne
            key={turn}
            card={card}
            retention={retention}
            onGraded={(graded, rating) => {
              setStats((s) => ({ reviewed: s.reviewed + 1, again: s.again + (rating === Rating.Again ? 1 : 0) }))
              // In a starred session, Still learning brings the card back; otherwise each starred card is seen once.
              const back = starred ? rating === Rating.Again : comesBackThisSession(graded.state!.fsrs.due)
              update((q) => advance(q, graded, back))
            }}
            onStarred={(next) => setSession((q) => (q ? [next, ...q.slice(1)] : q))}
            onReplaced={(next) => update((q) => (next ? [next, ...q.slice(1)] : q.slice(1)))}
          />
        </>
      ) : stats.reviewed > 0 ? (
        <SessionEnd stats={stats} onAgain={start} mode={mode} />
      ) : starred ? (
        <Card>
          <Empty>No starred cards yet.</Empty>
          <p className="muted small">Tap the star on any card during review to save it here, then study just those whenever you like.</p>
        </Card>
      ) : (
        <NothingDue newLeft={newLeft} terms={mode === 'terms'} />
      )}
    </div>
  )
}

function ReviewOne({
  card,
  retention,
  onGraded,
  onReplaced,
  onStarred,
}: {
  card: ReviewCard
  retention: number
  onGraded: (graded: ReviewCard, rating: Grade) => void
  onStarred: (card: ReviewCard) => void
  /** The card was rewritten (show the new version) or suspended (undefined: drop it). */
  onReplaced: (next?: ReviewCard) => void
}) {
  const [revealed, setRevealed] = useState(false)
  const [typed, setTyped] = useState('')
  const [typing, setTyping] = useState(false)
  const [rewriting, setRewriting] = useState(false)
  const busy = useRef(false)
  const gradeRow = useRef<HTMLDivElement>(null)
  const [dx, setDx] = useState(0)
  const drag = useRef<{ x: number; y: number; id: number; horizontal?: boolean }>(undefined)
  const intervals = useMemo(() => previewIntervals(card.state?.fsrs ?? newCard(), new Date(), retention), [card, retention])
  const where = chapterLabel(card.bookId, card.chapterId)
  const leech = isLeech(card)
  const isStarred = !!card.state?.starred
  const toggleStar = useCallback(async () => {
    const state = await setStarred(card, !isStarred)
    onStarred({ ...card, state })
  }, [card, isStarred, onStarred])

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
    if (revealed) gradeRow.current?.querySelector<HTMLButtonElement>('button[data-grade="2"]')?.focus()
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
      } else if (revealed && (e.key === '1' || e.key === 'ArrowLeft')) {
        e.preventDefault()
        void grade(Rating.Again)
      } else if (revealed && (e.key === '2' || e.key === 'ArrowRight')) {
        e.preventDefault()
        void grade(Rating.Good)
      } else if (!revealed && e.key === 't') {
        e.preventDefault()
        setTyping(true)
      } else if (e.key === 's') {
        e.preventDefault()
        void toggleStar()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, rewriting, reveal, grade, toggleStar])

  return (
    <section className="review-card rv-card" aria-label="Card">
      <div className="rv-meta small muted">
        <span className="rv-where">
          <span>{where.book}</span>
          <span aria-hidden> · </span>
          <a href={href('book', card.bookId, 'ch', card.chapterId)}>{where.chapter}</a>
          <span className="rv-pills">
            <span className="pill dim">{TYPE_LABEL[card.type] ?? card.type}</span>
            {!card.state || card.state.fsrs.reps === 0 ? <span className="pill">new</span> : null}
            {card.source === 'own' && <span className="pill dim">my card</span>}
          </span>
        </span>
        <button
          type="button"
          className="star-toggle rv-star"
          aria-pressed={isStarred}
          aria-label={isStarred ? 'Unstar this card' : 'Star this card'}
          title={isStarred ? 'Unstar (S)' : 'Star to study again (S)'}
          onClick={() => void toggleStar()}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill={isStarred ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9z" />
          </svg>
        </button>
      </div>

      {leech && (
        <LeechBar
          card={card}
          rewriting={rewriting}
          setRewriting={setRewriting}
          onReplaced={onReplaced}
        />
      )}

      {!rewriting && (
        // Tap the card to flip it; once flipped, swipe right for Know or left for Still learning.
        <div
          className={`rv-swipe ${revealed ? '' : 'rv-tap'} ${dx > SWIPE_PX ? 'to-right' : dx < -SWIPE_PX ? 'to-left' : ''}`}
          style={dx ? { transform: `translateX(${dx}px) rotate(${dx / 40}deg)`, transition: 'none' } : undefined}
          onClick={() => {
            if (!revealed) reveal()
          }}
          onPointerDown={(e) => {
            if (!revealed || e.pointerType === 'mouse') return
            drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d || d.id !== e.pointerId) return
            const mx = e.clientX - d.x
            const my = e.clientY - d.y
            if (d.horizontal === undefined && Math.hypot(mx, my) > 10) d.horizontal = Math.abs(mx) > Math.abs(my)
            if (d.horizontal) setDx(mx)
          }}
          onPointerUp={() => {
            const moved = dx
            drag.current = undefined
            setDx(0)
            if (moved > SWIPE_PX) void grade(Rating.Good)
            else if (moved < -SWIPE_PX) void grade(Rating.Again)
          }}
          onPointerCancel={() => {
            drag.current = undefined
            setDx(0)
          }}
        >
          <CardFace card={card} revealed={revealed} />
          {!revealed && <p className="small muted rv-hint">Answer in your head, then tap to flip.</p>}
          {revealed && <p className="small muted rv-hint">Swipe right if you knew it, left if you're still learning it.</p>}
        </div>
      )}

      {!rewriting && !revealed && typing && (
        <textarea
          className="rv-typed"
          rows={3}
          autoFocus
          value={typed}
          placeholder="Your answer (optional). Ctrl+Enter to reveal."
          onChange={(e) => setTyped(e.target.value)}
        />
      )}

      {!rewriting && !revealed && (
        <div className="rv-actions">
          <button type="button" className="btn dark block rv-show" onClick={reveal}>
            Show answer <kbd>Space</kbd>
          </button>
          {!typing && (
            <button type="button" className="btn ghost small rv-type-btn" onClick={() => setTyping(true)}>
              Type it out instead (optional) <kbd>T</kbd>
            </button>
          )}
        </div>
      )}

      {!rewriting && revealed && typed.trim() && (
        <div className="rv-yours">
          <div className="small muted">Your answer</div>
          <pre>{typed}</pre>
        </div>
      )}

      {!rewriting && revealed && (
        <div className="rv-grades rv-actions" ref={gradeRow} role="group" aria-label="Did you know it?">
          {GRADES.map(({ g, label, key, dir }) => (
            <button key={g} type="button" data-grade={key} className={`btn rv-grade ${dir} ${dir === 'right' ? 'primary' : 'learning'}`} onClick={() => void grade(g)}>
              <span>{label}</span>
              <span className="grade-when">in {intervals[g]}</span>
              <kbd>
                {key} or {dir === 'left' ? '←' : '→'}
              </kbd>
            </button>
          ))}
        </div>
      )}
    </section>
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

function ModeSwitch({ mode }: { mode: ReviewMode }) {
  const count = useLive(async () => (await starredCards()).length, [])
  const cur = (m: ReviewMode) => (mode === m ? 'page' : undefined)
  return (
    <nav className="seg rv-modes" aria-label="Review mode">
      <a aria-current={cur('due')} href={href('review')}>
        Due today
      </a>
      <a aria-current={cur('terms')} href={href('review', 'terms')}>
        Terms only
      </a>
      <a aria-current={cur('starred')} href={href('review', 'starred')}>
        Starred{count ? ` (${count})` : ''}
      </a>
    </nav>
  )
}

function SessionEnd({ stats, onAgain, mode }: { stats: SessionStats; onAgain: () => void; mode: ReviewMode }) {
  const starred = mode === 'starred'
  const next = useLive(async () => ({ due: await nextReviewDue(), q: await reviewQueue(new Date(), { tag: TAG[mode] }) }), [mode])
  return (
    <Card title="Session done">
      <p>
        {stats.reviewed} {stats.reviewed === 1 ? 'card' : 'cards'} reviewed, {stats.again} still learning.
      </p>
      {next && (
        <p className="muted">
          {next.due ? `Next card due ${formatWhen(next.due)}.` : 'No cards scheduled yet.'}
          {!starred && next.q.due.length + next.q.fresh.length > 0 && ' More cards are ready now.'}
        </p>
      )}
      <div className="row">
        {starred ? (
          <button type="button" className="btn primary" onClick={onAgain}>
            Study starred again
          </button>
        ) : (
          next &&
          next.q.due.length + next.q.fresh.length > 0 && (
            <button type="button" className="btn primary" onClick={onAgain}>
              Keep going
            </button>
          )
        )}
        <a className="btn" href={href()}>
          Back to Today
        </a>
      </div>
    </Card>
  )
}

function NothingDue({ newLeft, terms }: { newLeft: number; terms: boolean }) {
  const due = useLive(() => nextReviewDue(), [])
  if (terms)
    return (
      <Card>
        <Empty>No term cards to review right now.</Empty>
        <p className="muted small">
          This shows due and new cards that test a definition, from chapters in your reviews. <a href={href('review')}>Review everything due</a> instead.
        </p>
      </Card>
    )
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
