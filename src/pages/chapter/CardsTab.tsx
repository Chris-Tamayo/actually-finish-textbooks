import { useState } from 'react'
import { Flashcard } from '../../components/Flashcard'
import { Markdown } from '../../components/Markdown'
import { Card, Empty } from '../../components/ui'
import type { ChapterContent } from '../../content/schema'
import { db, type OwnCard } from '../../db'
import { cardTypeLabel, clozeBack, clozeFront } from '../../lib/cloze'
import { formatDay, toDay } from '../../lib/dates'
import { practiceCards } from '../../lib/flashcards'
import { href } from '../../router'
import { addOwnCard, deleteOwnCard, isLeech, setSuspended, updateOwnCard, type ReviewCard } from '../../store'
import { CardForm, type CardDraft } from './CardForm'
import { ConfirmButton } from './ConfirmButton'

export function cardStateLabel(card: ReviewCard, now = new Date()): string {
  const s = card.state
  if (s?.suspended) return 'Suspended'
  if (!s || s.fsrs.reps === 0) return 'New'
  if (new Date(s.fsrs.due) <= now) return 'Due now'
  const day = toDay(new Date(s.fsrs.due))
  return day === toDay(now) ? 'Due later today' : `Due ${formatDay(day)}`
}

export function CardsTab({
  bookId,
  chapterId,
  cards,
  content,
  reviewEnabled,
}: {
  bookId: string
  chapterId: string
  cards: ReviewCard[]
  content?: ChapterContent
  reviewEnabled: boolean
}) {
  const [adding, setAdding] = useState<CardDraft>()
  const quiz = (content?.quiz ?? []).filter((q) => !q.retired)
  const own = cards.filter((c) => c.source === 'own')
  const deck = cards.filter((c) => c.source === 'deck')

  return (
    <div className="cards-tab">
      <FlashcardPreview bookId={bookId} chapterId={chapterId} cards={cards} quizCount={quiz.length} />
      <Card
        title={`All cards (${cards.length})`}
        actions={
          <button className="btn small" onClick={() => setAdding({ type: 'basic', front: '', back: '' })}>
            Add card
          </button>
        }
      >
        {!reviewEnabled && <p className="muted small">These cards join your daily reviews when you mark the chapter Read, or when you add them from the header.</p>}
        {adding && (
          <CardForm
            initial={adding}
            onCancel={() => setAdding(undefined)}
            onSubmit={async (c) => {
              await addOwnCard({ bookId, chapterId, ...c })
              setAdding(undefined)
            }}
          />
        )}
      </Card>
      <Card title={`My cards (${own.length})`}>
        {own.length === 0 ? <Empty>None yet. Make them from your Q&A notes, or add one above.</Empty> : <CardList cards={own} onCopy={setAdding} />}
      </Card>
      {deck.length > 0 && (
        <Card title={`Deck cards (${deck.length})`}>
          <CardList cards={deck} onCopy={setAdding} />
        </Card>
      )}
    </div>
  )
}

/**
 * The chapter's cards as one flashcard you can flip and step through right away, like the top of a
 * Quizlet set, with the full-screen study mode one tap away.
 */
function FlashcardPreview({ bookId, chapterId, cards, quizCount }: { bookId: string; chapterId: string; cards: ReviewCard[]; quizCount: number }) {
  const deck = practiceCards(cards)
  const starred = practiceCards(cards, true).length
  const [at, setAt] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const i = Math.min(at, Math.max(0, deck.length - 1))
  const step = (by: number) => {
    setAt((i + by + deck.length) % deck.length)
    setFlipped(false)
  }
  const card = deck[i]

  return (
    <Card title="Flashcards" className="fc-preview">
      {card ? (
        <>
          <Flashcard key={card.id} compact card={card} flipped={flipped} onFlip={() => setFlipped((f) => !f)} />
          <div className="fc-browse">
            <button type="button" className="btn small" onClick={() => step(-1)} aria-label="Previous card" disabled={deck.length < 2}>
              ←
            </button>
            <span className="small muted num" aria-live="polite">
              {i + 1} / {deck.length}
            </span>
            <button type="button" className="btn small" onClick={() => step(1)} aria-label="Next card" disabled={deck.length < 2}>
              →
            </button>
          </div>
          <div className="row">
            <a className="btn primary" href={href('cards', bookId, chapterId)}>
              Study {deck.length} {deck.length === 1 ? 'card' : 'cards'}
            </a>
            {starred > 0 && (
              <a className="btn" href={href('cards', bookId, chapterId, 'starred')}>
                Starred ({starred})
              </a>
            )}
            {quizCount > 0 && (
              <a className="btn" href={href('quiz', bookId, chapterId)}>
                Quiz ({quizCount})
              </a>
            )}
          </div>
          <p className="muted small">Study mode is full screen: flip each card, sort it into Know or Still learning, then go again with the ones you're still learning.</p>
        </>
      ) : (
        <>
          <Empty>No cards to study yet. Add one below, or make them from your Q&A notes.</Empty>
          {quizCount > 0 && (
            <a className="btn" href={href('quiz', bookId, chapterId)}>
              Quiz ({quizCount})
            </a>
          )}
        </>
      )}
    </Card>
  )
}

function CardList({ cards, onCopy }: { cards: ReviewCard[]; onCopy: (c: CardDraft) => void }) {
  return (
    <ul className="card-list">
      {cards.map((c) => (
        <CardRow key={c.id} card={c} onCopy={onCopy} />
      ))}
    </ul>
  )
}

function CardRow({ card, onCopy }: { card: ReviewCard; onCopy: (c: CardDraft) => void }) {
  const [editing, setEditing] = useState(false)
  const suspended = !!card.state?.suspended
  const front = card.type === 'cloze' ? clozeFront(card.front) : card.front
  const back = card.type === 'cloze' ? [clozeBack(card.front), card.back].filter(Boolean).join('\n\n') : card.back

  if (editing)
    return (
      <li className="card-row">
        <CardForm
          initial={card}
          submitLabel="Save card"
          onCancel={() => setEditing(false)}
          onSubmit={async (c) => {
            const rec = await db.ownCards.get(card.id)
            if (rec) await updateOwnCard({ ...rec, ...c } as OwnCard)
            setEditing(false)
          }}
        />
      </li>
    )

  return (
    <li className={`card-row ${suspended ? 'suspended' : ''}`}>
      <div className="row small">
        <span className="pill dim">{cardTypeLabel(card.type)}</span>
        <span className={`pill ${suspended ? 'warn' : ''}`}>{cardStateLabel(card)}</span>
        {isLeech(card) && (
          <span className="pill warn" title="Forgotten 4+ times. Rewrite it, or re-read that part of the chapter.">
            leech
          </span>
        )}
      </div>
      <div className="card-sides">
        <Markdown text={front} className="card-side-front" />
        <Markdown text={back || '_No back._'} className="card-side-back" />
      </div>
      <div className="row">
        <button className="btn small" onClick={() => setSuspended(card, !suspended)}>
          {suspended ? 'Unsuspend' : 'Suspend'}
        </button>
        {card.source === 'own' ? (
          <>
            <button className="btn small" onClick={() => setEditing(true)}>
              Edit
            </button>
            <ConfirmButton onConfirm={() => deleteOwnCard(card.id)}>Delete</ConfirmButton>
          </>
        ) : (
          <button className="btn small" title="Copy into your own card and edit it" onClick={() => onCopy({ type: card.type, front: card.front, back: card.back })}>
            Copy to my cards
          </button>
        )}
      </div>
    </li>
  )
}
