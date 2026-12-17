import { cardSides } from '../lib/cloze'
import type { CardType } from '../db'
import { Markdown } from './Markdown'

/** One card: the front, and the back once revealed. Code and compare cards are markdown with highlighted code. */
export function CardFace({ card, revealed }: { card: { type: CardType; front: string; back: string }; revealed: boolean }) {
  const sides = cardSides(card)
  if (card.type === 'cloze' && revealed) {
    // The back of a cloze card is the full sentence with the answer shown, so it replaces the front.
    return (
      <div className={`card-face ${card.type}`}>
        <Markdown text={sides.back} className="card-face-back" />
      </div>
    )
  }
  return (
    <div className={`card-face ${card.type}`}>
      <Markdown text={sides.front} className="card-face-front" />
      {revealed && (
        <>
          <hr className="card-face-rule" />
          <Markdown text={sides.back} className="card-face-back" />
        </>
      )}
    </div>
  )
}
