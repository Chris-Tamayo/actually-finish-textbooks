import { describe, expect, it } from 'vitest'
import { isIsbn13 } from '../content/schema'
import { coverUrl } from './isbn'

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
