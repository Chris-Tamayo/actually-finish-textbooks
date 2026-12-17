import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Markdown } from './Markdown'

export function Card({ title, children, actions, className }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`card ${className ?? ''}`}>
      {(title || actions) && (
        <header className="card-head">
          {title && <h2>{title}</h2>}
          {actions && <div className="row">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function Bar({ value, max, label, tone }: { value: number; max: number; label?: string; tone?: 'accent' | 'good' }) {
  const pct = max ? Math.round((value / max) * 100) : 0
  return (
    <div className="bar-wrap" title={`${value} of ${max}`}>
      {label && (
        <div className="bar-label">
          <span>{label}</span>
          <span className="muted">
            {value}/{max}
          </span>
        </div>
      )}
      <div className="bar">
        <div className={`bar-fill ${tone ?? 'accent'}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}

/** Textarea that saves after you stop typing (and on blur). */
export function AutoText({
  value,
  onSave,
  placeholder,
  rows = 4,
  autoFocus,
  className,
}: {
  value: string
  onSave: (v: string) => void
  placeholder?: string
  rows?: number
  autoFocus?: boolean
  className?: string
}) {
  const [v, setV] = useState(value)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef(v)
  const focused = useRef(false)
  // Take outside changes (another tab, sync) only when not mid-edit, so a save
  // echoing back through liveQuery never drops characters typed since.
  useEffect(() => {
    if (focused.current) return
    setV(value)
    latest.current = value
  }, [value])
  const flush = () => {
    clearTimeout(timer.current)
    if (latest.current !== value) onSave(latest.current)
  }
  return (
    <textarea
      className={className}
      value={v}
      rows={rows}
      autoFocus={autoFocus}
      placeholder={placeholder}
      onChange={(e) => {
        setV(e.target.value)
        latest.current = e.target.value
        clearTimeout(timer.current)
        timer.current = setTimeout(() => onSave(latest.current), 600)
      }}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false
        flush()
      }}
    />
  )
}

/** Markdown textarea with a preview toggle. */
export function MdEditor(props: Parameters<typeof AutoText>[0]) {
  const [preview, setPreview] = useState(false)
  return (
    <div className="md-editor">
      <div className="md-editor-tabs">
        <button type="button" className={!preview ? 'tab active' : 'tab'} onClick={() => setPreview(false)}>
          Write
        </button>
        <button type="button" className={preview ? 'tab active' : 'tab'} onClick={() => setPreview(true)}>
          Preview
        </button>
      </div>
      {preview ? <Markdown text={props.value || '_Nothing yet._'} className="md-preview" /> : <AutoText {...props} />}
    </div>
  )
}

export function Timer({ minutes, onDone, autoStart = false }: { minutes: number; onDone?: () => void; autoStart?: boolean }) {
  const [left, setLeft] = useState(minutes * 60)
  const [running, setRunning] = useState(autoStart)
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000)
    return () => clearInterval(t)
  }, [running])
  useEffect(() => {
    if (left === 0 && running) {
      setRunning(false)
      onDone?.()
    }
  }, [left, running, onDone])
  const mm = String(Math.floor(left / 60)).padStart(1, '0')
  const ss = String(left % 60).padStart(2, '0')
  return (
    <div className="timer">
      <span className={left === 0 ? 'timer-time done' : 'timer-time'}>
        {mm}:{ss}
      </span>
      {left > 0 && (
        <button type="button" className="btn small" onClick={() => setRunning(!running)}>
          {running ? 'Pause' : left === minutes * 60 ? 'Start timer' : 'Resume'}
        </button>
      )}
      {left === 0 && <span className="muted">Time. Finish your thought, then move on.</span>}
    </div>
  )
}
