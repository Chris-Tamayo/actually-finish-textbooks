import { useState } from 'react'
import { Card, Empty } from '../components/ui'
import { getPack } from '../content'
import type { Plan, PlanDay } from '../db'
import { addDays, formatDay, parseDay, toDay, WEEKDAYS } from '../lib/dates'
import { DEFAULT_MINUTES, DEFAULT_WPM, formatMinutes, minutesTargetDate, scheduleMinutes, type ReadingSpeed } from '../lib/pace'
import { dayDone, dayKey, dayRange, paceTargetDate, planChapters, planStatus, todaysAssignment } from '../lib/plan'
import { href } from '../router'
import { bookProgress, deletePlan, getPlan, makePlan, previewSchedule, pushTarget, readingSpeedFor, remainingChapters, replan, setDayDone } from '../store'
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
    return { plan: await getPlan(bookId), remaining: await remainingChapters(bookId), readIds, speed: await readingSpeedFor(bookId) }
  }, [bookId])
  const [editing, setEditing] = useState(false)
  if (!pack) return <NotFound />
  if (!data) return null
  const { plan, remaining, readIds, speed } = data
  const sectionsOf = (id: string) => pack.book.chapters.find((x) => x.id === id)?.sections
  // The load of an average chapter, so a pace stays "chapters a week" when loads are word counts.
  const all = planChapters(pack.book.chapters, new Set())
  const chapterUnit = all.reduce((s, c) => s + c.length, 0) / (all.length || 1)
  const hasWords = pack.book.chapters.some((c) => c.words || c.sections?.length)
  // Reading time is only known when loads are words.
  const wpm = hasWords ? speed.wpm : undefined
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
      {plan && !editing && <PlanSummary plan={plan} readIds={readIds} chapterLabel={chapterLabel} sectionsOf={sectionsOf} wpm={wpm} onEdit={() => setEditing(true)} />}
      {(!plan || editing) &&
        (remaining.length ? (
          <PlanEditor
            key={plan?.updatedAt ?? 'new'}
            bookId={bookId}
            plan={plan}
            remaining={remaining}
            readIds={readIds}
            chapterLabel={chapterLabel}
            sectionsOf={sectionsOf}
            chapterUnit={chapterUnit}
            hasWords={hasWords}
            speed={speed}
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

type SectionsOf = (chapterId: string) => { title: string }[] | undefined

function PlanSummary({
  plan,
  readIds,
  chapterLabel,
  sectionsOf,
  wpm,
  onEdit,
}: {
  plan: Plan
  readIds: Set<string>
  chapterLabel: (id: string) => string
  sectionsOf: SectionsOf
  /** Reading speed, when the book has word counts. */
  wpm?: number
  onEdit: () => void
}) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const today = toDay()
  const checked = new Set(plan.checked ?? [])
  const status = planStatus(plan.schedule, readIds, today, checked)
  const assignment = todaysAssignment(plan.schedule, readIds, today, checked)
  const next = plan.schedule.find((d) => d.date > today && !dayDone(d, readIds, checked))
  const range = (d: PlanDay) => dayRange(d, sectionsOf(d.chapterId)) ?? (d.parts > 1 ? `day ${d.part} of ${d.parts}` : undefined)
  const targetPassed = plan.targetDate < today
  const minutes = wpm ? scheduleMinutes(plan.schedule, wpm, (d) => dayDone(d as PlanDay, readIds, checked)) : undefined
  const timeOf = (d: PlanDay) => minutes?.byDate.get(d.date)
  const tone = status.finished || status.daysBehind < 0 ? 'good' : status.daysBehind > 0 ? 'warn' : ''

  return (
    <>
      <Card className="panel plan-status" title="Status" actions={<span className={`pill ${tone}`}>{status.label}</span>}>
        <p className="plan-facts">
          Finish by <strong>{formatDay(plan.targetDate)}</strong>, reading on {dayNames(plan.readingDays)}
          {minutes?.average ? (
            <>
              {' '}
              for about <strong>{formatMinutes(minutes.average)}</strong> a day
            </>
          ) : null}
          .
        </p>
        {assignment && !status.finished && (
          <p className="plan-facts">
            {assignment.date < today ? 'Catch up: ' : 'Today: '}
            <a href={href('book', plan.bookId, 'ch', assignment.chapterId)}>{chapterLabel(assignment.chapterId)}</a>
            {range(assignment) && <span className="muted"> ({range(assignment)})</span>}
            {timeOf(assignment) && <span className="muted"> · about {formatMinutes(timeOf(assignment)!)}</span>}
          </p>
        )}
        {!assignment && !status.finished && next && (
          <p className="plan-facts">
            Next: <a href={href('book', plan.bookId, 'ch', next.chapterId)}>{chapterLabel(next.chapterId)}</a> on {formatDay(next.date)}
            {range(next) && <span className="muted"> ({range(next)})</span>}
            {timeOf(next) && <span className="muted"> · about {formatMinutes(timeOf(next)!)}</span>}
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
        <p className="muted small">Tick each day off as you read it. That's what keeps the status above honest.</p>
        <ScheduleList
          schedule={plan.schedule}
          readIds={readIds}
          chapterLabel={chapterLabel}
          sectionsOf={sectionsOf}
          wpm={wpm}
          checked={checked}
          onToggle={(d, done) => setDayDone(plan.bookId, d, done)}
        />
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
  sectionsOf,
  chapterUnit,
  hasWords,
  speed,
  onDone,
}: {
  bookId: string
  plan?: Plan
  remaining: { id: string; length: number }[]
  readIds: Set<string>
  chapterLabel: (id: string) => string
  sectionsOf: SectionsOf
  chapterUnit: number
  hasWords: boolean
  speed: ReadingSpeed
  onDone: () => void
}) {
  const today = toDay()
  // With word counts you plan by time a day; without them, by chapters a week.
  const paceMode = hasWords ? 'minutes' : 'pace'
  const [mode, setMode] = useState<'date' | 'minutes' | 'pace'>(plan ? 'date' : paceMode)
  const [date, setDate] = useState(plan && plan.targetDate >= today ? plan.targetDate : addDays(today, 90))
  const [pace, setPace] = useState(1)
  const [minutes, setMinutes] = useState(DEFAULT_MINUTES)
  const [days, setDays] = useState<number[]>(plan?.readingDays ?? DEFAULT_DAYS)
  const [saving, setSaving] = useState(false)

  const target =
    mode === 'date'
      ? date
      : mode === 'minutes'
        ? minutesTargetDate(remaining, minutes, speed.wpm, days, today)
        : paceTargetDate(remaining, pace, days, today, chapterUnit)
  const schedule = target && target >= today ? previewSchedule(remaining, target, days, today) : []
  const readingDayCount = new Set(schedule.map((d) => d.date)).size
  const problem = !days.length
    ? 'Pick at least one reading day.'
    : mode === 'pace' && !(pace > 0)
      ? 'Enter a pace above zero.'
      : mode === 'minutes' && !(minutes > 0)
        ? 'Enter how many minutes a day, above zero.'
        : !target || target < today
          ? 'Pick a target date from today on.'
          : !schedule.length
            ? 'None of the reading days fall before the target date.'
            : undefined
  const load = remaining.reduce((s, c) => s + c.length, 0)
  const perDay = readingDayCount ? load / chapterUnit / readingDayCount : 0
  const time = hasWords ? scheduleMinutes(schedule, speed.wpm) : undefined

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
          <legend>Plan by</legend>
          <div className="row">
            <label className="row">
              <input type="radio" name="plan-mode" checked={mode === paceMode} onChange={() => setMode(paceMode)} /> {hasWords ? 'Time a day' : 'A pace'}
            </label>
            <label className="row">
              <input type="radio" name="plan-mode" checked={mode === 'date'} onChange={() => setMode('date')} /> A finish date
            </label>
          </div>
          {mode === 'date' && <input type="date" aria-label="Target date" value={date} min={today} onChange={(e) => e.target.value && setDate(e.target.value)} />}
          {mode === 'minutes' && (
            <label className="row">
              <input
                type="number"
                className="plan-pace"
                aria-label="Minutes a reading day"
                min={5}
                step={5}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
              />
              minutes a reading day
            </label>
          )}
          {mode === 'pace' && (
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
          <div className="plan-outcome">
            {time?.average ? (
              <p className="plan-facts plan-headline">
                About <strong>{formatMinutes(time.average)}</strong> a reading day, finishing <strong>{formatDay(schedule[schedule.length - 1].date)}</strong>.
              </p>
            ) : (
              <p className="plan-facts plan-headline">
                Finishing <strong>{formatDay(schedule[schedule.length - 1].date)}</strong>.
              </p>
            )}
            <p className="plan-facts muted small">
              {remaining.length} chapter{remaining.length === 1 ? '' : 's'} over {readingDayCount} reading day{readingDayCount === 1 ? '' : 's'}
              {time?.average
                ? '. Some days run a little longer or shorter so they end at a section break.'
                : `, about ${perDay >= 1 ? `${round(perDay)} chapters per reading day` : `${round(1 / perDay)} reading days per chapter`}.`}
            </p>
            {hasWords && <p className="plan-facts muted small">{speedNote(speed)}</p>}
          </div>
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
          <ScheduleList schedule={schedule} readIds={readIds} chapterLabel={chapterLabel} sectionsOf={sectionsOf} wpm={hasWords ? speed.wpm : undefined} />
        </Card>
      )}
    </>
  )
}

/** Where the time estimates come from, in a sentence. */
function speedNote(speed: ReadingSpeed) {
  if (!speed.loggedMinutes)
    return `Times assume ${DEFAULT_WPM} words a minute, a careful pace for technical reading. Log how long you read when you tick a day off, and they adjust to you.`
  return `Times assume about ${speed.wpm} words a minute, based on ${formatMinutes(speed.loggedMinutes)} of reading you logged${speed.fromBook ? ' in this book' : ''}.`
}

/** The schedule as a list of reading days grouped by month. One row per date; a date can hold more than one chapter. */
function ScheduleList({
  schedule,
  readIds,
  chapterLabel,
  sectionsOf,
  wpm,
  checked,
  onToggle,
}: {
  schedule: PlanDay[]
  readIds: Set<string>
  chapterLabel: (id: string) => string
  sectionsOf: SectionsOf
  /** Reading speed, to show each day's time. */
  wpm?: number
  /** With these, each day gets a check circle to tick it off. */
  checked?: Set<string>
  onToggle?: (d: PlanDay, done: boolean) => void
}) {
  if (!schedule.length) return <Empty>No reading days in this plan.</Empty>
  const today = toDay()
  const minutes = wpm ? scheduleMinutes(schedule, wpm).byDate : undefined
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
                <span className="schedule-date">
                  {date === today ? 'Today' : formatDay(date)}
                  {minutes?.get(date) && <span className="schedule-time">{formatMinutes(minutes.get(date)!)}</span>}
                </span>
                <span className="schedule-items">
                  {items.map((d) => {
                    const done = checked ? dayDone(d, readIds, checked) : readIds.has(d.chapterId)
                    const range = dayRange(d, sectionsOf(d.chapterId))
                    return (
                      <span key={d.chapterId} className={`schedule-item${done ? ' done' : ''}`}>
                        {onToggle && (
                          <button
                            type="button"
                            className={`check ${done ? 'done' : ''}`}
                            aria-pressed={done}
                            aria-label={`${formatDay(d.date)}, ${chapterLabel(d.chapterId)}: read`}
                            disabled={readIds.has(d.chapterId)}
                            title={readIds.has(d.chapterId) ? 'The chapter is Read' : done ? 'Tap to uncheck' : 'Tick off as read'}
                            onClick={() => onToggle(d, !checked!.has(dayKey(d)))}
                          >
                            {done && CHECK}
                          </button>
                        )}
                        <span className="schedule-text">
                          {chapterLabel(d.chapterId)}
                          {range ? <span className="muted schedule-range">{range}</span> : d.parts > 1 && <span className="muted"> · day {d.part} of {d.parts}</span>}
                        </span>
                        {readIds.has(d.chapterId) && <span className="pill good">Read</span>}
                      </span>
                    )
                  })}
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

const CHECK = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
)

const round = (n: number) => String(Math.round(n * 10) / 10)
