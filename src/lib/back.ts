/** Where a page's back arrow goes (docs/DESIGN.md, Back link). */
export interface BackTarget {
  parts: string[]
  label: string
  /** The previous route is the target, so going back should use browser history (keeps scroll and search). */
  viaHistory: boolean
}

/** Top-level sections a detail page can be opened from, by first route segment. */
const SECTIONS: Record<string, string> = { '': 'Today', books: 'My books', browse: 'Browse', review: 'Review' }

/** Old `#/library` routes, mapped to the sections that replaced them. */
export function legacyRoute(route: string[]): string[] {
  if (route[0] !== 'library') return route
  return route[1] === 'browse' ? ['browse'] : ['books']
}

/**
 * The back arrow for a detail page. When the user came from a top-level section (Today, My books,
 * Browse, Review), go back there; otherwise (a direct link, a reload, or from deeper inside the book)
 * use the page's own parent.
 */
export function backTarget(prev: string[] | undefined, fallback: { parts: string[]; label: string }): BackTarget {
  if (prev) {
    const parts = legacyRoute(prev)
    const label = SECTIONS[parts[0] ?? '']
    if (label) return { parts, label, viaHistory: true }
  }
  return { ...fallback, viaHistory: false }
}
