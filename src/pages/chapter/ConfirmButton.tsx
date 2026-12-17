import { useEffect, useState, type ReactNode } from 'react'

/** Two-step button for deletes: first click arms it, second click within 3 s confirms. */
export function ConfirmButton({ onConfirm, children, confirmLabel = 'Confirm delete' }: { onConfirm: () => void; children: ReactNode; confirmLabel?: string }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button type="button" className={`btn small ${armed ? 'danger' : ''}`} onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? confirmLabel : children}
    </button>
  )
}
