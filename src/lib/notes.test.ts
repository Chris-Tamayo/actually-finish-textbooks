import { describe, expect, it } from 'vitest'
import { emptyNotes } from '../store'
import * as n from './notes'

describe('notes helpers', () => {
  const base = { ...emptyNotes('b', '01'), qa: [{ id: 'a', q: 'A?', a: '1' }, { id: 'b', q: 'B?', a: '2' }, { id: 'c', q: 'C?', a: '3' }] }

  it('reorders, edits and deletes Q&A pairs', () => {
    expect(n.moveQA(base, 'b', -1).qa.map((x) => x.id)).toEqual(['b', 'a', 'c'])
    expect(n.moveQA(base, 'c', 1).qa.map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(n.moveQA(base, 'a', -1).qa).toEqual(base.qa)
    expect(n.patchQA(base, 'b', { a: 'two' }).qa[1]).toEqual({ id: 'b', q: 'B?', a: 'two' })
    expect(n.removeQA(base, 'a').qa.map((x) => x.id)).toEqual(['b', 'c'])
  })

  it('prefills a card from a pair, as code when there is a fenced block', () => {
    expect(n.cardFromQA({ id: 'x', q: ' What is a WAL? ', a: 'An append-only log.' })).toEqual({ type: 'basic', front: 'What is a WAL?', back: 'An append-only log.' })
    expect(n.cardFromQA({ id: 'x', q: 'Output?', a: '```js\n1\n```' }).type).toBe('code')
  })

  it('edits a compare table and keeps cells aligned with columns', () => {
    let t = n.emptyCompare()
    t = n.setColumn(t, 0, 'Writes')
    t = n.setRowLabel(t, 0, 'B-tree')
    t = n.setCell(t, 0, 0, 'in place')
    t = n.addColumn(t)
    expect(t.columns).toEqual(['Writes', '', ''])
    expect(t.rows.every((r) => r.cells.length === 3)).toBe(true)
    t = n.removeColumn(t, 1)
    expect(t.rows[0]).toEqual({ label: 'B-tree', cells: ['in place', ''] })
    t = n.addRow(t)
    expect(t.rows).toHaveLength(3)
    t = n.removeRow(t, 0)
    expect(t.rows[0].label).toBe('')
  })
})
