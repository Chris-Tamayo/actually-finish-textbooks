import { useCallback, useEffect, useState } from 'react'
import { Flashcard } from '../components/Flashcard'
import { Card, Empty } from '../components/ui'
import { getPack } from '../content'
import { nextRound, position, practiceCards, shuffleRest, sortCard, startPractice, undoSort, type Practice, type Sort } from '../lib/flashcards'
import { go, href } from '../router'
import { chapterCards, setStarred, type ReviewCard } from '../store'
import { NotFound } from './Placeholder'
import './FlashcardsPage.css'

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.isContentEditable)
}

/**
 * #/cards/:bookId/:chapterId[/starred]: full-screen flashcards for one chapter, like Quizlet's
 * Flashcards mode. Flip, then sort into Know or Still learning; the next round is the Still learning
 * cards. Practice only: it doesn't touch the review schedule (spec 6.3).
 */
export function FlashcardsPage({ bookId, chapterId, starredOnly = false }: { bookId: string; chapterId: string; starredOnly?: boolean }) {
  const pack = getPack(bookId)
  const ch = pack?.book.chapters.find((c) => c.id === chapterId)
  const [all, setAll] = useState<ReviewCard[]>()
  const [p, setP] = useState<Practice<ReviewCard>>()
  const [flipped, setFlipped] = useState(false)
  const [shuffled, setShuffled] = useState(false)
  const back = href('book', bookId, 'ch', chapterId, 'cards')

  const begin = useCallback(
    (cards: ReviewCard[], shuffle: boolean) => {
      setP(startPractice(practiceCards(cards, starredOnly), { shuffle }))
      setFlipped(false)
    },
    [starredOnly],
  )

  // Snapshot the chapter's cards once, so starring one doesn't restart the round.
  useEffect(() => {
    void chapterCards(bookId, chapterId).then((cards) => {
      setAll(cards)
      begin(cards, false)
    })
  }, [bookId, chapterId, begin])

  const card = p?.queue[0]
  const sort = useCallback((s: Sort) => {
    setP((x) => x && sortCard(x, s))
    setFlipped(false)
  }, [])
  const undo = useCallback(() => {
    setP((x) => x && undoSort(x))
    setFlipped(false)
  }, [])
  const toggleShuffle = useCallback(() => {
    const on = !shuffled
    setShuffled(on)
    // Turning shuffle on reorders the cards left; turning it off starts over in chapter order, like Quizlet.
    if (on) setP((x) => x && shuffleRest(x))
    else if (all) begin(all, false)
    setFlipped(false)
  }, [shuffled, all, begin])
  const toggleStar = useCallback(async () => {
    if (!card) return
    const state = await setStarred(card, !card.state?.starred)
    const next = { ...card, state }
    setP((x) => x && { ...x, queue: x.queue.map((c) => (c.id === next.id ? next : c)) })
    setAll((xs) => xs?.map((c) => (c.id === next.id ? next : c)))
  }, [card])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey || !p) return
      const onControl = e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement
      if (e.key === 'Escape') {
        e.preventDefault()
        go('book', bookId, 'ch', chapterId, 'cards')
      } else if (!card) {
        return
      } else if (e.key === ' ' || (e.key === 'Enter' && !onControl) || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        setFlipped((f) => !f)
      } else if (e.key === 'ArrowRight' || e.key === '2') {
        e.preventDefault()
        sort('know')
      } else if (e.key === 'ArrowLeft' || e.key === '1') {
        e.preventDefault()
        sort('learning')
      } else if (e.key === 'z' || e.key === 'Backspace') {
        e.preventDefault()
        undo()
      } else if (e.key === 's') {
        e.preventDefault()
        void toggleStar()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [p, card, sort, undo, toggleStar, bookId, chapterId])

  if (!pack || !ch) return <NotFound />
  if (!p || !all) return null

  const known = p.known.length
  const learning = p.learning.length

  const icon = (d: string) => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )

  return (
    <div className="fc-stage">
      <header className="fc-top">
        <a className="fc-icon-btn" href={back} aria-label="End and go back to the chapter" title="End (Esc)">
          {icon('M6 6l12 12M18 6L6 18')}
        </a>
        <div className="fc-title">
          <h1 className="num">{card ? `${position(p)} / ${p.roundSize}` : starredOnly ? 'Starred flashcards' : 'Flashcards'}</h1>
          <p>
            {p.round > 1 ? `Round ${p.round} · ` : ''}Ch {ch.number} · {ch.title}
          </p>
        </div>
        <button type="button" className="fc-icon-btn" aria-pressed={shuffled} onClick={toggleShuffle} aria-label="Shuffle" title={shuffled ? 'Shuffle is on' : 'Shuffle the cards left'}>
          {icon('M16 4h4v4M4 20L20 4M20 16v4h-4M15 15l5 5M4 4l5 5')}
        </button>
      </header>
      <div className="fc-track" aria-hidden="true">
        <div style={{ width: `${card ? ((position(p) - 1) / p.roundSize) * 100 : 100}%` }} />
      </div>

      <main className="fc-body">
        {p.roundSize === 0 && p.round === 1 ? (
          <Card className="fc-end-card">
            <Empty>{starredOnly ? 'No starred cards in this chapter yet.' : 'This chapter has no cards yet.'}</Empty>
            <a className="btn" href={back}>
              Back to the chapter's cards
            </a>
          </Card>
        ) : card ? (
          <>
            <div className="fc-card-wrap">
              <Flashcard
                key={`${p.round}-${card.id}`}
                card={card}
                flipped={flipped}
                onFlip={() => setFlipped((f) => !f)}
                onSwipe={(dir) => sort(dir === 'right' ? 'know' : 'learning')}
                corner={<StarButton starred={!!card.state?.starred} onToggle={() => void toggleStar()} />}
                footer={<span className="fc-tap">{flipped ? 'Swipe right if you knew it, left if not' : 'Tap or press Space to flip'}</span>}
              />
            </div>
            <div className="fc-sorts" role="group" aria-label="Did you know it?">
              <button type="button" className="fc-sort learning" onClick={() => sort('learning')}>
                <span className="fc-sort-dot">{icon('M6 6l12 12M18 6L6 18')}</span>
                <span className="num">Still learning · {learning}</span>
              </button>
              <button type="button" className="fc-icon-btn" onClick={undo} disabled={!p.history.length} aria-label="Undo" title="Undo (Z)">
                {icon('M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3')}
              </button>
              <button type="button" className="fc-sort know" onClick={() => sort('know')}>
                <span className="fc-sort-dot">{icon('M5 12.5l4.5 4.5L19 7.5')}</span>
                <span className="num">Know · {known}</span>
              </button>
            </div>
            <p className="fc-keys">
              <kbd>Space</kbd> flip · <kbd>←</kbd> still learning · <kbd>→</kbd> know · <kbd>Z</kbd> undo · <kbd>S</kbd> star
            </p>
          </>
        ) : (
          <RoundEnd
            p={p}
            total={p.known.length + p.learning.length}
            onNext={() => {
              setP(nextRound(p, { shuffle: shuffled }))
              setFlipped(false)
            }}
            onRestart={() => begin(all, shuffled)}
            back={back}
          />
        )}
      </main>
    </div>
  )
}

