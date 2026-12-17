import { useEffect, useMemo, useState } from 'react'
import { Markdown } from '../components/Markdown'
import { Card, Empty } from '../components/ui'
import { chapterContent, getPack } from '../content'
import type { QuizItem } from '../content/schema'
import { href } from '../router'
import { NotFound } from './Placeholder'
import './QuizPage.css'

type Result = 'right' | 'wrong'

function shuffled<T>(xs: T[]): T[] {
  const out = [...xs]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')
}

/** #/quiz/:bookId/:chapterId: a chapter's quiz items, one at a time (spec 6.3, quiz mode). */
export function QuizPage({ bookId, chapterId }: { bookId: string; chapterId: string }) {
  const pack = getPack(bookId)
  const ch = pack?.book.chapters.find((c) => c.id === chapterId)
  const items = useMemo(() => (chapterContent(bookId, chapterId)?.quiz ?? []).filter((q) => !q.retired), [bookId, chapterId])
  const [round, setRound] = useState(0)
  const [ids, setIds] = useState<string[]>()
  const [i, setI] = useState(0)
  const [results, setResults] = useState<Record<string, Result>>({})

  if (!pack || !ch) return <NotFound />
  const title = `Quiz: Ch ${ch.number}, ${ch.title}`
  const back = href('book', bookId, 'ch', chapterId)

  if (!items.length) {
    return (
      <div className="page focus">
        <h1>{title}</h1>
        <Card>
          <Empty>This chapter has no quiz yet.</Empty>
          <p className="muted small">Quizzes come with a chapter's study material. You can still review your own cards for it.</p>
          <a className="btn" href={back}>
            Back to the chapter
          </a>
        </Card>
      </div>
    )
  }

  const restart = (only?: QuizItem[]) => {
    setResults((r) => (only ? Object.fromEntries(Object.entries(r).filter(([id]) => !only.some((q) => q.id === id))) : {}))
    setIds(only?.map((q) => q.id))
    setI(0)
    setRound((r) => r + 1)
  }
  const missed = items.filter((q) => results[q.id] === 'wrong')
  const queue = ids ? items.filter((q) => ids.includes(q.id)) : items
  const done = i >= queue.length

  return (
    <div className="page focus">
      <h1>{title}</h1>
      <p className="muted small">
        <a href={back}>{pack.book.title}</a> · {done ? 'Done' : `Question ${i + 1} of ${queue.length}`}
      </p>
      {done ? (
        <Card title="Quiz done">
          <p>
            {items.filter((q) => results[q.id] === 'right').length} of {items.length} right.
          </p>
          {missed.length > 0 && (
            <ul className="qz-missed">
              {missed.map((q) => (
                <li key={q.id}>
                  <Markdown text={q.question} />
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            {missed.length > 0 && (
              <button type="button" className="btn primary" autoFocus onClick={() => restart(missed)}>
                Retry the {missed.length} missed
              </button>
            )}
            <button type="button" className="btn" autoFocus={!missed.length} onClick={() => restart()}>
              Start over
            </button>
            <a className="btn" href={back}>
              Back to the chapter
            </a>
          </div>
        </Card>
      ) : (
        <QuizOne
          key={`${round}-${queue[i].id}`}
          item={queue[i]}
          onAnswered={(r) => setResults((x) => ({ ...x, [queue[i].id]: r }))}
          onNext={() => setI((n) => n + 1)}
        />
      )}
    </div>
  )
}

function QuizOne({ item, onAnswered, onNext }: { item: QuizItem; onAnswered: (r: Result) => void; onNext: () => void }) {
  const options = useMemo(() => shuffled(item.options ?? []), [item])
  const [picked, setPicked] = useState<string>()
  const [typed, setTyped] = useState('')
  const [shown, setShown] = useState(false)
  const [graded, setGraded] = useState<Result>()

  const answered = item.type === 'mcq' ? picked !== undefined : graded !== undefined

  const pick = (o: string) => {
    if (picked !== undefined) return
    setPicked(o)
    onAnswered(o === item.answer ? 'right' : 'wrong')
  }
  const selfGrade = (r: Result) => {
    if (graded) return
    setGraded(r)
    onAnswered(r)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !shown) {
          e.preventDefault()
          setShown(true)
          ;(e.target as HTMLElement).blur()
        }
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (answered && e.key === 'Enter' && !(e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement)) {
        e.preventDefault()
        onNext()
      } else if (item.type === 'mcq' && !answered && /^[1-9]$/.test(e.key) && options[Number(e.key) - 1]) {
        e.preventDefault()
        pick(options[Number(e.key) - 1])
      } else if (item.type === 'short' && !shown && e.key === ' ') {
        e.preventDefault()
        setShown(true)
      } else if (item.type === 'short' && shown && !graded && (e.key === '1' || e.key === '2')) {
        e.preventDefault()
        selfGrade(e.key === '1' ? 'wrong' : 'right')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <Card className="review-card qz-card">
      <Markdown text={item.question} className="qz-question" />

      {item.type === 'mcq' ? (
        <ol className="qz-options">
          {options.map((o, n) => {
            const state = picked === undefined ? '' : o === item.answer ? 'right' : o === picked ? 'wrong' : 'dim'
            return (
              <li key={o}>
                <button
                  type="button"
                  className={`qz-option ${state}`}
                  autoFocus={n === 0}
                  disabled={picked !== undefined && o !== picked && o !== item.answer}
                  aria-pressed={picked === o}
                  onClick={() => pick(o)}
                >
                  <kbd>{n + 1}</kbd>
                  <Markdown text={o} />
                  {state === 'right' && <span className="qz-mark">Correct answer</span>}
                  {state === 'wrong' && <span className="qz-mark">Your pick</span>}
                </button>
              </li>
            )
          })}
        </ol>
      ) : (
        <>
          {/* Typing is optional: answering in your head works too, and is easier on a phone. */}
          {(!shown || typed.trim()) && (
            <textarea
              rows={3}
              value={typed}
              readOnly={shown}
              placeholder="Optional: write your answer, or just say it in your head. Ctrl+Enter to reveal."
              onChange={(e) => setTyped(e.target.value)}
            />
          )}
          {!shown && (
            <button type="button" className="btn primary qz-show" autoFocus onClick={() => setShown(true)}>
              Show model answer <kbd>Space</kbd>
            </button>
          )}
          {shown && (
            <div className="qz-model">
              <div className="small muted">Model answer</div>
              <Markdown text={item.answer} />
            </div>
          )}
          {shown && !graded && (
            <div className="row" role="group" aria-label="Did you get it?">
              <span className="small muted">Did your answer cover it?</span>
              <button type="button" className="btn" onClick={() => selfGrade('wrong')}>
                Missed it <kbd>1</kbd>
              </button>
              <button type="button" className="btn" autoFocus onClick={() => selfGrade('right')}>
                Got it <kbd>2</kbd>
              </button>
            </div>
          )}
        </>
      )}

      {answered && (
        <div className={`qz-feedback ${item.type === 'mcq' ? (picked === item.answer ? 'right' : 'wrong') : graded}`}>
          {item.type === 'mcq' && <strong>{picked === item.answer ? 'Right.' : 'Not quite.'}</strong>}
          <Markdown text={item.explanation} />
        </div>
      )}

      {answered && (
        <button type="button" className="btn primary" autoFocus onClick={onNext}>
          Next <kbd>Enter</kbd>
        </button>
      )}
    </Card>
  )
}
