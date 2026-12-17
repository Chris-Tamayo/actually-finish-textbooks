import { useEffect, useState } from 'react'
import { Markdown } from '../components/Markdown'
import { AutoText, Card, Empty } from '../components/ui'
import { chapterContent, getPack } from '../content'
import { alive, db, getMeta, setMeta } from '../db'
import { formatDay, toDay } from '../lib/dates'
import { stageLabel } from '../lib/recall'
import { href } from '../router'
import { getNotes, getProgress, saveAttempt } from '../store'
import { useLive } from '../useLive'
import { NotFound } from './Placeholder'
import { BlankPageStep, BookClosed, checkResult, patchNotes, SelfCheckStep, StepNav, Stepper, type CheckPhase } from './RecallSteps'

/** The blank page is kept as a local draft (not synced) so a reload doesn't lose it. Cleared when the check is saved. */
const draftKey = (id: string) => `draft:recall:${id}`

function useDraft(id: string) {
  const [draft, setDraft] = useState<string>()
  useEffect(() => {
    let on = true
    setDraft(undefined)
    getMeta(draftKey(id), '').then((v) => on && setDraft(v))
    return () => void (on = false)
  }, [id])
  const save = (v: string) => {
    setDraft(v)
    void setMeta(draftKey(id), v)
  }
  const clear = () => setMeta(draftKey(id), '')
  return { draft, save, clear }
}

/** Routes `#/recall/:bookId/:chapterId` (chapter check) and `#/recall/:bookId/s/:synthesisId` (synthesis review). */
export function RecallPage({ bookId, chapterId, synthesisId }: { bookId: string; chapterId?: string; synthesisId?: string }) {
  if (synthesisId) return <SynthesisReview bookId={bookId} synthesisId={synthesisId} />
  if (chapterId) return <ChapterCheck bookId={bookId} chapterId={chapterId} />
  return <NotFound />
}

/** Chapter recall check (spec 5.5, 6.3 layer 2): blank page, self-check, last time's Confusing note. */
function ChapterCheck({ bookId, chapterId }: { bookId: string; chapterId: string }) {
  const pack = getPack(bookId)
  const ch = pack?.book.chapters.find((c) => c.id === chapterId)
  const content = chapterContent(bookId, chapterId)
  const ideas = (content?.keyIdeas ?? []).filter((k) => !k.retired)
  const live = useLive(async () => ({ notes: await getNotes(bookId, chapterId), progress: await getProgress(bookId, chapterId) }), [bookId, chapterId])
  const { draft, save, clear } = useDraft(`${bookId}/${chapterId}`)

  const [started, setStarted] = useState(false)
  const [step, setStep] = useState(0)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [phase, setPhase] = useState<CheckPhase>('hidden')
  const [confusing, setConfusing] = useState<string>()
  const [done, setDone] = useState<{ stage: number; nextDue?: string }>()
  const [busy, setBusy] = useState(false)

  if (!pack || !ch) return <NotFound />
  if (!live || draft === undefined) return null
  const { progress, notes } = live
  const lastConfusing = confusing ?? notes.confusing

  const header = (
    <>
      <p className="muted small">
        <a href={href('book', bookId)}>{pack.book.title}</a> · <a href={href('book', bookId, 'ch', chapterId)}>Ch {ch.number}</a>
      </p>
      <h1>
        Recall check: Ch {ch.number}, {ch.title}
      </h1>
    </>
  )

  if (done) {
    return (
      <div className="page focus recall-flow">
        {header}
        <Card title="Check done">
          <ul className="done-list">
            <li>
              This chapter is now <strong>{stageLabel(done.stage, content?.weight)}</strong>.
            </li>
            <li>{done.nextDue ? `Next check: ${formatDay(done.nextDue)}.` : 'No more checks for this chapter. Its cards keep it fresh from here.'}</li>
          </ul>
          <div className="row">
            <a className="btn primary" href={href()}>
              Back to Today
            </a>
            <a className="btn" href={href('book', bookId, 'ch', chapterId)}>
              Chapter notes
            </a>
          </div>
        </Card>
      </div>
    )
  }

  if (progress.status !== 'read') {
    return (
      <div className="page focus recall-flow">
        {header}
        <Card>
          <p>Recall checks start once you've finished the chapter.</p>
          <div className="row">
            <a className="btn primary" href={href('finish', bookId, chapterId)}>
              Finish this chapter
            </a>
          </div>
        </Card>
      </div>
    )
  }

  const today = toDay()
  const notDue = !progress.nextRecallDue || progress.nextRecallDue > today
  if (notDue && !started) {
    return (
      <div className="page focus recall-flow">
        {header}
        <Card>
          <p>
            {progress.nextRecallDue
              ? `The next check isn't due until ${formatDay(progress.nextRecallDue)}. Waiting is what makes it work: recalling after a gap sticks better.`
              : `This chapter is ${stageLabel(progress.recallStage, content?.weight)}, with no more checks scheduled.`}
          </p>
          <p className="muted small">Doing it now still counts as a check and moves the schedule along.</p>
          <div className="row">
            <a className="btn primary" href={href()}>
              Back to Today
            </a>
            <button type="button" className="btn" onClick={() => setStarted(true)}>
              Do it anyway
            </button>
          </div>
        </Card>
      </div>
    )
  }

  const finish = async () => {
    setBusy(true)
    const text = (await getMeta(draftKey(`${bookId}/${chapterId}`), '')) || draft
    await saveAttempt({ bookId, kind: 'chapter-check', chapterId, text, ...checkResult(ideas, ticked, phase) })
    await clear()
    const p = await getProgress(bookId, chapterId)
    setBusy(false)
    setDone({ stage: p.recallStage, nextDue: p.nextRecallDue })
  }

  return (
    <div className="page focus recall-flow">
      {header}
      <Stepper steps={['Recall', 'Self-check', 'Still unclear?']} current={step} onPick={setStep} />
      <BookClosed />
      {step === 0 && (
        <BlankPageStep
          title="Blank page"
          prompt={`Without looking at the book or your notes, write everything you remember from chapter ${ch.number}.`}
          value={draft}
          onSave={save}
          onNext={() => setStep(1)}
        />
      )}
      {step === 1 && (
        <SelfCheckStep
          bookId={bookId}
          chapterId={chapterId}
          ideas={ideas}
          qa={notes.qa}
          written={draft}
          ticked={ticked}
          setTicked={setTicked}
          phase={phase}
          setPhase={setPhase}
          onBack={() => setStep(0)}
          onNext={() => setStep(2)}
        />
      )}
      {step === 2 && (
        <Card title="Still unclear?">
          {notes.confusing.trim() ? (
            <>
              <p className="muted">Last time, you noted this was confusing:</p>
              <blockquote className="last-confusing">
                <Markdown text={notes.confusing} />
              </blockquote>
            </>
          ) : (
            <p className="muted">You didn't note anything confusing last time.</p>
          )}
          <label className="field">
            <span className="field-label">Update it: what's still unclear now? Clear it if it makes sense now.</span>
            <AutoText
              rows={3}
              value={notes.confusing}
              onSave={(v) => {
                setConfusing(v)
                patchNotes(bookId, chapterId, () => ({ confusing: v }))
              }}
            />
          </label>
          {lastConfusing.trim() && (
            <p className="muted small">
              Worth a quick re-read of that part. <a href={href('book', bookId, 'ch', chapterId)}>Open the chapter notes</a>.
            </p>
          )}
          <div className="row step-nav">
            <button type="button" className="btn ghost step-back" onClick={() => setStep(1)}>
              Back
            </button>
            <button type="button" className="btn primary" disabled={busy} onClick={finish}>
              Finish check
            </button>
          </div>
        </Card>
      )}
    </div>
  )
}

