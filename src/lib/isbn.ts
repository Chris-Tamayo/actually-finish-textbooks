/**
 * Open Library's cover image for an ISBN, loaded by the browser at runtime so no
 * publisher artwork lives in the repo. `default=false` makes a missing cover a 404
 * (instead of a blank 1px image), so the title tile fallback can take over.
 */
export function coverUrl(isbn: string, size: 'S' | 'M' | 'L' = 'M'): string {
  return `https://covers.openlibrary.org/b/isbn/${isbn}-${size}.jpg?default=false`
}

/** Open Library's cover image by its cover id, for books whose ISBN has no cover there. */
export function coverIdUrl(coverId: number, size: 'S' | 'M' | 'L' = 'M'): string {
  return `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg?default=false`
}

/**
 * The cover to load for a book: an explicit Open Library cover id wins, since it is set
 * only when the ISBN has no cover; otherwise the ISBN; otherwise none (the title tile shows).
 */
export function bookCoverUrl(book: { isbn?: string; coverId?: number }, size: 'S' | 'M' | 'L' = 'M'): string | undefined {
  if (book.coverId) return coverIdUrl(book.coverId, size)
  if (book.isbn) return coverUrl(book.isbn, size)
  return undefined
}
