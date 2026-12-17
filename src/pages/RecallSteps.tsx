import { useState, type ReactNode } from 'react'
import { Markdown } from '../components/Markdown'
import { AutoText, Card, Empty, Timer } from '../components/ui'
import type { ChapterNotes, QA } from '../db'
import { addOwnCard, getNotes, saveNotes } from '../store'
import './RecallFlow.css'

/**
 * Pieces shared by the after-reading flow and recall checks (spec 5.3, 5.5):
 * a stepper, the blank-page recall step, and the self-check against key ideas.
 * Styling is kept to a few class names so it can be restyled later.
 */

export function Stepper({ steps, current, onPick }: { steps: string[]; current: number; onPick: (i: number) => void }) {
  return (
    <nav className="stepper" aria-label="Steps">
      <p className="small muted stepper-caption">
        <span className="num">
          Step {current + 1} of {steps.length}
        </span>{' '}
        · <span className="stepper-name">{steps[current]}</span>
      </p>
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={s} className={i <= current ? 'done' : ''}>
            <button type="button" onClick={() => onPick(i)} aria-current={i === current ? 'step' : undefined} aria-label={`Step ${i + 1}: ${s}`} title={s} />
          </li>
        ))}
      </ol>
    </nav>
  )
}

/** Next button that reads "Skip" when nothing was done in the step. Every step is skippable (spec 6.2). */
export function StepNav({ onNext, onBack, nextLabel = 'Next', skip }: { onNext: () => void; onBack?: () => void; nextLabel?: string; skip?: boolean }) {
  return (
    <div className="row step-nav">
      {onBack && (
        <button type="button" className="btn ghost step-back" onClick={onBack}>
          Back
        </button>
      )}
      <button type="button" className={skip ? 'btn ghost' : 'btn primary'} onClick={onNext}>
        {skip ? 'Skip' : nextLabel}
      </button>
    </div>
  )
}

export function BookClosed() {
  return <p className="book-closed muted small">Book closed. Everything here comes from memory, then you check.</p>
}

/** Step: write everything you remember, with a 5 minute timer. */
export function BlankPageStep({
  title = 'Recall dump',
  prompt,
  value,
  onSave,
  onNext,
  onBack,
}: {
  title?: string
  prompt: ReactNode
  value: string
  onSave: (v: string) => void
  onNext: () => void
  onBack?: () => void
}) {
  const [text, setText] = useState(value)
  return (
    <Card title={title}>
      <div className="muted">{prompt}</div>
      <Timer minutes={5} />
      <AutoText
        className="recall-text"
        value={value}
        rows={12}
        autoFocus
        placeholder="Write everything you remember. Fragments and lists are fine."
        onSave={(v) => {
          setText(v)
          onSave(v)
        }}
      />
      <StepNav onNext={onNext} onBack={onBack} skip={!text.trim() && !value.trim()} />
    </Card>
  )
}

export interface KeyIdea {
  id: string
  text: string
}

export type CheckPhase = 'hidden' | 'ticking' | 'done'

/** The result of a self-check, for `saveAttempt`. Unchecked (skipped) means nothing hit and nothing missed. */
export function checkResult(ideas: KeyIdea[], ticked: Set<string>, phase: CheckPhase) {
  if (phase === 'hidden') return { hit: [], missed: [] }
  return { hit: ideas.filter((k) => ticked.has(k.id)).map((k) => k.id), missed: ideas.filter((k) => !ticked.has(k.id)).map((k) => k.id) }
}

/**
 * Step: reveal key ideas and tick the ones covered. Without key ideas (outline-only chapter),
 * compare against the user's own Q&A notes instead, with no ticks.
 */
