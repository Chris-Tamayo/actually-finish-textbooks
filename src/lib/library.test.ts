import { describe, expect, it } from 'vitest'
import { matchesQuery, parseShelf, shelfOf } from './library'

describe('shelfOf', () => {
  it('puts saved books on Want to read, whatever their progress', () => {
    expect(shelfOf({ shelf: 'want' }, 0, 12)).toBe('want')
    expect(shelfOf({ shelf: 'want' }, 12, 12)).toBe('want')
  })
  it('puts started books on Reading until every chapter is read', () => {
    expect(shelfOf({}, 0, 12)).toBe('reading')
    expect(shelfOf({}, 11, 12)).toBe('reading')
    expect(shelfOf({}, 12, 12)).toBe('finished')
  })
  it('never calls a book with no chapters finished', () => {
    expect(shelfOf({}, 0, 0)).toBe('reading')
  })
})

describe('parseShelf', () => {
  it('reads the tab from the route and defaults to Reading', () => {
    expect(parseShelf('want')).toBe('want')
    expect(parseShelf('finished')).toBe('finished')
    expect(parseShelf(undefined)).toBe('reading')
    expect(parseShelf('nope')).toBe('reading')
  })
})

describe('matchesQuery', () => {
  const book = { title: 'A Philosophy of Software Design', authors: ['John Ousterhout'], tags: ['software-design', 'complexity'] }
  it('matches everything on an empty query', () => {
    expect(matchesQuery(book, '  ')).toBe(true)
  })
  it('matches title, author and tag words, case-insensitively', () => {
    expect(matchesQuery(book, 'philosophy')).toBe(true)
    expect(matchesQuery(book, 'OUSTERHOUT')).toBe(true)
    expect(matchesQuery(book, 'complexity design')).toBe(true)
  })
  it('needs every word to match', () => {
    expect(matchesQuery(book, 'design databases')).toBe(false)
  })
})