function RoundEnd({ p, total, onNext, onRestart, back }: { p: Practice<ReviewCard>; total: number; onNext: () => void; onRestart: () => void; back: string }) {
  const learning = p.learning.length
  return (
    <Card title={learning ? `Round ${p.round} done` : 'You know every card'} className="fc-end-card">
      <p>
        {learning
          ? `You know ${total - learning} of ${total}. ${learning} still learning: go again with just ${learning === 1 ? 'that one' : 'those'}.`
          : `All ${total} ${total === 1 ? 'card' : 'cards'} sorted into Know${p.round > 1 ? ` in ${p.round} rounds` : ''}.`}
      </p>
      <div className="bar" aria-hidden="true">
        <div className="bar-fill good" style={{ width: `${total ? ((total - learning) / total) * 100 : 0}%` }} />
      </div>
      <p className="small muted">Practice doesn't change your review schedule. These cards still come up in Review on their own spacing, which is what makes them stick.</p>
      <div className="row">
        {learning > 0 ? (
          <button type="button" className="btn primary" autoFocus onClick={onNext}>
            Study the {learning} still learning
          </button>
        ) : null}
        <button type="button" className={`btn ${learning ? '' : 'primary'}`} autoFocus={!learning} onClick={onRestart}>
          Restart all cards
        </button>
        <a className="btn ghost" href={back}>
          Back to the chapter
        </a>

      </div>
    </Card>
  )
}

function StarButton({ starred, onToggle }: { starred: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="star-toggle"
      aria-pressed={starred}
      aria-label={starred ? 'Unstar this card' : 'Star this card'}
      title={starred ? 'Unstar (S)' : 'Star to study again (S)'}
      onClick={onToggle}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill={starred ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9z" />
      </svg>
    </button>
  )
}
