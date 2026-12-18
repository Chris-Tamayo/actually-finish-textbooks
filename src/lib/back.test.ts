import { describe, expect, it } from 'vitest'
import { backTarget, legacyRoute } from './back'

const fallback = { parts: ['books'], label: 'My books' }

describe('backTarget', () => {
  it('goes back to the section the page was opened from', () => {
    expect(backTarget(['browse'], fallback)).toEqual({ parts: ['browse'], label: 'Browse', viaHistory: true })
    expect(backTarget([], fallback)).toEqual({ parts: [], label: 'Today', viaHistory: true })
    expect(backTarget(['review'], fallback)).toMatchObject({ label: 'Review', viaHistory: true })
  })
  it('maps the old Library routes', () => {
    expect(backTarget(['library'], fallback)).toMatchObject({ label: 'My books', parts: ['books'] })
    expect(backTarget(['library', 'want'], fallback)).toMatchObject({ label: 'My books', parts: ['books'] })
    expect(backTarget(['library', 'browse'], fallback)).toMatchObject({ label: 'Browse', parts: ['browse'] })
  })
  it('uses the fallback for direct links and deeper pages', () => {
    expect(backTarget(undefined, fallback)).toEqual({ ...fallback, viaHistory: false })
    expect(backTarget(['book', 'ddia-1e', 'ch', '01'], fallback)).toEqual({ ...fallback, viaHistory: false })
  })
})

describe('legacyRoute', () => {
  it('leaves current routes alone', () => {
    expect(legacyRoute(['book', 'x'])).toEqual(['book', 'x'])
  })
})
