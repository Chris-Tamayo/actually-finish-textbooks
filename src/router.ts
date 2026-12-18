import { useEffect, useState } from 'react'

const parse = () => window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)

// The route before the current one in this visit, for back arrows. Undefined after a reload or a direct link.
let current = parse()
let previous: string[] | undefined
window.addEventListener('hashchange', () => {
  const next = parse()
  if (next.join('/') === current.join('/')) return
  previous = current
  current = next
})

/** The route the user came from, if they navigated here within the app. */
export const previousRoute = () => previous

/** Hash routing keeps GitHub Pages happy (no server rewrites needed). */
export function useRoute(): string[] {
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    const on = () => {
      setRoute(parse())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}

export const href = (...parts: string[]) => '#/' + parts.map(encodeURIComponent).join('/')
export const go = (...parts: string[]) => (window.location.hash = href(...parts))
