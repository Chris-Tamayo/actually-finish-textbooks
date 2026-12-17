// Validates every content pack under content/books/. Errors fail; warnings are for a human to look at.
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { validatePack } from '../src/content/schema.ts'

const root = join(import.meta.dirname, '..', 'content', 'books')
let errors = 0
let warnings = 0
const readJson = (p: string) => {
  try {
    return JSON.parse(readFileSync(p, 'utf8'))
  } catch (e) {
    console.error(`  error  ${p}: invalid JSON (${(e as Error).message})`)
    errors++
    return undefined
  }
}

for (const dir of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())) {
  const base = join(root, dir.name)
  const chaptersDir = join(base, 'chapters')
  const chapters: Record<string, unknown> = {}
  if (existsSync(chaptersDir)) {
    for (const f of readdirSync(chaptersDir).filter((f) => f.endsWith('.json'))) chapters[f] = readJson(join(chaptersDir, f))
  }
  const synthPath = join(base, 'synthesis.json')
  const { pack, issues } = validatePack({
    book: readJson(join(base, 'book.json')),
    chapters,
    synthesis: existsSync(synthPath) ? readJson(synthPath) : undefined,
  })
  if (pack && pack.book.id !== dir.name) issues.push({ level: 'error', where: 'book.json', message: `id ${pack.book.id} must match folder name ${dir.name}` })
  const cards = pack ? Object.values(pack.chapters).reduce((n, c) => n + (c?.cards.filter((x) => !x.retired).length ?? 0), 0) : 0
  console.log(`${dir.name}: ${pack ? `${pack.book.chapters.length} chapters, ${Object.keys(pack.chapters).length} with content, ${cards} cards` : 'INVALID'}`)
  for (const i of issues) {
    console.log(`  ${i.level === 'error' ? 'error  ' : 'warning'} ${i.where}: ${i.message}`)
    if (i.level === 'error') errors++
    else warnings++
  }
}

console.log(`\n${errors} error(s), ${warnings} warning(s)`)
process.exit(errors ? 1 : 0)
