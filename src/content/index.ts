import { validatePack, type BookPack, type ChapterContent, type DeckCard } from './schema'

// Content packs are bundled at build time. Adding a book is just adding files under content/books/.
const bookFiles = import.meta.glob('../../content/books/*/book.json', { eager: true, import: 'default' })
const chapterFiles = import.meta.glob('../../content/books/*/chapters/*.json', { eager: true, import: 'default' })
const synthesisFiles = import.meta.glob('../../content/books/*/synthesis.json', { eager: true, import: 'default' })

function bookDir(path: string) {
  return path.split('/content/books/')[1].split('/')[0]
}

function load(): BookPack[] {
  const packs: BookPack[] = []
  for (const [path, book] of Object.entries(bookFiles)) {
    const dir = bookDir(path)
    const chapters: Record<string, unknown> = {}
    for (const [cp, data] of Object.entries(chapterFiles)) {
      if (bookDir(cp) === dir) chapters[cp.split('/').pop()!] = data
    }
    const synth = Object.entries(synthesisFiles).find(([sp]) => bookDir(sp) === dir)?.[1]
    const { pack, issues } = validatePack({ book, chapters, synthesis: synth })
    if (!pack) {
      console.error(`Content pack ${dir} is invalid`, issues)
      continue
    }
    packs.push(pack)
  }
  return packs.sort((a, b) => a.book.title.localeCompare(b.book.title))
}

export const packs: BookPack[] = load()

export function getPack(bookId: string): BookPack | undefined {
  return packs.find((p) => p.book.id === bookId)
}

export function chapterContent(bookId: string, chapterId: string): ChapterContent | undefined {
  return getPack(bookId)?.chapters[chapterId]
}

export function deckCards(bookId: string, chapterId: string): DeckCard[] {
  return (chapterContent(bookId, chapterId)?.cards ?? []).filter((c) => !c.retired)
}
