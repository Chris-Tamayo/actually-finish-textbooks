import { useState } from 'react'
import { Card, Empty } from '../components/ui'
import { getPack } from '../content'
import type { Plan, PlanDay } from '../db'
import { addDays, formatDay, parseDay, toDay, WEEKDAYS } from '../lib/dates'
import { paceTargetDate, planStatus, todaysAssignment } from '../lib/plan'
import { href } from '../router'
import { bookProgress, deletePlan, getPlan, makePlan, previewSchedule, pushTarget, remainingChapters, replan } from '../store'
import { useLive } from '../useLive'
import { NotFound } from './Placeholder'
import { BookTabs } from './BookTabs'
import './PlanPage.css'

/** Monday-first order for the weekday picker; values are JS weekdays (0 = Sunday). */
const PICKER_ORDER = [1, 2, 3, 4, 5, 6, 0]
const DEFAULT_DAYS = [1, 3, 6]

export function PlanPage({ bookId }: { bookId: string }) {
  const pack = getPack(bookId)
  const data = useLive(async () => {
    const progress = await bookProgress(bookId)
    const readIds = new Set(Object.values(progress).filter((p) => p.status === 'read').map((p) => p.chapterId))
    return { plan: await getPlan(bookId), remaining: await remainingChapters(bookId), readIds }
  }, [bookId])
  const [editing, setEditing] = useState(false)
  if (!pack) return <NotFound />
  if (!data) return null
  const { plan, remaining, readIds } = data
  const chapterLabel = (id: string) => {
    const c = pack.book.chapters.find((x) => x.id === id)
    return c ? `Ch ${c.number}: ${c.title}` : id
  }

  return (
    <div className="page plan-page">
      <header>
        <h1>{pack.book.title}</h1>
        <p className="muted">{pack.book.authors.join(', ')}</p>
      </header>
      <BookTabs bookId={bookId} current="plan" />
      {plan && !editing && <PlanSummary plan={plan} readIds={readIds} chapterLabel={chapterLabel} onEdit={() => setEditing(true)} />}
      {(!plan || editing) &&
        (remaining.length ? (
          <PlanEditor
            key={plan?.updatedAt ?? 'new'}
            bookId={bookId}
            plan={plan}
            remaining={remaining}
            readIds={readIds}
            chapterLabel={chapterLabel}
            onDone={() => setEditing(false)}
          />
        ) : (
          <Card>
            <Empty>Every chapter is marked Read, so there is nothing left to plan.</Empty>
          </Card>
        ))}
    </div>
  )
}

function PlanSummary({ plan, readIds, chapterLabel, onEdit }: { plan: Plan; readIds: Set<string>; chapterLabel: (id: string) => string; onEdit: () => void }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const today = toDay()
  const status = planStatus(plan.schedule, readIds, today)
  const assignment = todaysAssignment(plan.schedule, readIds, today)
  const next = plan.schedule.find((d) => d.date > today && !readIds.has(d.chapterId))
  const targetPassed = plan.targetDate < today
  const tone = status.finished || status.daysBehind < 0 ? 'good' : status.daysBehind > 0 ? 'warn' : ''

  return (
    <>
      <Card className="panel plan-status" title="Status" actions={<span className={`pill ${tone}`}>{status.label}</span>}>
        <p className="plan-facts">
          Finish by <strong>{formatDay(plan.targetDate)}</strong>, reading on {dayNames(plan.readingDays)}.
        </p>
        {assignment && !status.finished && (
          <p className="plan-facts">
            {assignment.date < today ? 'Catch up: ' : 'Today: '}
            <a href={href('book', plan.bookId, 'ch', assignment.chapterId)}>{chapterLabel(assignment.chapterId)}</a>
            {assignment.parts > 1 && <span className="muted"> (day {assignment.part} of {assignment.parts})</span>}
          </p>
        )}
        {!assignment && !status.finished && next && (
          <p className="plan-facts">
            Next: <a href={href('book', plan.bookId, 'ch', next.chapterId)}>{chapterLabel(next.chapterId)}</a> on {formatDay(next.date)}
            {next.parts > 1 && <span className="muted"> (day {next.part} of {next.parts})</span>}
          </p>
        )}
        {targetPassed && !status.finished && <p className="plan-facts warn-text">The target date has passed. Push it back or edit the plan to set a new one.</p>}
        <div className="row">
          {!status.finished && (
            <button
              className={`btn${status.daysBehind > 0 && !targetPassed ? ' primary' : ''}`}
              onClick={() => replan(plan)}
              disabled={targetPassed}
              title="Spread the unread chapters from today to the same target date"
            >
              Re-plan from today
            </button>
          )}
          {!status.finished && (
            <button className="btn" onClick={() => pushTarget(plan, 7)} title="Move the target a week later and re-plan from today">
              Push target by a week
            </button>
          )}
          <button className="btn ghost" onClick={onEdit}>
            Edit plan
          </button>
          {confirmDelete ? (
            <>
              <button className="btn danger" onClick={() => deletePlan(plan.bookId)}>
                Yes, delete
              </button>
              <button className="btn" onClick={() => setConfirmDelete(false)}>
                Keep
              </button>
            </>
          ) : (
            <button className="btn ghost" onClick={() => setConfirmDelete(true)}>
              Delete plan
            </button>
          )}
        </div>
      </Card>
      <Card title="Schedule">
        <ScheduleList schedule={plan.schedule} readIds={readIds} chapterLabel={chapterLabel} />
      </Card>
    </>
  )
}

