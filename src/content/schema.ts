import { z } from 'zod'

/** True for a 13-digit ISBN (no hyphens) whose check digit is right. */
export function isIsbn13(s: string): boolean {
  if (!/^97[89]\d{10}$/.test(s)) return false
  const sum = [...s].reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0)
  return sum % 10 === 0
}

const id = z.string().min(1)

/**
 * A heading of a chapter, in reading order, with the words up to the next heading of either level.
 * The list is flat: level 1 headings and their level 2 subheadings. Plans split long chapters here,
 * preferring level 1 boundaries. Order is stable once published, since plans refer to sections by index.
 */
export const SectionRefSchema = z.object({
  title: z.string().min(1),
  level: z.union([z.literal(1), z.literal(2)]).optional(),
  words: z.number().int().positive(),
  /** Printed start page label (may be roman numerals), when the source has one. Display only. */
  page: z.string().min(1).optional(),
})

export const ChapterRefSchema = z.object({
  id,
  number: z.number().int().positive(),
  title: z.string().min(1),
  group: z.string().optional(),
  relativeLength: z.number().positive().optional(),
  /** Whole-chapter word count, for plan pacing. */
  words: z.number().int().positive().optional(),
  sections: z.array(SectionRefSchema).optional(),
})

export const BookSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'book id must be kebab-case, e.g. ddia-1e'),
  title: z.string().min(1),
  subtitle: z.string().optional(),
  authors: z.array(z.string().min(1)).min(1),
  edition: z.string().optional(),
  year: z.number().int().optional(),
  publisher: z.string().optional(),
  /** Print ISBN-13, digits only. Used to load the cover from Open Library at runtime. */
  isbn: z.string().refine(isIsbn13, 'isbn must be a valid ISBN-13, digits only, e.g. 9781449373320').optional(),
  /**
   * Open Library cover id, only for books whose ISBN has no cover there (e.g. a newer edition
   * whose artwork matches an older one). Wins over the ISBN for the cover image.
   */
  coverId: z.number().int().positive().optional(),
  tags: z.array(z.string()).default([]),
  groups: z.array(z.object({ id, title: z.string().min(1) })).default([]),
  chapters: z.array(ChapterRefSchema).min(1),
})

export const CardTypeSchema = z.enum(['basic', 'cloze', 'code', 'compare'])

export const DeckCardSchema = z.object({
  id,
  type: CardTypeSchema,
  front: z.string().min(1),
  back: z.string().default(''),
  keyIdeaId: z.string().optional(),
  tags: z.array(z.string()).default([]),
  retired: z.boolean().optional(),
})

export const QuizItemSchema = z.object({
  id,
  type: z.enum(['mcq', 'short']),
  question: z.string().min(1),
  options: z.array(z.string()).optional(),
  answer: z.string().min(1),
  explanation: z.string().min(1),
  retired: z.boolean().optional(),
})

/**
 * A compare table the author writes for a trade-off chapter (B-tree vs LSM-tree): rows are the options,
 * columns the criteria. Same shape as the user's own table in their notes.
 */
export const CompareTableSchema = z.object({
  id,
  title: z.string().min(1),
  columns: z.array(z.string().min(1)).min(1),
  rows: z.array(z.object({ label: z.string().min(1), cells: z.array(z.string()) })).min(2),
  retired: z.boolean().optional(),
})

export const ChapterContentSchema = z.object({
  chapterId: id,
  weight: z.enum(['core', 'supporting', 'light']),
  /** A short, abstract framing (3 to 4 sentences) shown before reading and before the recall dump. */
  preview: z.string().min(1).optional(),
  summary: z.string().min(1),
  preReadingQuestions: z.array(z.string()).default([]),
  keyIdeas: z.array(z.object({ id, text: z.string().min(1), retired: z.boolean().optional() })).default([]),
  terms: z.array(z.object({ term: z.string().min(1), definition: z.string().min(1) })).default([]),
  cards: z.array(DeckCardSchema).default([]),
  quiz: z.array(QuizItemSchema).default([]),
  applyPrompts: z.array(z.string()).default([]),
  compareTables: z.array(CompareTableSchema).default([]),
})

