import { useState } from 'react'
import type { PlanDay } from '../db'
import { finishDay } from '../store'

/**
 * Asks how long a stretch of reading took, in minutes. Optional: "Skip" carries on without a time.
 * The answer tunes the reading plan's time estimates.
 */
export function LogTime({
  question = 'How long did you read?',
  estimate,
  busy,
  onSave,
  onSkip,
  onCancel,
}: {
  question?: string
  /** The plan's guess, shown as a placeholder (not prefilled, so a hurried Save doesn't log the guess). */
  estimate?: number
  busy?: boolean
  onSave: (minutes: number) => void
  onSkip: () => void
  onCancel?: () => void
}) {
  const [value, setValue] = useState('')
  const minutes = Number(value)
  const ok = value.trim() !== '' && Number.isFinite(minutes) && minutes > 0
  return (
    <form
      className="log-time"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) onSave(minutes)
      }}
    >
      <label className="row log-time-field">
        <span className="small">{question}</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={300}
          step={1}
          autoFocus
          aria-label="Minutes"
          placeholder={estimate ? String(estimate) : undefined}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <span className="small">min</span>
      </label>
      <div className="row">
        <button type="submit" className="btn small primary" disabled={!ok || busy}>
          Save
        </button>
        <button type="button" className="btn small" disabled={busy} onClick={onSkip}>
          Skip
        </button>
        {onCancel && (
          <button type="button" className="btn small ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      <p className="muted small log-time-hint">Optional. It makes the plan's time estimates match your pace.</p>
    </form>
  )
}

/**
 * "Done for today" for a plan day that doesn't end its chapter: ticks the day off, after asking how
 * long the reading took (optional).
 */
export function DoneForToday({ bookId, day, estimate, className = 'btn' }: { bookId: string; day: PlanDay; estimate?: number; className?: string }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const done = async (minutes?: number) => {
    setBusy(true)
    await finishDay(bookId, day, minutes)
    setBusy(false)
    setAsking(false)
  }
  if (!asking)
    return (
      <button type="button" className={className} onClick={() => setAsking(true)}>
        Done for today
      </button>
    )
  return <LogTime estimate={estimate} busy={busy} onSave={done} onSkip={() => done()} onCancel={() => setAsking(false)} />
}
