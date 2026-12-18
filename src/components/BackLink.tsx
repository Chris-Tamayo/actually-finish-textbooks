import { useState } from 'react'
import { backTarget } from '../lib/back'
import { href, previousRoute } from '../router'

/**
 * Back arrow at the top of a detail page (docs/DESIGN.md, Back link). Goes back to the section the
 * page was opened from (Browse, My books, Today, Review) using history, else to `fallback`.
 */
export function BackLink({ fallback, label }: { fallback: string[]; label: string }) {
  const [target] = useState(() => backTarget(previousRoute(), { parts: fallback, label }))
  return (
    <a
      className="back-link small"
      href={href(...target.parts)}
      onClick={(e) => {
        if (target.viaHistory && window.history.length > 1) {
          e.preventDefault()
          window.history.back()
        }
      }}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 18l-6-6 6-6" />
      </svg>
      {target.label}
    </a>
  )
}
