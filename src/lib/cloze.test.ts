import { describe, expect, it } from 'vitest'
import { cardSides } from './cloze'

describe('cloze cards', () => {
  it('hide the answer on the front and show it on the back', () => {
    const s = cardSides({ type: 'cloze', front: 'Writes go to the {{c1::leader}} and {{c2::fan out::where?}}.', back: '' })
    expect(s.front).toBe('Writes go to the **[…]** and **[where?]**.')
    expect(s.front).not.toContain('leader')
    expect(s.back).toBe('Writes go to the **leader** and **fan out**.')
  })
  it('append extra back text after the revealed sentence', () => {
    expect(cardSides({ type: 'cloze', front: 'A {{c1::WAL}}', back: 'Write-ahead log.' }).back).toBe('A **WAL**\n\n---\n\nWrite-ahead log.')
  })
  it('leave other card types alone', () => {
    expect(cardSides({ type: 'code', front: '```js\nx\n```', back: 'y' })).toEqual({ front: '```js\nx\n```', back: 'y' })
  })
})