function PlanEditor({
  bookId,
  plan,
  remaining,
  readIds,
  chapterLabel,
  onDone,
}: {
  bookId: string
  plan?: Plan
  remaining: { id: string; length: number }[]
  readIds: Set<string>
  chapterLabel: (id: string) => string
  onDone: () => void
}) {
  const today = toDay()
  const [mode, setMode] = useState<'date' | 'pace'>('date')
  const [date, setDate] = useState(plan && plan.targetDate >= today ? plan.targetDate : addDays(today, 90))
  const [pace, setPace] = useState(1)
  const [days, setDays] = useState<number[]>(plan?.readingDays ?? DEFAULT_DAYS)
  const [saving, setSaving] = useState(false)

  const target = mode === 'date' ? date : paceTargetDate(remaining, pace, days, today)
  const schedule = target && target >= today ? previewSchedule(remaining, target, days, today) : []
  const readingDayCount = new Set(schedule.map((d) => d.date)).size
  const problem = !days.length
    ? 'Pick at least one reading day.'
    : mode === 'pace' && !(pace > 0)
      ? 'Enter a pace above zero.'
      : !target || target < today
        ? 'Pick a target date from today on.'
        : !schedule.length
          ? 'None of the reading days fall before the target date.'
          : undefined
  const perDay = readingDayCount ? remaining.reduce((s, c) => s + c.length, 0) / readingDayCount : 0

  const toggle = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()))
  const save = async () => {
    if (problem || !target) return
    setSaving(true)
    await makePlan(bookId, target, days, today)
    setSaving(false)
    onDone()
  }

  return (
    <>
      <Card title={plan ? 'Edit plan' : 'Make a plan'}>
        <fieldset className="plan-field">
          <legend>Finish by</legend>
          <div className="row">
            <label className="row">
              <input type="radio" name="plan-mode" checked={mode === 'date'} onChange={() => setMode('date')} /> A target date
            </label>
            <label className="row">
              <input type="radio" name="plan-mode" checked={mode === 'pace'} onChange={() => setMode('pace')} /> A pace
            </label>
          </div>
          {mode === 'date' ? (
            <input type="date" aria-label="Target date" value={date} min={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
          ) : (
            <label className="row">
              <input
                type="number"
                className="plan-pace"
                aria-label="Chapters a week"
                min={0.25}
                step={0.25}
                value={pace}
                onChange={(e) => setPace(Number(e.target.value))}
              />
              chapters a week
            </label>
          )}
        </fieldset>
        <fieldset className="plan-field">
          <legend>Reading days</legend>
          <div className="row weekday-picker">
            {PICKER_ORDER.map((d) => (
              <button key={d} type="button" aria-pressed={days.includes(d)} className="btn small day-toggle" onClick={() => toggle(d)}>
                {WEEKDAYS[d]}
              </button>
            ))}
          </div>
        </fieldset>
        {problem ? (
          <p className="warn-text">{problem}</p>
        ) : (
          <p className="plan-facts">
            {remaining.length} chapter{remaining.length === 1 ? '' : 's'} over {readingDayCount} reading day{readingDayCount === 1 ? '' : 's'}, finishing{' '}
            <strong>{formatDay(schedule[schedule.length - 1].date)}</strong>. About {perDay >= 1 ? `${round(perDay)} chapters per reading day` : `${round(1 / perDay)} reading days per chapter`}.
          </p>
        )}
        <div className="row">
          <button className="btn primary" onClick={save} disabled={!!problem || saving}>
            {plan ? 'Save new plan' : 'Save plan'}
          </button>
          {plan && (
            <button className="btn" onClick={onDone}>
              Cancel
            </button>
          )}
        </div>
      </Card>
      {!problem && (
        <Card title="Preview">
          <ScheduleList schedule={schedule} readIds={readIds} chapterLabel={chapterLabel} />
        </Card>
      )}
    </>
  )
}

/** The schedule as a list of reading days grouped by month. One row per date; a date can hold more than one chapter. */
function ScheduleList({ schedule, readIds, chapterLabel }: { schedule: PlanDay[]; readIds: Set<string>; chapterLabel: (id: string) => string }) {
  if (!schedule.length) return <Empty>No reading days in this plan.</Empty>
  const today = toDay()
  const byDate = new Map<string, PlanDay[]>()
  for (const d of schedule) byDate.set(d.date, [...(byDate.get(d.date) ?? []), d])
  const months = new Map<string, [string, PlanDay[]][]>()
  for (const entry of byDate) {
    const m = parseDay(entry[0]).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    months.set(m, [...(months.get(m) ?? []), entry])
  }
  return (
    <div className="schedule">
      {[...months].map(([month, dates]) => (
        <section key={month}>
          <h3 className="schedule-month">{month}</h3>
          <ol className="schedule-list">
            {dates.map(([date, items]) => (
              <li key={date} className={`schedule-day${date === today ? ' today' : ''}${date < today ? ' past' : ''}`}>
                <span className="schedule-date">{date === today ? 'Today' : formatDay(date)}</span>
                <span className="schedule-items">
                  {items.map((d) => (
                    <span key={d.chapterId} className={`schedule-item${readIds.has(d.chapterId) ? ' done' : ''}`}>
                      {chapterLabel(d.chapterId)}
                      {d.parts > 1 && (
                        <span className="muted">
                          {' '}
                          · day {d.part} of {d.parts}
                        </span>
                      )}
                      {readIds.has(d.chapterId) && <span className="pill good">Read</span>}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}

function dayNames(days: number[]) {
  const names = PICKER_ORDER.filter((d) => days.includes(d)).map((d) => WEEKDAYS[d])
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? 'no days')
}

const round = (n: number) => String(Math.round(n * 10) / 10)