/** Synthesis review (spec 6.3 layer 3): prompt, blank page, then tick the expected key points. */
function SynthesisReview({ bookId, synthesisId }: { bookId: string; synthesisId: string }) {
  const pack = getPack(bookId)
  const item = pack?.synthesis.find((s) => s.id === synthesisId)
  const { draft, save, clear } = useDraft(synthesisId)
  const previous = useLive(async () => alive(await db.attempts.where('synthesisId').equals(synthesisId).toArray()).length, [synthesisId])
  const [step, setStep] = useState(0)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [phase, setPhase] = useState<CheckPhase>('hidden')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!pack || !item) return <NotFound />
  if (draft === undefined || previous === undefined) return null

  // Key points have no ids; the attempt records the point text in hit/missed.
  const points = item.keyPoints.map((text) => ({ id: text, text }))
  const chapters = item.chapterIds.map((id) => pack.book.chapters.find((c) => c.id === id)).filter((c) => !!c)
  const steps = points.length ? ['Recall', 'Check', 'Finish'] : ['Recall', 'Finish']
  const finishStep = steps.length - 1

  const finish = async () => {
    setBusy(true)
    const text = (await getMeta(draftKey(synthesisId), '')) || draft
    await saveAttempt({ bookId, kind: 'synthesis', synthesisId, text, ...checkResult(points, ticked, phase) })
    await clear()
    setBusy(false)
    setDone(true)
  }

  return (
    <div className="page focus recall-flow">
      <p className="muted small">
        <a href={href('book', bookId)}>{pack.book.title}</a>
      </p>
      <h1>Synthesis review</h1>
      {done ? (
        <Card title="Done">
          <p>Saved. Connecting chapters like this is what turns separate facts into a model of the subject.</p>
          <div className="row">
            <a className="btn primary" href={href()}>
              Back to Today
            </a>
          </div>
        </Card>
      ) : (
        <>
          <Stepper steps={steps} current={step} onPick={setStep} />
          <BookClosed />
          {step === 0 && (
            <BlankPageStep
              title="Prompt"
              prompt={
                <>
                  <Markdown text={item.prompt} className="synthesis-prompt" />
                  {chapters.length > 0 && <p className="small">Covers: {chapters.map((c) => `Ch ${c.number} ${c.title}`).join(' · ')}</p>}
                  {previous > 0 && <p className="small">You've done this one before. Try again from scratch.</p>}
                </>
              }
              value={draft}
              onSave={save}
              onNext={() => setStep(1)}
            />
          )}
          {step === 1 && points.length > 0 && (
            <SelfCheckStep
              bookId={bookId}
              ideas={points}
              written={draft}
              ticked={ticked}
              setTicked={setTicked}
              phase={phase}
              setPhase={setPhase}
              makeCards={false}
              itemName="key points"
              onBack={() => setStep(0)}
              onNext={() => setStep(2)}
            />
          )}
          {step === finishStep && (
            <Card title="Finish">
              {!points.length && <Empty>This prompt has no listed key points. Compare with your chapter notes if you like.</Empty>}
              <StepNav onBack={() => setStep(finishStep - 1)} onNext={busy ? () => {} : finish} nextLabel="Save review" />
            </Card>
          )}
        </>
      )}
    </div>
  )
}
