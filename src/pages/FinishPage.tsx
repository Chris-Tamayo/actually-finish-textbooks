import { useEffect, useState } from 'react'
import { Markdown } from '../components/Markdown'
import { LogTime } from '../components/LogTime'
import { AutoText, Card } from '../components/ui'
import { chapterContent, getPack } from '../content'
import type { ChapterNotes } from '../db'
import { formatDay, toDay } from '../lib/dates'
import { minutesFor } from '../lib/pace'
import { href } from '../router'
import { chapterCards, finishChapter, getNotes, getProgress, logReading, readingSpeedFor, wordsToFinish } from '../store'
import { useLive } from '../useLive'
import { NotFound } from './Placeholder'
import { BlankPageStep, BookClosed, checkResult, patchNotes, SelfCheckStep, StepNav, Stepper, type CheckPhase } from './RecallSteps'

const STEPS = ['Recall', 'Self-check', 'Reflect', 'Finish']

/** After-reading flow (spec 5.3 "after", 6.2): recall dump, self-check, reflect, mark Read. */
export function FinishPage({ bookId, chapterId }: { bookId: string; chapterId: string }) {
  const pack = getPack(bookId)
  const ch = pack?.book.chapters.find((c) => c.id === chapterId)
  const content = chapterContent(bookId, chapterId)
  const ideas = (content?.keyIdeas ?? []).filter((k) => !k.retired)

  // Notes are read once to seed the inputs; each input then saves its own field.
  const live = useLive(async () => ({ notes: await getNotes(bookId, chapterId), progress: await getProgress(bookId, chapterId) }), [bookId, chapterId])
  const [notes, setNotes] = useState<ChapterNotes>()
  useEffect(() => {
    if (live && !notes) setNotes(live.notes)
  }, [live, notes])

  const [step, setStep] = useState(0)
  const [dump, setDump] = useState<string>()
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [phase, setPhase] = useState<CheckPhase>('hidden')
  const [reflected, setReflected] = useState(false)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  /** The last stretch of reading, captured before marking Read, so you can log how long it took. */
  const [stretch, setStretch] = useState<{ words: number; fromPlan: boolean; estimate: number }>()

  if (!pack || !ch) return <NotFound />
  if (!live || !notes) return null

  const written = dump ?? notes.recallDump
  const patch = (p: (n: ChapterNotes) => Partial<ChapterNotes>) => patchNotes(bookId, chapterId, p)
  const alreadyRead = live.progress.status === 'read'

  const finish = async () => {
    setBusy(true)
    const latest = await getNotes(bookId, chapterId)
    if (!alreadyRead) {
      const left = await wordsToFinish(bookId, chapterId)
      if (left.words > 0) setStretch({ ...left, estimate: minutesFor(left.words, (await readingSpeedFor(bookId)).wpm) })
    }
    await finishChapter({ bookId, chapterId, text: latest.recallDump, ...checkResult(ideas, ticked, phase) })
    setBusy(false)
    setDone(true)
  }

  return (
    <div className="page focus recall-flow">
      <p className="muted small">
        <a href={href('book', bookId)}>{pack.book.title}</a> · <a href={href('book', bookId, 'ch', chapterId)}>Ch {ch.number}</a>
      </p>
      <h1>
        Finish Ch {ch.number}: {ch.title}
      </h1>
      {done ? (
        <>
          {stretch && (
            <Card title="Reading time">
              <LogTime
                question={stretch.fromPlan ? "How long did today's reading take?" : 'How long did this chapter take to read, in total?'}
                estimate={stretch.estimate}
                onSave={(m) => {
                  logReading(bookId, chapterId, stretch.words, m)
                  setStretch(undefined)
                }}
                onSkip={() => setStretch(undefined)}
              />
            </Card>
          )}
          <FinishDone bookId={bookId} chapterId={chapterId} />
        </>
      ) : (
        <>
          <Stepper steps={STEPS} current={step} onPick={setStep} />
          <BookClosed />
          {step === 0 && (
            <BlankPageStep
              prompt="Close the book and write everything you remember from this chapter: ideas, terms, examples, trade-offs."
              value={notes.recallDump}
              onSave={(v) => {
                setDump(v)
                patch(() => ({ recallDump: v }))
              }}
              onNext={() => setStep(1)}
            />
          )}
          {step === 1 && (
            <SelfCheckStep
              bookId={bookId}
              chapterId={chapterId}
              ideas={ideas}
              qa={notes.qa}
              written={written}
              ticked={ticked}
              setTicked={setTicked}
              phase={phase}
              setPhase={setPhase}
              onBack={() => setStep(0)}
              onNext={() => setStep(2)}
            />
          )}
          {step === 2 && (
            <Card title="Reflect">
              <p className="muted">Short answers, from memory. Skip any you like.</p>
              <div className="field">
                <span className="field-label">3 big ideas you'd want to remember in 6 months, one sentence each</span>
                {[0, 1, 2].map((i) => (
                  <AutoText
                    key={i}
                    rows={2}
                    value={notes.bigIdeas[i]}
                    placeholder={`Big idea ${i + 1}`}
                    onSave={(v) => {
                      setReflected(true)
                      patch((n) => {
                        const bigIdeas = [...n.bigIdeas] as ChapterNotes['bigIdeas']
                        bigIdeas[i] = v
                        return { bigIdeas }
                      })
                    }}
                  />
                ))}
              </div>
              <label className="field">
                <span className="field-label">Connect: how does this relate to an earlier chapter, or a system you've worked on?</span>
                <AutoText rows={3} value={notes.connect} onSave={(v) => (setReflected(true), patch(() => ({ connect: v })))} />
              </label>
              <label className="field">
                <span className="field-label">Confusing: what's still unclear? It comes back on this chapter's next recall check.</span>
                <AutoText rows={3} value={notes.confusing} onSave={(v) => (setReflected(true), patch(() => ({ confusing: v })))} />
              </label>
              <StepNav
                onBack={() => setStep(1)}
                onNext={() => setStep(3)}
                skip={!reflected && !notes.bigIdeas.some((b) => b.trim()) && !notes.connect.trim() && !notes.confusing.trim()}
              />
            </Card>
          )}
          {step === 3 && (
            <Card title="Finish">
              {content?.summary && (
                <details className="summary-compare">
                  <summary>Compare with the chapter summary</summary>
                  <Markdown text={content.summary} />
                </details>
              )}
              {alreadyRead ? (
                <p className="muted">
                  This chapter is already Read{live.progress.readAt ? ` (since ${formatDay(toDay(live.progress.readAt))})` : ''}. Saving records this recall
                  attempt without changing its schedule.
                </p>
              ) : (
                <p className="muted">Marking it Read adds its cards to your reviews and schedules a recall check for tomorrow.</p>
              )}
              <div className="row step-nav">
                <button type="button" className="btn ghost step-back" onClick={() => setStep(2)}>
                  Back
                </button>
                <button type="button" className="btn primary" disabled={busy} onClick={finish}>
                  {alreadyRead ? 'Save' : 'Mark as Read'}
                </button>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  )
}

function FinishDone({ bookId, chapterId }: { bookId: string; chapterId: string }) {
  const data = useLive(async () => ({ progress: await getProgress(bookId, chapterId), cards: (await chapterCards(bookId, chapterId)).length }), [bookId, chapterId])
  if (!data) return null
  const { progress, cards } = data
  return (
    <Card title="Chapter read">
      <ul className="done-list">
        <li>
          {cards ? `${cards} card${cards === 1 ? '' : 's'} from this chapter are in your reviews.` : 'This chapter has no cards yet. Make some from your Q&A notes.'}
        </li>
        {progress.nextRecallDue && <li>Next recall check: {formatDay(progress.nextRecallDue)}. It will show up on Today.</li>}
      </ul>
      <div className="row">
        <a className="btn primary" href={href()}>
          Back to Today
        </a>
        <a className="btn" href={href('book', bookId, 'ch', chapterId)}>
          Chapter notes
        </a>
        <a className="btn" href={href('review')}>
          Review cards
        </a>
      </div>
    </Card>
  )
}