export const SynthesisSchema = z.object({
  bookId: id,
  items: z
    .array(
      z.object({
        id,
        afterChapter: id,
        chapterIds: z.array(id).min(1),
        prompt: z.string().min(1),
        keyPoints: z.array(z.string()).default([]),
        retired: z.boolean().optional(),
      }),
    )
    .default([]),
})

export type Book = z.infer<typeof BookSchema>
export type ChapterRef = z.infer<typeof ChapterRefSchema>
export type SectionRef = z.infer<typeof SectionRefSchema>
export type ChapterContent = z.infer<typeof ChapterContentSchema>
export type DeckCard = z.infer<typeof DeckCardSchema>
export type QuizItem = z.infer<typeof QuizItemSchema>
export type Synthesis = z.infer<typeof SynthesisSchema>
export type SynthesisItem = Synthesis['items'][number]

export interface BookPack {
  book: Book
  chapters: Record<string, ChapterContent | undefined>
  synthesis: SynthesisItem[]
}

export interface Issue {
  level: 'error' | 'warning'
  where: string
  message: string
}

/** Typical ranges for a core chapter. Outside these we warn so a human looks; we never fail. */
export const TYPICAL = {
  keyIdeas: [3, 12],
  cards: [5, 60],
  quiz: [3, 10],
  summaryWords: [100, 300],
} as const

/** A preview past this many words is turning into a summary. */
export const PREVIEW_MAX_WORDS = 90

