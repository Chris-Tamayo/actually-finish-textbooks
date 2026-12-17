import { describe, expect, it } from 'vitest'
import { contentWords, overlap, similarCards } from './similar'

const cards = [
  { id: 'c1', front: 'Why are LSM-trees fast for writes?', back: 'Writes are sequential appends to a memtable and a log.' },
  { id: 'c2', front: 'What does a B-tree store in each page?', back: 'Keys and references to child pages.' },
  { id: 'c3', front: 'In an {{c1::SSTable}}, keys are sorted.', back: '' },
  { id: 'c4', front: 'What is compaction?', back: 'Merging segments and dropping overwritten values.' },
  { id: 'c5', front: 'What is write amplification?', back: 'One write to the database causing several writes to disk.' },
]

describe('contentWords', () => {
  it('drops filler words, markdown and cloze markers, and folds plurals', () => {
    expect([...contentWords('Why are the **LSM-trees** fast for {{c1::writes}}?')]).toEqual(['lsm', 'tree', 'fast', 'write'])
    expect(contentWords('replicas copies')).toEqual(new Set(['replica', 'copy']))
  })
})

describe('overlap', () => {
  it('is 1 for the same words and 0 for none shared', () => {
    expect(overlap(new Set(['a1', 'b1']), new Set(['b1', 'a1'])).score).toBe(1)
    expect(overlap(new Set(['a1']), new Set(['b1'])).score).toBe(0)
    expect(overlap(new Set(), new Set(['b1'])).score).toBe(0)
  })
})

describe('similarCards', () => {
  it('finds a rephrased question', () => {
    expect(similarCards({ q: 'What makes LSM trees fast at writing data?', a: '' }, cards).map((c) => c.id)).toEqual(['c1'])
  })

  it('matches on the answer too, through front plus back', () => {
    const hits = similarCards({ q: 'Why so quick?', a: 'Sequential appends to the memtable and log' }, cards)
    expect(hits.map((c) => c.id)).toContain('c1')
  })

  it('matches a cloze card on its hidden word', () => {
    expect(similarCards({ q: 'How are keys ordered in an SSTable?', a: 'Sorted' }, cards).map((c) => c.id)).toContain('c3')
  })

  it('returns nothing for an unrelated question, or one sharing a single common word', () => {
    expect(similarCards({ q: 'How does leader election work in Raft?', a: 'Randomized timeouts.' }, cards)).toEqual([])
    expect(similarCards({ q: 'What page size do SSDs use for reads?', a: '4 KB usually.' }, cards)).toEqual([])
  })

  it('returns at most three, best first', () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ id: `m${i}`, front: `What is compaction ${'x'.repeat(i + 2)}?`, back: '' }))
    const hits = similarCards({ q: 'What is compaction?', a: '' }, [...many, cards[3]])
    expect(hits).toHaveLength(3)
    expect(hits[0].id).toBe('c4')
  })
})
