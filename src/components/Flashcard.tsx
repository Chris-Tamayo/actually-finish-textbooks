import { useRef, useState, type ReactNode } from 'react'
import type { CardType } from '../db'
import { CardFace } from './CardFace'
import './Flashcard.css'

const SWIPE_PX = 80

/**
 * A flashcard that flips over when tapped, like Quizlet's: the front, then the back (question and answer).
 * When `onSwipe` is given, a touch swipe right or left reports 'right' or 'left' once the card is flipped.
 * Both faces stay in the layout so the card keeps one height; the hidden face is inert.
 */
export function Flashcard({
  compact,
  card,
  flipped,
  onFlip,
  onSwipe,
  corner,
  footer,
}: {
  card: { type: CardType; front: string; back: string }
  flipped: boolean
  onFlip: () => void
  onSwipe?: (dir: 'left' | 'right') => void
  /** Controls pinned to the card's top right (a star toggle). */
  corner?: ReactNode
  /** A line under the card's text, on both faces. */
  footer?: ReactNode
  /** A shorter card, for showing inside a page rather than on a focus screen. */
  compact?: boolean
}) {
  const [dx, setDx] = useState(0)
  const drag = useRef<{ x: number; y: number; id: number; horizontal?: boolean }>(undefined)
  /** Set when a pointer gesture dragged the card, so the click that ends it doesn't flip it too. */
  const dragged = useRef(false)
  const swipeable = !!onSwipe && flipped
  const flip = () => {
    if (dragged.current) return
    onFlip()
  }
  const lean = dx > SWIPE_PX ? 'to-right' : dx < -SWIPE_PX ? 'to-left' : ''

  return (
    <div
      className={`fc ${compact ? 'compact' : ''} ${lean}`}
      style={dx ? { transform: `translateX(${dx}px) rotate(${dx / 40}deg)`, transition: 'none' } : undefined}
      onPointerDown={(e) => {
        dragged.current = false
        if (!swipeable || e.pointerType === 'mouse') return
        drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        const mx = e.clientX - d.x
        const my = e.clientY - d.y
        if (d.horizontal === undefined && Math.hypot(mx, my) > 10) d.horizontal = Math.abs(mx) > Math.abs(my)
        if (d.horizontal) {
          dragged.current = true
          setDx(mx)
        }
      }}
      onPointerUp={() => {
        const moved = dx
        drag.current = undefined
        setDx(0)
        if (moved > SWIPE_PX) onSwipe?.('right')
        else if (moved < -SWIPE_PX) onSwipe?.('left')
      }}
      onPointerCancel={() => {
        drag.current = undefined
        setDx(0)
      }}
    >
      <div className={`fc-inner ${flipped ? 'flipped' : ''}`}>
        <Face side="front" hidden={flipped} label="Question" onFlip={flip}>
          <CardFace card={card} revealed={false} />
          {footer}
        </Face>
        <Face side="back" hidden={!flipped} label="Answer" onFlip={flip}>
          <CardFace card={card} revealed />
          {footer}
        </Face>
      </div>
      {corner && <div className="fc-corner">{corner}</div>}
    </div>
  )
}

/**
 * One side of the card. Card text is markdown (paragraphs, code blocks, tables), which a <button>
 * can't hold, so the face is a focusable div with the button role, flipped by click, Enter or Space.
 */
function Face({ side, hidden, label, onFlip, children }: { side: 'front' | 'back'; hidden: boolean; label: string; onFlip: () => void; children: ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={hidden ? -1 : 0}
      className={`fc-face fc-${side}`}
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('a')) return
        onFlip()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        e.stopPropagation()
        onFlip()
      }}
    >
      <span className="fc-side label">{label}</span>
      {children}
    </div>
  )
}
