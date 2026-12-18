import { useState } from 'react'
import type { Enrollment } from '../db'
import { bookActions, SHELF_LABEL, shelfOf } from '../lib/library'
import { enroll, pauseBook, removeWant, resetBook, resumeBook, wantToRead } from '../store'

/**
 * The book page's library controls: where the book sits (Reading, On hold, Want to read, Finished)
 * and what can be done with it. Reset asks once, inline, before clearing anything.
 */
export function BookStatus({ bookId, entry, readCount, chapterCount }: { bookId: string; entry?: Enrollment; readCount: number; chapterCount: number }) {
  const [confirmReset, setConfirmReset] = useState(false)
  const shelf = entry ? shelfOf(entry, readCount, chapterCount) : undefined
  const actions = bookActions(shelf)
  return (
    <div className="book-status">
      <div className="row">
        {shelf && <span className={`pill ${shelf === 'finished' ? 'good' : shelf === 'paused' || shelf === 'want' ? 'dim' : ''}`}>{SHELF_LABEL[shelf]}</span>}
        {actions.includes('start') && (
          <button type="button" className="btn primary small" onClick={() => enroll(bookId)}>
            Start this book
          </button>
        )}
        {actions.includes('want') && (
          <button type="button" className="btn small" onClick={() => wantToRead(bookId)}>
            Want to read
          </button>
        )}
        {actions.includes('remove') && (
          <button type="button" className="btn ghost small" onClick={() => removeWant(bookId)}>
            Remove from Want to read
          </button>
        )}
        {actions.includes('resume') && (
          <button type="button" className="btn primary small" onClick={() => resumeBook(bookId)}>
            Resume
          </button>
        )}
        {actions.includes('pause') && (
          <button type="button" className="btn small" onClick={() => pauseBook(bookId)} title="Stop reading for now. Progress, notes and cards are kept.">
            Put on hold
          </button>
        )}
        {actions.includes('reset') && !confirmReset && (
          <button type="button" className="btn ghost small" onClick={() => setConfirmReset(true)}>
            {shelf === 'finished' ? 'Read again' : 'Reset progress'}
          </button>
        )}
      </div>
      {shelf === 'paused' && (
        <p className="small muted">On hold. Today won't assign reading from this book, and its plan waits for you. Cards from chapters you've read stay in your reviews so you keep what you learned.</p>
      )}
      {confirmReset && (
        <div className="book-reset" role="group" aria-label="Reset progress">
          <p className="small">
            <strong>Start this book over?</strong> This clears chapter checkmarks, recall checks, card scheduling and the reading plan. Your notes and your own cards stay.
          </p>
          <div className="row">
            <button type="button" className="btn ghost small" onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn small danger"
              onClick={async () => {
                await resetBook(bookId)
                setConfirmReset(false)
              }}
            >
              Reset progress
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
