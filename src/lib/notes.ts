import type { CardType, ChapterNotes, CompareTable, QA } from '../db'

/** Pure helpers for editing a chapter's notes page (spec 6.2). Each returns a new value. */

export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list
  const out = [...list]
  ;[out[index], out[to]] = [out[to], out[index]]
  return out
}

export function patchQA(notes: ChapterNotes, id: string, patch: Partial<QA>): ChapterNotes {
  return { ...notes, qa: notes.qa.map((x) => (x.id === id ? { ...x, ...patch } : x)) }
}

export function removeQA(notes: ChapterNotes, id: string): ChapterNotes {
  return { ...notes, qa: notes.qa.filter((x) => x.id !== id) }
}

export function moveQA(notes: ChapterNotes, id: string, delta: -1 | 1): ChapterNotes {
  return { ...notes, qa: moveItem(notes.qa, notes.qa.findIndex((x) => x.id === id), delta) }
}

/** Prefill for "Make card" from a Q&A pair: code if either side has a fenced block. */
export function cardFromQA(qa: QA): { type: CardType; front: string; back: string } {
  const hasCode = /```/.test(qa.q) || /```/.test(qa.a)
  return { type: hasCode ? 'code' : 'basic', front: qa.q.trim(), back: qa.a.trim() }
}

// ---------- Compare table ----------

export function emptyCompare(): CompareTable {
  return { columns: ['', ''], rows: [{ label: '', cells: ['', ''] }, { label: '', cells: ['', ''] }] }
}

export function addColumn(t: CompareTable): CompareTable {
  return { columns: [...t.columns, ''], rows: t.rows.map((r) => ({ ...r, cells: [...r.cells, ''] })) }
}

export function removeColumn(t: CompareTable, i: number): CompareTable {
  return {
    columns: t.columns.filter((_, j) => j !== i),
    rows: t.rows.map((r) => ({ ...r, cells: r.cells.filter((_, j) => j !== i) })),
  }
}

export function addRow(t: CompareTable): CompareTable {
  return { ...t, rows: [...t.rows, { label: '', cells: t.columns.map(() => '') }] }
}

export function removeRow(t: CompareTable, i: number): CompareTable {
  return { ...t, rows: t.rows.filter((_, j) => j !== i) }
}

export function setColumn(t: CompareTable, i: number, v: string): CompareTable {
  return { ...t, columns: t.columns.map((c, j) => (j === i ? v : c)) }
}

export function setRowLabel(t: CompareTable, r: number, v: string): CompareTable {
  return { ...t, rows: t.rows.map((row, j) => (j === r ? { ...row, label: v } : row)) }
}

export function setCell(t: CompareTable, r: number, c: number, v: string): CompareTable {
  return {
    ...t,
    rows: t.rows.map((row, j) => {
      if (j !== r) return row
      const cells = t.columns.map((_, k) => row.cells[k] ?? '')
      cells[c] = v
      return { ...row, cells }
    }),
  }
}
