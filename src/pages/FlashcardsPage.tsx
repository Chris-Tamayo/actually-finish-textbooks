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
      } else if (flipped && (e.key === 'ArrowRight' || e.key === '2')) {
        e.preventDefault()
        sort('know')
      } else if (flipped && (e.key === 'ArrowLeft' || e.key === '1')) {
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
  }, [p, card, flipped, sort, undo, toggleStar, bookId, chapterId])

  if (!pack || !ch) return <NotFound />
  if (!p || !all) return null

  const title = `Ch ${ch.number}: ${ch.title}`
  const known = p.known.length
  const learning = p.learning.length

  return (
    <div className="page focus fc-screen">
      <header className="fc-top">
        <a className="btn ghost small fc-end" href={back} aria-label="End and go back to the chapter" title="End (Esc)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
          End
        </a>
        <div className="fc-title">
          <h1>{starredOnly ? 'Starred flashcards' : 'Flashcards'}</h1>
          <p className="small muted">
            {pack.book.title} · {title}
          </p>
        </div>
        <div className="row fc-tools">
          <button type="button" className="btn small" onClick={undo} disabled={!p.history.length} title="Undo (Z)">
            Undo
          </button>
          <button type="button" className="btn small" aria-pressed={shuffled} onClick={toggleShuffle} title="Shuffle the cards left">
            Shuffle{shuffled ? ': on' : ''}
          </button>
        </div>
      </header>

      {p.roundSize === 0 && p.round === 1 ? (
        <Card>
          <Empty>{starredOnly ? 'No starred cards in this chapter yet.' : 'This chapter has no cards yet.'}</Empty>
          <a className="btn" href={back}>
            Back to the chapter's cards
          </a>
        </Card>
      ) : card ? (
        <>
          <div className="fc-progress">
            <span className="fc-tally learning num">
              {learning} <span className="fc-tally-word">still learning</span>
            </span>
            <div className="bar" aria-hidden="true">
              <div className="bar-fill accent" style={{ width: `${((position(p) - 1) / p.roundSize) * 100}%` }} />
            </div>
            <span className="fc-tally know num">
              {known} <span className="fc-tally-word">know</span>
            </span>
          </div>
          <p className="small muted num fc-count" aria-live="polite">
            {p.round > 1 ? `Round ${p.round} · ` : ''}
            {position(p)} of {p.roundSize}
          </p>
          <Flashcard
            key={`${p.round}-${card.id}`}
            card={card}
            flipped={flipped}
            onFlip={() => setFlipped((f) => !f)}
            onSwipe={(dir) => sort(dir === 'right' ? 'know' : 'learning')}
            corner={<StarButton starred={!!card.state?.starred} onToggle={() => void toggleStar()} />}
          />
          <p className="small muted fc-hint">{flipped ? 'Swipe right if you knew it, left if not. Tap the card to see the question again.' : 'Answer in your head, then tap the card to flip it.'}</p>
          <div className="fc-actions">
            {flipped ? (
              <div className="fc-sorts" role="group" aria-label="Did you know it?">
                <button type="button" className="btn fc-sort learning" onClick={() => sort('learning')}>
                  Still learning <kbd>1 or ←</kbd>
                </button>
                <button type="button" className="btn primary fc-sort" onClick={() => sort('know')}>
                  Know <kbd>2 or →</kbd>
                </button>
              </div>
            ) : (
              <button type="button" className="btn dark block" onClick={() => setFlipped(true)}>
                Flip card <kbd>Space</kbd>
              </button>
            )}
          </div>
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
    </div>
  )
}

function RoundEnd({ p, total, onNext, onRestart, back }: { p: Practice<ReviewCard>; total: number; onNext: () => void; onRestart: () => void; back: string }) {
  const learning = p.learning.length
  return (
    <Card title={learning ? `Round ${p.round} done` : 'You know every card'}>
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
