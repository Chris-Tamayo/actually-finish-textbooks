import { describe, expect, it } from 'vitest'
import { isIsbn13 } from '../content/schema'
import { bookCoverUrl, coverIdUrl, coverUrl } from './isbn'

describe('isIsbn13', () => {
  it('accepts valid ISBN-13s', () => {
    expect(isIsbn13('9781449373320')).toBe(true)
    expect(isIsbn13('9780306406157')).toBe(true)
  })
  it('rejects a wrong check digit', () => {
    expect(isIsbn13('9781449373321')).toBe(false)
  })
  it('rejects hyphens, ISBN-10s and other prefixes', () => {
    expect(isIsbn13('978-1449373320')).toBe(false)
    expect(isIsbn13('1449373321')).toBe(false)
    expect(isIsbn13('1234567890128')).toBe(false)
  })
})

describe('coverUrl', () => {
  it('asks Open Library for a 404 when there is no cover', () => {
    expect(coverUrl('9781449373320')).toBe('https://covers.openlibrary.org/b/isbn/9781449373320-M.jpg?default=false')
    expect(coverUrl('9781449373320', 'L')).toContain('-L.jpg')
  })
})

describe('coverIdUrl', () => {
  it('builds an Open Library cover-id URL that 404s when missing', () => {
    expect(coverIdUrl(10352230)).toBe('https://covers.openlibrary.org/b/id/10352230-M.jpg?default=false')
    expect(coverIdUrl(10352230, 'L')).toContain('/b/id/10352230-L.jpg')
  })
})

describe('bookCoverUrl', () => {
  it('prefers the cover id over the ISBN', () => {
    expect(bookCoverUrl({ isbn: '9781732102217', coverId: 10352230 })).toBe(coverIdUrl(10352230))
  })
  it('falls back to the ISBN', () => {
    expect(bookCoverUrl({ isbn: '9781449373320' }, 'L')).toBe(coverUrl('9781449373320', 'L'))
  })
  it('returns nothing without an ISBN or cover id', () => {
    expect(bookCoverUrl({})).toBeUndefined()
  })
})
