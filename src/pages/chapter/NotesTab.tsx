import { useState } from 'react'
import { AutoText, Card, MdEditor } from '../../components/ui'
import type { ChapterContent } from '../../content/schema'
import { uid, type ChapterNotes, type QA } from '../../db'
import * as N from '../../lib/notes'
import { href } from '../../router'
import { similarCards } from '../../lib/similar'
import { addOwnCard, updateNotes, type ReviewCard } from '../../store'
import { Markdown } from '../../components/Markdown'
import { CardForm } from './CardForm'
import { ConfirmButton } from './ConfirmButton'

type Update = (change: (n: ChapterNotes) => ChapterNotes) => Promise<unknown>

/** Answers longer than this get a nudge to split (spec 6.2: Q&A answers are kept short). */
const SHORT_ANSWER = 280

/** The directed notes page for one chapter, in the order of spec 6.2. Every section autosaves. */
export function NotesTab({ bookId, chapterId, notes, content, cards }: { bookId: string; chapterId: string; notes: ChapterNotes; content?: ChapterContent; cards: ReviewCard[] }) {
  const up: Update = (change) => updateNotes(bookId, chapterId, change)
  const pre = content?.preReadingQuestions ?? []

  return (
    <div className="notes">
      <Card title="Questions">
        <p className="muted small">
          Before you read, take two or three minutes to skim the chapter: its headings, the intro and the summary at the end. Don't read it yet. Then, if you like, jot one or two questions you want it to
          answer. This step is optional, but a question in mind gives your reading a purpose.
        </p>
        {pre.length > 0 && <p className="label">Questions to keep in mind</p>}
        {pre.length > 0 && (
          <ul className="pre-questions">
            {pre.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        )}
        <MdEditor value={notes.questions} rows={2} placeholder="Your own questions…" onSave={(v) => up((n) => ({ ...n, questions: v }))} />
      </Card>

      <QASection bookId={bookId} chapterId={chapterId} qa={notes.qa} up={up} cards={cards} />

      <Card title="After reading">
        <p className="muted small">
          Write these with the book closed. The <a href={href('finish', bookId, chapterId)}>finish flow</a> walks you through them with a timer; you can also edit them here.
        </p>
        <Field label="Recall dump" hint="Everything you remember, no peeking.">
          <MdEditor value={notes.recallDump} rows={5} onSave={(v) => up((n) => ({ ...n, recallDump: v }))} />
        </Field>
        <Field label="3 big ideas" hint="The ideas you'd want in six months, one sentence each.">
          {[0, 1, 2].map((i) => (
            <AutoText
              key={i}
              rows={1}
              value={notes.bigIdeas[i] ?? ''}
              placeholder={`Idea ${i + 1}`}
              onSave={(v) =>
                up((n) => {
                  const ideas = [...n.bigIdeas] as ChapterNotes['bigIdeas']
                  ideas[i] = v
                  return { ...n, bigIdeas: ideas }
                })
              }
            />
          ))}
        </Field>
        <Field label="Connect" hint="How does this relate to an earlier chapter, or to a system you've worked on?">
          <MdEditor value={notes.connect} rows={3} onSave={(v) => up((n) => ({ ...n, connect: v }))} />
        </Field>
        <Field label="Confusing" hint="What's still unclear? It comes back on this chapter's next recall check.">
          <MdEditor value={notes.confusing} rows={2} onSave={(v) => up((n) => ({ ...n, confusing: v }))} />
        </Field>
      </Card>

      <CompareSection table={notes.compare} up={up} authored={(content?.compareTables ?? []).length} bookId={bookId} chapterId={chapterId} />

      <Card title="Scratch">
        <MdEditor value={notes.scratch} rows={4} placeholder="Anything else. Markdown and code blocks work." onSave={(v) => up((n) => ({ ...n, scratch: v }))} />
      </Card>
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <h3>{label}</h3>
      <p className="muted small">{hint}</p>
      {children}
    </div>
  )
}

function QASection({ bookId, chapterId, qa, up, cards }: { bookId: string; chapterId: string; qa: QA[]; up: Update; cards: ReviewCard[] }) {
  const [focusId, setFocusId] = useState<string>()
  const add = async () => {
    const id = uid()
    setFocusId(id)
    await up((n) => ({ ...n, qa: [...n.qa, { id, q: '', a: '' }] }))
  }
  return (
    <Card title="Q&A notes" actions={<button className="btn small" onClick={add}>Add Q&A</button>}>
      <p className="muted small">While reading: write a question, then a short answer in your own words. Each pair is one tap from a card.</p>
      {qa.length === 0 && <p className="empty">No Q&A notes yet.</p>}
      <ol className="qa-list">
        {qa.map((item, i) => (
          <QAItem key={item.id} bookId={bookId} chapterId={chapterId} item={item} index={i} count={qa.length} up={up} autoFocus={item.id === focusId} cards={cards} />
        ))}
      </ol>
      {qa.length > 0 && (
        <button className="btn small" onClick={add}>
          Add Q&A
        </button>
      )}
    </Card>
  )
}

function QAItem({
  bookId,
  chapterId,
  item,
  index,
  count,
  up,
  autoFocus,
  cards,
}: {
  bookId: string
  chapterId: string
  item: QA
  index: number
  count: number
  up: Update
  autoFocus: boolean
  cards: ReviewCard[]
}) {
  // Make card first shows up to 3 similar cards already in this chapter, if any; then the card form.
  const [making, setMaking] = useState<false | 'similar' | 'form'>(false)
  const [similar, setSimilar] = useState<ReviewCard[]>([])
  const startMaking = () => {
    const hits = similarCards(item, cards)
    setSimilar(hits)
    setMaking(hits.length ? 'similar' : 'form')
  }
  return (
    <li className="qa-item">
      <AutoText rows={1} value={item.q} placeholder="Question" autoFocus={autoFocus} className="qa-q" onSave={(v) => up((n) => N.patchQA(n, item.id, { q: v }))} />
      <MdEditor value={item.a} rows={2} placeholder="Short answer (markdown, code allowed)" onSave={(v) => up((n) => N.patchQA(n, item.id, { a: v }))} />
      {item.a.length > SHORT_ANSWER && <p className="small warn-text">Long answer. Could this be two pairs?</p>}
      <div className="row">
        {item.cardId ? (
          <a className="pill good" href={href('book', bookId, 'ch', chapterId, 'cards')}>
            Has a card
          </a>
        ) : (
          <button className="btn small" disabled={!item.q.trim() || !item.a.trim()} onClick={startMaking} title={!item.q.trim() || !item.a.trim() ? 'Write a question and an answer first' : undefined}>
            Make card
          </button>
        )}
        <span className="spacer" />
        <button className="btn small" aria-label="Move up" disabled={index === 0} onClick={() => up((n) => N.moveQA(n, item.id, -1))}>
          ↑
        </button>
        <button className="btn small" aria-label="Move down" disabled={index === count - 1} onClick={() => up((n) => N.moveQA(n, item.id, 1))}>
          ↓
        </button>
        <ConfirmButton onConfirm={() => up((n) => N.removeQA(n, item.id))}>Delete</ConfirmButton>
      </div>
      {making === 'similar' && (
        <div className="similar-cards" role="group" aria-label="Similar cards in this chapter">
          <p className="small">
            <strong>
              {similar.length === 1 ? 'This chapter already has a card like this.' : `This chapter already has ${similar.length} cards like this.`}
            </strong>{' '}
            Use one instead of adding a near-duplicate?
          </p>
          <ul className="similar-list">
            {similar.map((c) => (
              <li key={c.id}>
                <div className="similar-text">
                  <Markdown text={c.front} />
                  {c.back && <Markdown text={c.back} className="muted small" />}
                </div>
                <button
                  type="button"
                  className="btn small"
                  onClick={async () => {
                    await up((n) => N.patchQA(n, item.id, { cardId: c.id }))
                    setMaking(false)
                  }}
                >
                  Use existing
                </button>
              </li>
            ))}
          </ul>
          <div className="row">
            <button type="button" className="btn small" onClick={() => setMaking('form')}>
              Create anyway
            </button>
            <button type="button" className="btn ghost small" onClick={() => setMaking(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {making === 'form' && (
        <CardForm
          initial={N.cardFromQA(item)}
          onCancel={() => setMaking(false)}
          onSubmit={async (c) => {
            const card = await addOwnCard({ bookId, chapterId, ...c })
            await up((n) => N.patchQA(n, item.id, { cardId: card.id }))
            setMaking(false)
          }}
        />
      )}
    </li>
  )
}

function CompareSection({ table, up, authored, bookId, chapterId }: { table?: ChapterNotes['compare']; up: Update; authored: number; bookId: string; chapterId: string }) {
  const authoredNote =
    authored > 0 ? (
      <p className="muted small">
        The <a href={href('book', bookId, 'ch', chapterId, 'study')}>Study tab</a> has {authored === 1 ? 'a compare table' : `${authored} compare tables`} for this chapter. Try building yours from memory first, then check
        against it.
      </p>
    ) : null
  const edit = (f: (t: NonNullable<ChapterNotes['compare']>) => NonNullable<ChapterNotes['compare']>) =>
    up((n) => ({ ...n, compare: f(n.compare ?? N.emptyCompare()) }))
  if (!table)
    return (
      <Card title="Compare table" actions={<button className="btn small" onClick={() => up((n) => ({ ...n, compare: N.emptyCompare() }))}>Add table</button>}>
        <p className="muted small">
          Optional. For trade-off chapters: rows are options (B-tree, LSM-tree), columns are criteria (writes, reads, space). Filling one in your own words is good practice for telling the options apart.
        </p>
        {authoredNote}
      </Card>
    )
  return (
    <Card
      title="Compare table"
      actions={
        <ConfirmButton confirmLabel="Remove table?" onConfirm={() => up((n) => ({ ...n, compare: undefined }))}>
          Remove
        </ConfirmButton>
      }
    >
      {authoredNote}
      <div className="compare-scroll">
        <table className="compare">
          <thead>
            <tr>
              <th />
              {table.columns.map((c, ci) => (
                <th key={ci}>
                  <AutoText rows={1} value={c} placeholder="Criterion" onSave={(v) => edit((t) => N.setColumn(t, ci, v))} />
                  <button className="link small" onClick={() => edit((t) => N.removeColumn(t, ci))} aria-label="Remove column">
                    remove
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, ri) => (
              <tr key={ri}>
                <th>
                  <AutoText rows={1} value={r.label} placeholder="Option" onSave={(v) => edit((t) => N.setRowLabel(t, ri, v))} />
                  <button className="link small" onClick={() => edit((t) => N.removeRow(t, ri))} aria-label="Remove row">
                    remove
                  </button>
                </th>
                {table.columns.map((_, ci) => (
                  <td key={ci}>
                    <AutoText rows={1} value={r.cells[ci] ?? ''} onSave={(v) => edit((t) => N.setCell(t, ri, ci, v))} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row">
        <button className="btn small" onClick={() => edit(N.addRow)}>
          Add row
        </button>
        <button className="btn small" onClick={() => edit(N.addColumn)}>
          Add column
        </button>
      </div>
    </Card>
  )
}
