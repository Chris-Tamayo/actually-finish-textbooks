import { describe, expect, it } from 'vitest'
import { firstParagraph, studyView } from './study'

const summary = 'First paragraph about logs.\n\nSecond paragraph with detail.\n\nThird.'

describe('firstParagraph', () => {
  it('takes text up to the first blank line', () => {
    expect(firstParagraph(summary)).toBe('First paragraph about logs.')
  })
  it('handles blank lines with spaces and leading whitespace', () => {
    expect(firstParagraph('\n  One.\n  \nTwo.')).toBe('One.')
  })
  it('returns the whole text when there is one paragraph', () => {
    expect(firstParagraph('Only one.\nStill one.')).toBe('Only one.\nStill one.')
  })
})

describe('studyView', () => {
  it('uses the authored preview when present', () => {
    const v = studyView({ preview: ' A short frame. ', summary }, false)
    expect(v).toEqual({ preview: 'A short frame.', hasMore: true, open: false })
  })
  it('falls back to the first paragraph of the summary', () => {
    expect(studyView({ summary }, false).preview).toBe('First paragraph about logs.')
  })
  it('treats an empty preview as missing', () => {
    expect(studyView({ preview: '   ', summary }, false).preview).toBe('First paragraph about logs.')
  })
  it('has nothing more to show when the summary is one paragraph', () => {
    expect(studyView({ summary: 'Just this.' }, false).hasMore).toBe(false)
  })
  it('opens everything once the chapter has been recalled', () => {
    expect(studyView({ summary }, true).open).toBe(true)
  })
})
