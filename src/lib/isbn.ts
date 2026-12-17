/**
 * Open Library's cover image for an ISBN, loaded by the browser at runtime so no
 * publisher artwork lives in the repo. `default=false` makes a missing cover a 404
 * (instead of a blank 1px image), so the title tile fallback can take over.
 */
export function coverUrl(isbn: string, size: 'S' | 'M' | 'L' = 'M'): string {
  return `https://covers.openlibrary.org/b/isbn/${isbn}-${size}.jpg?default=false`
}