export function SelfCheckStep({
  bookId,
  chapterId,
  ideas,
  qa,
  written,
  ticked,
  setTicked,
  phase,
  setPhase,
  onNext,
  onBack,
  makeCards = true,
  itemName = 'key ideas',
}: {
  bookId: string
  chapterId?: string
  ideas: KeyIdea[]
  qa?: QA[]
  written: string
  ticked: Set<string>
  setTicked: (s: Set<string>) => void
  phase: CheckPhase
  setPhase: (p: CheckPhase) => void
  onNext: () => void
  onBack?: () => void
  makeCards?: boolean
  itemName?: string
}) {
  const what = written.trim() ? (
    <details className="what-you-wrote" open>
      <summary>What you wrote</summary>
      <Markdown text={written} />
    </details>
  ) : (
    <p className="muted small">You didn't write anything in the blank page. That's fine; see what comes back as you read these.</p>
  )

  if (!ideas.length) {
    return (
      <Card title="Self-check">
        {what}
        {qa?.length ? (
          <>
            <p className="muted">This chapter has no authored key ideas yet. Compare what you wrote with your Q&A notes.</p>
            <ul className="qa-compare">
              {qa.map((p) => (
                <li key={p.id}>
                  <Markdown text={p.q} className="qa-q" />
                  <Markdown text={p.a} className="qa-a" />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <Empty>No key ideas or Q&A notes to compare against. Note anything you know you missed under Confusing.</Empty>
        )}
        <StepNav onNext={onNext} onBack={onBack} />
      </Card>
    )
  }

  const toggle = (id: string) => {
    const next = new Set(ticked)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setTicked(next)
  }
  const missed = ideas.filter((k) => !ticked.has(k.id))

  return (
    <Card title="Self-check">
      {what}
      {phase === 'hidden' && (
        <>
          <p className="muted">
            When you're done writing, reveal the {ideas.length} {itemName} and tick each one you covered, even loosely.
          </p>
          <div className="row step-nav">
            {onBack && (
              <button type="button" className="btn ghost step-back" onClick={onBack}>
                Back
              </button>
            )}
            <button type="button" className="btn ghost" onClick={onNext}>
              Skip
            </button>
            <button type="button" className="btn primary" onClick={() => setPhase('ticking')}>
              Reveal {itemName}
            </button>
          </div>
        </>
      )}
      {phase === 'ticking' && (
        <>
          <ul className="check-list">
            {ideas.map((k) => (
              <li key={k.id}>
                <label className="idea-check">
                  <input type="checkbox" checked={ticked.has(k.id)} onChange={() => toggle(k.id)} />
                  <Markdown text={k.text} />
                </label>
              </li>
            ))}
          </ul>
          <div className="row step-nav">
            <button type="button" className="btn primary" onClick={() => setPhase('done')}>
              Done checking
            </button>
          </div>
        </>
      )}
      {phase === 'done' && (
        <>
          <p>
            <strong>
              You covered {ideas.length - missed.length} of {ideas.length}.
            </strong>{' '}
            {missed.length ? (chapterId ? 'Cards for the ones you missed will come up sooner in review.' : '') : 'Nice.'}
          </p>
          {missed.length > 0 && (
            <ul className="missed-list">
              {missed.map((k) => (
                <li key={k.id} className="idea-check missed">
                  <Markdown text={k.text} />
                  {makeCards && chapterId && <MakeCard bookId={bookId} chapterId={chapterId} back={k.text} />}
                </li>
              ))}
            </ul>
          )}
          <div className="row step-nav">
            <button type="button" className="btn ghost step-back" onClick={() => setPhase('ticking')}>
              Change ticks
            </button>
            <button type="button" className="btn primary" onClick={onNext}>
              Next
            </button>
          </div>
        </>
      )}
    </Card>
  )
}

/** Turn a missed key idea into an own card. The user writes the question (generation effect). */
export function MakeCard({ bookId, chapterId, back }: { bookId: string; chapterId: string; back: string }) {
  const [open, setOpen] = useState(false)
  const [front, setFront] = useState('')
  const [answer, setAnswer] = useState(back)
  const [added, setAdded] = useState(false)
  if (added) return <span className="pill good">Card added</span>
  if (!open)
    return (
      <button type="button" className="btn small" onClick={() => setOpen(true)}>
        Make card
      </button>
    )
  return (
    <form
      className="make-card"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!front.trim()) return
        await addOwnCard({ bookId, chapterId, type: 'basic', front: front.trim(), back: answer.trim(), tags: ['missed-key-idea'] })
        setAdded(true)
      }}
    >
      <label>
        <span className="small muted">Question (in your words)</span>
        <input type="text" value={front} autoFocus onChange={(e) => setFront(e.target.value)} placeholder="What question does this idea answer?" />
      </label>
      <label>
        <span className="small muted">Answer</span>
        <textarea rows={3} value={answer} onChange={(e) => setAnswer(e.target.value)} />
      </label>
      <div className="row">
        <button type="submit" className="btn small primary" disabled={!front.trim()}>
          Add card
        </button>
        <button type="button" className="btn small" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  )
}

/** Read the latest notes and write one change, so fields saved by separate inputs never clobber each other. */
export async function patchNotes(bookId: string, chapterId: string, patch: (n: ChapterNotes) => Partial<ChapterNotes>) {
  const n = await getNotes(bookId, chapterId)
  await saveNotes({ ...n, ...patch(n) })
}
