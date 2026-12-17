export type Shelf = 'reading' | 'want' | 'finished'

export const SHELVES: { id: Shelf; label: string }[] = [
  { id: 'reading', label: 'Reading' },
  { id: 'want', label: 'Want to read' },
  { id: 'finished', label: 'Finished' },
]

/** Which Library tab a book in the library belongs on: saved, started, or every chapter read. */
export function shelfOf(entry: { shelf?: 'want' }, readCount: number, chapterCount: number): Shelf {
  if (entry.shelf === 'want') return 'want'
  return chapterCount > 0 && readCount >= chapterCount ? 'finished' : 'reading'
}

/** The tab named in the route (`#/library/want`), defaulting to Reading. */
export function parseShelf(segment?: string): Shelf {
  return SHELVES.some((s) => s.id === segment) ? (segment as Shelf) : 'reading'
}

export interface BrowseBook {
  title: string
  subtitle?: string
  authors: string[]
  tags: string[]
}

/** Case-insensitive match on title, subtitle, authors and tags; every word of the query must match. */
export function matchesQuery(book: BrowseBook, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = [book.title, book.subtitle ?? '', ...book.authors, ...book.tags].join(' ').toLowerCase()
  return words.every((w) => hay.includes(w))
}