/** Cross-file checks the schema alone can't express. Raw inputs are unparsed JSON. */
export function validatePack(raw: {
  book: unknown
  chapters: Record<string, unknown>
  synthesis?: unknown
}): { pack?: BookPack; issues: Issue[] } {
  const issues: Issue[] = []
  const err = (where: string, message: string) => issues.push({ level: 'error', where, message })
  const warn = (where: string, message: string) => issues.push({ level: 'warning', where, message })

  const bookRes = BookSchema.safeParse(raw.book)
  if (!bookRes.success) {
    for (const i of bookRes.error.issues) err('book.json', `${i.path.join('.')}: ${i.message}`)
    return { issues }
  }
  const book = bookRes.data
  const groupIds = new Set(book.groups.map((g) => g.id))
  const chapterIds = new Set<string>()
  for (const c of book.chapters) {
    if (chapterIds.has(c.id)) err('book.json', `duplicate chapter id ${c.id}`)
    chapterIds.add(c.id)
    if (c.group && !groupIds.has(c.group)) err('book.json', `chapter ${c.id} references unknown group ${c.group}`)
    if (c.sections?.length && c.words) {
      const sum = c.sections.reduce((s, x) => s + x.words, 0)
      if (Math.abs(sum - c.words) > 0.1 * c.words) warn('book.json', `chapter ${c.id}: section words add up to ${sum}, but the chapter has ${c.words}`)
    }
  }

  const allIds = new Set<string>()
  const claim = (where: string, itemId: string) => {
    if (allIds.has(itemId)) err(where, `duplicate id ${itemId}`)
    allIds.add(itemId)
  }

  const chapters: Record<string, ChapterContent | undefined> = {}
  for (const [file, data] of Object.entries(raw.chapters)) {
    const where = `chapters/${file}`
    const res = ChapterContentSchema.safeParse(data)
    if (!res.success) {
      for (const i of res.error.issues) err(where, `${i.path.join('.')}: ${i.message}`)
      continue
    }
    const ch = res.data
    if (!chapterIds.has(ch.chapterId)) {
      err(where, `chapterId ${ch.chapterId} is not in book.json`)
      continue
    }
    const prefix = `${book.id}.${ch.chapterId}.`
    const keyIdeaIds = new Set(ch.keyIdeas.map((k) => k.id))
    for (const k of ch.keyIdeas) {
      claim(where, k.id)
      if (!k.id.startsWith(prefix + 'k')) err(where, `key idea id ${k.id} should start with ${prefix}k`)
    }
    for (const c of ch.cards) {
      claim(where, c.id)
      if (!c.id.startsWith(prefix + 'c')) err(where, `card id ${c.id} should start with ${prefix}c`)
      if (c.keyIdeaId && !keyIdeaIds.has(c.keyIdeaId)) err(where, `card ${c.id} references unknown key idea ${c.keyIdeaId}`)
      if (c.type === 'cloze' && !/\{\{c1::.+?\}\}/.test(c.front)) err(where, `cloze card ${c.id} needs {{c1::...}} in front`)
      if (c.type !== 'cloze' && !c.back.trim()) err(where, `card ${c.id} has an empty back`)
    }
    for (const t of ch.compareTables) {
      claim(where, t.id)
      if (!t.id.startsWith(prefix + 't')) err(where, `compare table id ${t.id} should start with ${prefix}t`)
      for (const row of t.rows)
        if (row.cells.length !== t.columns.length) err(where, `compare table ${t.id} row "${row.label}" has ${row.cells.length} cells for ${t.columns.length} columns`)
    }
    for (const q of ch.quiz) {
      claim(where, q.id)
      if (!q.id.startsWith(prefix + 'q')) err(where, `quiz id ${q.id} should start with ${prefix}q`)
      if (q.type === 'mcq' && (!q.options || q.options.length < 2)) err(where, `mcq ${q.id} needs at least 2 options`)
      if (q.type === 'mcq' && q.options && !q.options.includes(q.answer)) err(where, `mcq ${q.id} answer must be one of its options`)
    }
    const activeCards = ch.cards.filter((c) => !c.retired)
    for (const k of ch.keyIdeas.filter((k) => !k.retired)) {
      if (!activeCards.some((c) => c.keyIdeaId === k.id)) warn(where, `key idea ${k.id} has no card`)
    }
    if (ch.preview) {
      const n = ch.preview.split(/\s+/).filter(Boolean).length
      if (n > PREVIEW_MAX_WORDS) warn(where, `preview: ${n} words. Keep it to 3 or 4 sentences (about ${PREVIEW_MAX_WORDS} words at most); the detail belongs in the summary.`)
    }
    if (ch.weight === 'core') {
      const range = (name: string, n: number, [lo, hi]: readonly [number, number]) => {
        if (n < lo || n > hi) warn(where, `${name}: ${n} is outside the typical ${lo} to ${hi} for a core chapter. Fine if the material justifies it.`)
      }
      range('keyIdeas', ch.keyIdeas.length, TYPICAL.keyIdeas)
      range('cards', activeCards.length, TYPICAL.cards)
      range('quiz', ch.quiz.length, TYPICAL.quiz)
      range('summary words', ch.summary.split(/\s+/).filter(Boolean).length, TYPICAL.summaryWords)
    }
    chapters[ch.chapterId] = ch
  }

  let synthesis: SynthesisItem[] = []
  if (raw.synthesis !== undefined) {
    const res = SynthesisSchema.safeParse(raw.synthesis)
    if (!res.success) {
      for (const i of res.error.issues) err('synthesis.json', `${i.path.join('.')}: ${i.message}`)
    } else {
      if (res.data.bookId !== book.id) err('synthesis.json', `bookId ${res.data.bookId} does not match ${book.id}`)
      for (const s of res.data.items) {
        claim('synthesis.json', s.id)
        if (!s.id.startsWith(`${book.id}.s`)) err('synthesis.json', `id ${s.id} should start with ${book.id}.s`)
        for (const c of [s.afterChapter, ...s.chapterIds]) {
          if (!chapterIds.has(c)) err('synthesis.json', `${s.id} references unknown chapter ${c}`)
        }
      }
      synthesis = res.data.items
    }
  }

  if (issues.some((i) => i.level === 'error')) return { issues }
  return { pack: { book, chapters, synthesis }, issues }
}
