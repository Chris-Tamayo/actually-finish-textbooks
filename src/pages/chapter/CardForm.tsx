import { useState } from 'react'
import { Markdown } from '../../components/Markdown'
import { clozeBack, clozeFront } from '../../lib/cloze'
import type { CardType } from '../../db'

export interface CardDraft {
  type: CardType
  front: string
  back: string
}

const TYPES: { value: CardType; label: string }[] = [
  { value: 'basic', label: 'Basic' },
  { value: 'cloze', label: 'Cloze' },
  { value: 'code', label: 'Code' },
  { value: 'compare', label: 'Compare' },
]

/** Small card editor used by "Make card" on a Q&A pair and by the Cards tab. Saves only on submit. */
export function CardForm({
  initial,
  submitLabel = 'Add card',
  onSubmit,
  onCancel,
}: {
  initial: CardDraft
  submitLabel?: string
  onSubmit: (c: CardDraft) => void | Promise<unknown>
  onCancel: () => void
}) {
  const [c, setC] = useState(initial)
  const [busy, setBusy] = useState(false)
  const valid = c.front.trim().length > 0 && (c.type === 'cloze' || c.back.trim().length > 0)
  return (
    <form
      className="card-form"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!valid || busy) return
        setBusy(true)
        try {
          await onSubmit({ ...c, front: c.front.trim(), back: c.back.trim() })
        } finally {
          setBusy(false)
        }
      }}
    >
      <label className="field">
        <span className="small muted">Type</span>
        <select value={c.type} onChange={(e) => setC({ ...c, type: e.target.value as CardType })}>
          {TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="small muted">Front{c.type === 'cloze' ? ' (wrap the hidden part like {{c1::this}})' : ''}</span>
        <textarea rows={2} value={c.front} autoFocus onChange={(e) => setC({ ...c, front: e.target.value })} />
      </label>
      <label className="field">
        <span className="small muted">Back{c.type === 'cloze' ? ' (optional context)' : ''}</span>
        <textarea rows={3} value={c.back} onChange={(e) => setC({ ...c, back: e.target.value })} />
      </label>
      {c.type === 'cloze' && c.front && (
        <div className="small">
          <span className="muted">Preview: </span>
          <Markdown text={clozeFront(c.front)} /> <Markdown text={clozeBack(c.front)} className="muted" />
        </div>
      )}
      <div className="row">
        <button type="submit" className="btn primary small" disabled={!valid || busy}>
          {submitLabel}
        </button>
        <button type="button" className="btn small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
