export type Shelf = 'reading' | 'paused' | 'want' | 'finished'

/** My books sections, in page order. */
export const SHELVES: { id: Shelf; label: string }[] = [
  { id: 'reading', label: 'Reading' },
  { id: 'paused', label: 'On hold' },
  { id: 'want', label: 'Want to read' },
  { id: 'finished', label: 'Finished' },
]

export const SHELF_LABEL: Record<Shelf, string> = Object.fromEntries(SHELVES.map((s) => [s.id, s.label])) as Record<Shelf, string>

/** Which My books section a book in the library belongs in: saved, started, on hold, or every chapter read. */
export function shelfOf(entry: { shelf?: 'want'; pausedAt?: number }, readCount: number, chapterCount: number): Shelf {
  if (entry.shelf === 'want') return 'want'
  if (chapterCount > 0 && readCount >= chapterCount) return 'finished'
  return entry.pausedAt ? 'paused' : 'reading'
}

export type BookAction = 'start' | 'want' | 'remove' | 'pause' | 'resume' | 'reset'

/**
 * What the book page offers for a book, by where it sits (undefined: not in the library). Reset is
 * offered once a book is started; Finished books can be reset to read them again.
 */
export function bookActions(shelf: Shelf | undefined): BookAction[] {
  switch (shelf) {
    case undefined:
      return ['start', 'want']
    case 'want':
      return ['start', 'remove']
    case 'reading':
      return ['pause', 'reset']
    case 'paused':
      return ['resume', 'reset']
    case 'finished':
      return ['reset']
  }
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
