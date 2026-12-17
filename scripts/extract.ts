// Splits a book (EPUB or PDF) into one text file per chapter, for authoring a content pack.
//
//   npm run extract -- <file> <book-id> [--starts 1,23,57] [--end 410]
//
// Writes sources/<book-id>/NN.txt (NN = chapter number), other-NN.txt for front matter,
// parts and back matter, and toc.json with titles and word counts. Everything it writes is
// under sources/, and it refuses to run unless git ignores that folder.
//
// EPUB: the nav document (EPUB 3) or NCX (EPUB 2) gives the sections; text follows the spine. When the
// nav document is missing from the zip or has no table of contents, the NCX is used, with a warning.
// PDF: the outline (bookmarks) gives the sections. Without one, it lists pages that start with a
// "Chapter" heading and asks for --starts (1-based page indices, as a PDF viewer shows them).
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname, join, posix, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseDocument } from 'htmlparser2'
import JSZip from 'jszip'

// ---------- Types ----------

export type SectionKind = 'chapter' | 'part' | 'other'

export interface Section {
  title: string
  kind: SectionKind
  /** Chapter number, when the title or position gives one. */
  number?: number
  /** Title of the part this chapter sits in, if the book has parts. */
  group?: string
  text: string
}

export interface TocEntry {
  file: string
  title: string
  kind: SectionKind
  number?: number
  group?: string
  words: number
  /** Chapter words over the average chapter, rounded to 0.1. Feeds book.json `relativeLength`. */
  relativeLength?: number
  /** PDF only: 1-based page range. */
  pages?: [number, number]
  /** Chapters only: headings inside the chapter, in reading order, for splitting reading days. */
  sections?: SectionSplit[]
}

/** A heading inside a chapter, from the outline or nav (level 1 = top-level heading). */
export interface Heading {
  title: string
  level: 1 | 2
  /** Printed page label where the heading starts (PDF only). */
  page?: string
}

/** A piece of a chapter's text from one heading to the next. Words sum to the chapter's reading words. */
export interface SectionSplit extends Heading {
  words: number
}

export interface TocFile {
  source: string
  format: 'epub' | 'pdf'
  extractedAt: string
  sections: TocEntry[]
}

/** Thrown when the PDF has no outline: carries the candidate chapter pages for the message. */
export class NeedStartsError extends Error {
  candidates: { page: number; line: string }[]
  constructor(candidates: { page: number; line: string }[]) {
    super('This PDF has no outline (bookmarks). Pass the first page of each chapter with --starts.')
    this.candidates = candidates
  }
}

interface RawSection {
  title: string
  kind: SectionKind
  number?: number
  group?: string
  text: string
  pages?: [number, number]
  headings?: Heading[]
  /** Printed page label of the section's first page (PDF only). */
  startPage?: string
}

// ---------- Shared helpers ----------

export const BOOK_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const CHAPTER_TITLE = /^\s*(?:chapter\s+)?(\d{1,3})(?:[.:)]|\s+[-–—]|\s+(?=\p{L})|\s*$)/iu
const PART_TITLE = /^\s*part\s+([ivxlc]+|\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i

export function chapterNumber(title: string): number | undefined {
  const m = CHAPTER_TITLE.exec(title)
  return m ? Number(m[1]) : undefined
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length
}

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Lines that start end-of-chapter material nobody reads through (O'Reilly-style reference lists). */
const BACK_MATTER = /^(?:#+\s*)?(?:references|notes|bibliography|further reading)$/i
const headingKey = (s: string) => collapse(s.replace(/^#+\s*/, '')).toLowerCase().replace(/[\u2018\u2019]/g, "'")

/**
 * Splits a chapter's text at its headings, found in order as whole lines. Text before the first
 * heading goes to an "Introduction" entry; a trailing references list is left out. Headings that
 * can't be found are dropped, so their text stays with the heading before them.
 */
export function splitSections(text: string, headings: Heading[], startPage?: string): SectionSplit[] {
  const lines = text.split('\n')
  let end = lines.length
  for (let i = lines.length - 1; i > 0; i--) {
    if (BACK_MATTER.test(lines[i]!.trim())) {
      end = i
      break
    }
  }
  const found: { h: Heading; line: number }[] = []
  let from = 0
  for (const h of headings) {
    const key = headingKey(h.title)
    const at = lines.findIndex((l, i) => i >= from && i < end && headingKey(l) === key)
    if (at < 0) continue
    found.push({ h, line: at })
    from = at + 1
  }
  if (found.length === 0) return []
  const out: SectionSplit[] = []
  const words = (a: number, b: number) => countWords(lines.slice(a, b).join('\n'))
  // Skip the chapter's own title lines: only count an introduction with real text.
  const intro = words(0, found[0]!.line)
  if (intro >= 50) out.push({ title: 'Introduction', level: 1, words: intro, ...(startPage && { page: startPage }) })
  for (const [k, f] of found.entries()) {
    const next = k + 1 < found.length ? found[k + 1]!.line : end
    out.push({ ...f.h, words: words(f.line + 1, next) })
  }
  return out
}

function headingsOf<T extends OutlineNode>(node: T, pageOf?: (n: T) => string | undefined): Heading[] {
  const out: Heading[] = []
  const add = (n: T, level: 1 | 2) => {
    const page = pageOf?.(n)
    out.push({ title: n.title, level, ...(page && { page }) })
  }
  for (const c of node.children as T[]) {
    add(c, 1)
    for (const g of c.children as T[]) add(g, 2)
  }
  return out
}

interface OutlineNode {
  title: string
  children: OutlineNode[]
}

/**
 * Picks the outline entries that are sections: the top level, except that a part (a top-level
 * entry whose title says "Part" or whose children are numbered chapters) is replaced by itself
 * plus its children. Deeper entries are headings inside a chapter and don't split the text.
 */
function pickSections<T extends OutlineNode>(top: T[]): { node: T; kind: SectionKind; group?: string }[] {
  const out: { node: T; kind: SectionKind; group?: string }[] = []
  for (const node of top) {
    const kids = node.children as T[]
    const isPart = kids.length > 0 && (PART_TITLE.test(node.title) || kids.some((k) => chapterNumber(k.title) !== undefined))
    if (isPart) {
      out.push({ node, kind: 'part' })
      for (const k of kids) out.push({ node: k, kind: chapterNumber(k.title) !== undefined ? 'chapter' : 'other', group: node.title })
    } else {
      out.push({ node, kind: chapterNumber(node.title) !== undefined ? 'chapter' : 'other' })
    }
  }
  return out
}

/** Numbers the chapters. If titles carry no usable numbers, every section is treated as a chapter in order. */
function finalize(raw: RawSection[]): RawSection[] {
  const chapters = raw.filter((s) => s.kind === 'chapter').map((s) => ({ s, n: chapterNumber(s.title)! }))
  const numbers = chapters.map((c) => c.n)
  if (chapters.length > 0 && new Set(numbers).size === numbers.length) {
    for (const c of chapters) c.s.number = c.n
    return raw
  }
  let n = 0
  // Duplicates (e.g. numbering restarts per part): number the chapters in order.
  if (chapters.length > 0) return raw.map((s) => (s.kind === 'chapter' ? { ...s, number: ++n } : s))
  // No numbered titles at all: treat every non-part section as a chapter, in order.
  return raw.map((s) => (s.kind === 'part' ? s : { ...s, kind: 'chapter', number: ++n }))
}

// ---------- EPUB ----------

interface DomNode {
  type: string
  name?: string
  attribs?: Record<string, string>
  data?: string
  children?: DomNode[]
}

const parse = (xml: string): DomNode => parseDocument(xml, { xmlMode: true, decodeEntities: true }) as unknown as DomNode

/** Local name of a tag, without any namespace prefix ("opf:item" -> "item"). */
const local = (n: DomNode) => (n.name ?? '').replace(/^.*:/, '').toLowerCase()

function* walk(n: DomNode): Generator<DomNode> {
  yield n
  for (const c of n.children ?? []) yield* walk(c)
}

const findAll = (root: DomNode, name: string) => [...walk(root)].filter((n) => n.type === 'tag' && local(n) === name)
const find = (root: DomNode, name: string) => findAll(root, name)[0]
const kids = (n: DomNode, name: string) => (n.children ?? []).filter((c) => c.type === 'tag' && local(c) === name)
const attr = (n: DomNode | undefined, name: string) => {
  if (!n?.attribs) return undefined
  for (const [k, v] of Object.entries(n.attribs)) if (k.replace(/^.*:/, '').toLowerCase() === name) return v
  return undefined
}
const textOf = (n: DomNode): string => (n.type === 'text' ? (n.data ?? '') : (n.children ?? []).map(textOf).join(''))

/** Resolves an href relative to the file it appears in, inside the zip. Returns [path, fragment]. */
function resolveHref(fromFile: string, href: string): [string, string | undefined] {
  const [path, frag] = href.split('#') as [string, string | undefined]
  const full = path ? posix.normalize(posix.join(posix.dirname(fromFile), decodeURIComponent(path))) : fromFile
  return [full, frag ? decodeURIComponent(frag) : undefined]
}

const BLOCK = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'caption', 'dd', 'div', 'dl', 'dt', 'figcaption', 'figure',
  'footer', 'header', 'hr', 'li', 'main', 'ol', 'p', 'section', 'table', 'tbody', 'thead', 'tr', 'ul',
])
const SKIP = new Set(['head', 'script', 'style', 'svg', 'math', 'title'])
const MARK = '\u0000'

/**
 * Converts an XHTML document to plain text: headings as markdown "#", list items as "- ",
 * <pre> as fenced code, inline <code> in backticks, figures as "[Figure: alt]".
 * Elements whose id is in `targets` get a marker so the caller can split at them.
 */
export function htmlToText(xhtml: string, targets: Set<string> = new Set()): string {
  const out: string[] = []
  const block = () => out.push('\n\n')
  const visit = (n: DomNode, inPre: boolean) => {
    if (n.type === 'text') {
      out.push(inPre ? (n.data ?? '') : (n.data ?? '').replace(/\s+/g, ' '))
      return
    }
    if (n.type === 'cdata') {
      for (const c of n.children ?? []) visit(c, inPre)
      return
    }
    if (n.type !== 'tag' && n.type !== 'root') return
    const name = local(n)
    if (SKIP.has(name)) return
    const id = attr(n, 'id')
    if (id && targets.has(id)) out.push(`${MARK}${id}${MARK}`)
    if (name === 'br') {
      out.push('\n')
      return
    }
    if (name === 'img') {
      const alt = collapse(attr(n, 'alt') ?? '')
      if (alt) out.push(`[Figure: ${alt}]`)
      return
    }
    if (name === 'pre') {
      const code = textOf(n).replace(/^\n/, '').replace(/\s+$/, '')
      const lang = /language-([\w+-]+)/.exec(attr(n, 'class') ?? attr(find(n, 'code'), 'class') ?? '')?.[1] ?? ''
      // Keep any id markers inside the block outside the fence.
      for (const inner of walk(n)) {
        const iid = attr(inner, 'id')
        if (inner !== n && iid && targets.has(iid)) out.push(`${MARK}${iid}${MARK}`)
      }
      block()
      out.push(`\n\`\`\`${lang}\n${code}\n\`\`\`\n`)
      block()
      return
    }
    if (name === 'code' && !inPre) {
      const t = collapse(textOf(n))
      if (t) out.push(`\`${t}\``)
      return
    }
    const heading = /^h([1-6])$/.exec(name)
    if (heading) {
      block()
      out.push(`${'#'.repeat(Number(heading[1]))} ${collapse(textOf(n))}`)
      block()
      return
    }
    if (name === 'td' || name === 'th') out.push(' | ')
    const isBlock = BLOCK.has(name)
    if (isBlock) block()
    if (name === 'li') out.push('- ')
    for (const c of n.children ?? []) visit(c, inPre)
    if (isBlock) block()
  }
  visit(parse(xhtml), false)
  return normalize(out.join(''))
}

/** Tidies whitespace outside code fences: trims lines, at most one blank line in a row. */
function normalize(text: string): string {
  const parts = text.split(/(\n```[^\n]*\n[\s\S]*?\n```\n)/)
  return parts
    .map((p, i) =>
      i % 2 === 1
        ? `\n\n${p.trim()}\n\n`
        : p
            .split('\n')
            .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim())
            .join('\n'),
    )
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

interface EpubTocNode extends OutlineNode {
  file: string
  frag?: string
  children: EpubTocNode[]
}

function navToc(navPath: string, nav: DomNode): EpubTocNode[] {
  const navs = findAll(nav, 'nav')
  // An untyped nav can stand in for the TOC, but landmarks and page lists never do.
  const toc =
    navs.find((n) => /\btoc\b/.test(attr(n, 'type') ?? '') || attr(n, 'role') === 'doc-toc') ??
    navs.find((n) => !/\b(?:landmarks|page-list)\b/.test(attr(n, 'type') ?? '') && attr(n, 'role') !== 'doc-pagelist')
  if (!toc) return []
  const list = (ol: DomNode | undefined): EpubTocNode[] =>
    ol
      ? kids(ol, 'li').flatMap((li) => {
          const a = find(li, 'a')
          const sub = list(kids(li, 'ol')[0])
          const href = attr(a, 'href')
          if (!a || !href) return sub // a heading without a link: lift its children
          const [file, frag] = resolveHref(navPath, href)
          return [{ title: collapse(textOf(a)), file, frag, children: sub }]
        })
      : []
  return list(find(toc, 'ol'))
}

function ncxToc(ncxPath: string, ncx: DomNode): EpubTocNode[] {
  const points = (n: DomNode): EpubTocNode[] =>
    kids(n, 'navpoint').map((p) => {
      const label = find(kids(p, 'navlabel')[0] ?? p, 'text')
      const [file, frag] = resolveHref(ncxPath, attr(kids(p, 'content')[0], 'src') ?? '')
      return { title: collapse(label ? textOf(label) : ''), file, frag, children: points(p) }
    })
  const map = find(ncx, 'navmap')
  return map ? points(map) : []
}

export interface EpubOptions {
  /** Told about recoverable problems, such as a nav document the manifest lists but the zip lacks. */
  warn?: (message: string) => void
}

export async function extractEpub(data: Uint8Array, opts: EpubOptions = {}): Promise<RawSection[]> {
  const zip = await JSZip.loadAsync(data)
  const read = async (path: string) => {
    const f = zip.file(path)
    if (!f) throw new Error(`EPUB is missing ${path}`)
    return f.async('string')
  }
  const container = parse(await read('META-INF/container.xml'))
  const opfPath = attr(find(container, 'rootfile'), 'full-path')
  if (!opfPath) throw new Error('EPUB container.xml has no rootfile')
  const opf = parse(await read(opfPath))

  const manifest = new Map<string, { path: string; type: string; props: string }>()
  for (const item of findAll(opf, 'item')) {
    const id = attr(item, 'id')
    const href = attr(item, 'href')
    if (id && href) manifest.set(id, { path: resolveHref(opfPath, href)[0], type: attr(item, 'media-type') ?? '', props: attr(item, 'properties') ?? '' })
  }
  const spineEl = find(opf, 'spine')
  const spine = kids(spineEl ?? opf, 'itemref')
    .filter((r) => attr(r, 'linear') !== 'no')
    .map((r) => manifest.get(attr(r, 'idref') ?? '')?.path)
    .filter((p): p is string => !!p)
  if (spine.length === 0) throw new Error('EPUB spine is empty')

  // EPUB 3 nav first, then EPUB 2 NCX. Some EPUB 3 files list a nav document the zip doesn't hold
  // (or hold under another name), but still ship the NCX: fall back to it instead of failing.
  let toc: EpubTocNode[] = []
  const nav = [...manifest.values()].find((m) => m.props.split(/\s+/).includes('nav'))
  if (nav) {
    if (zip.file(nav.path)) toc = navToc(nav.path, parse(await read(nav.path)))
    else opts.warn?.(`EPUB lists a nav document at ${nav.path} but doesn't contain it; using the NCX instead.`)
  }
  if (toc.length === 0) {
    const ncx = manifest.get(attr(spineEl, 'toc') ?? '') ?? [...manifest.values()].find((m) => m.type === 'application/x-dtbncx+xml')
    if (ncx && zip.file(ncx.path)) toc = ncxToc(ncx.path, parse(await read(ncx.path)))
    if (nav && toc.length > 0 && zip.file(nav.path)) opts.warn?.(`EPUB nav document ${nav.path} has no table of contents; using the NCX instead.`)
  }
  if (toc.length === 0) throw new Error('EPUB has no usable table of contents (nav or NCX)')

  const picked = pickSections(toc).filter((p) => spine.includes(p.node.file))
  if (picked.length === 0) throw new Error('No table-of-contents entry points into the spine')

  // Convert the whole spine to one text, with a marker at each file start and each targeted id.
  const targetsByFile = new Map<string, Set<string>>()
  for (const { node } of picked) {
    if (!node.frag) continue
    if (!targetsByFile.has(node.file)) targetsByFile.set(node.file, new Set())
    targetsByFile.get(node.file)!.add(node.frag)
  }
  let full = ''
  for (const path of spine) {
    const targets = targetsByFile.get(path) ?? new Set<string>()
    const text = htmlToText(await read(path), targets).replace(new RegExp(`${MARK}([^${MARK}]+)${MARK}`, 'g'), (_, id) => `${MARK}${path}#${id}${MARK}`)
    full += `${MARK}${path}${MARK}\n\n${text}\n\n`
  }
  const positionOf = (node: EpubTocNode) => {
    const at = node.frag ? full.indexOf(`${MARK}${node.file}#${node.frag}${MARK}`) : -1
    return at >= 0 ? at : full.indexOf(`${MARK}${node.file}${MARK}`)
  }
  const starts = picked.map((p, i) => ({ ...p, at: positionOf(p.node), i })).sort((a, b) => a.at - b.at || a.i - b.i)
  const strip = (s: string) => normalize(s.replace(new RegExp(`${MARK}[^${MARK}]*${MARK}`, 'g'), ''))
  const raw = starts.map((s, k) => ({
    title: s.node.title,
    kind: s.kind,
    group: s.group,
    text: strip(full.slice(s.at, k + 1 < starts.length ? starts[k + 1]!.at : full.length)),
    ...(s.kind === 'chapter' && { headings: headingsOf(s.node) }),
  }))
  return finalize(raw)
}

// ---------- PDF ----------

interface PdfOutlineNode extends OutlineNode {
  page: number
  children: PdfOutlineNode[]
}

type PdfTask = ReturnType<(typeof import('pdfjs-dist/legacy/build/pdf.mjs'))['getDocument']>
type PdfDoc = Awaited<PdfTask['promise']>

async function loadPdf(data: Uint8Array): Promise<PdfTask> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  return pdfjs.getDocument({ data, useSystemFonts: false, disableFontFace: true, verbosity: 0 })
}

/** Text of one page, line by line. Runs of monospaced lines become fenced code. */
async function pageText(doc: PdfDoc, pageNumber: number): Promise<string> {
  const page = await doc.getPage(pageNumber)
  const content = await page.getTextContent()
  // x and charWidth let code lines get their indentation back: PDFs position text instead of storing spaces.
  const lines: { text: string; mono: boolean; x: number; charWidth: number }[] = []
  let cur = ''
  let mono = true
  let x = 0
  let charWidth = 0
  let y: number | undefined
  const push = () => {
    if (cur.trim()) lines.push({ text: cur.trim(), mono, x, charWidth })
    cur = ''
    mono = true
  }
  for (const item of content.items) {
    if (!('str' in item)) continue
    const iy = item.transform[5] as number
    if (y !== undefined && Math.abs(iy - y) > 1 && cur) push()
    y = iy
    if (item.str) {
      if (!cur.trim()) {
        x = (item.transform[4] as number) + (item.width / Math.max(1, item.str.length)) * (item.str.length - item.str.trimStart().length)
        charWidth = item.width / Math.max(1, item.str.length)
      }
      cur += item.str
      const family = content.styles[item.fontName]?.fontFamily ?? ''
      if (item.str.trim() && !/mono|courier|consol|menlo|code/i.test(`${family} ${item.fontName}`)) mono = false
    }
    if (item.hasEOL) push()
  }
  push()
  const out: string[] = []
  for (let i = 0; i < lines.length; ) {
    if (lines[i]!.mono) {
      const run: typeof lines = []
      while (i < lines.length && lines[i]!.mono) run.push(lines[i++]!)
      const left = Math.min(...run.map((l) => l.x))
      const indent = (l: (typeof lines)[number]) => (l.charWidth > 0 ? ' '.repeat(Math.max(0, Math.round((l.x - left) / l.charWidth))) : '')
      out.push('', '```', ...run.map((l) => indent(l) + l.text), '```', '')
    } else out.push(collapse(lines[i++]!.text))
  }
  return out.join('\n')
}

async function pdfOutline(doc: PdfDoc): Promise<PdfOutlineNode[]> {
  const outline = await doc.getOutline()
  if (!outline?.length) return []
  const pageOf = async (dest: unknown): Promise<number | undefined> => {
    try {
      const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest
      if (!Array.isArray(explicit) || !explicit[0]) return undefined
      const ref = explicit[0]
      return typeof ref === 'number' ? ref + 1 : (await doc.getPageIndex(ref)) + 1
    } catch {
      return undefined
    }
  }
  const convert = async (items: typeof outline): Promise<PdfOutlineNode[]> => {
    const out: PdfOutlineNode[] = []
    for (const it of items) {
      const children = await convert(it.items ?? [])
      const page = (await pageOf(it.dest)) ?? children[0]?.page
      if (page !== undefined) out.push({ title: collapse(it.title), page, children })
    }
    return out
  }
  return convert(outline)
}

/** Pages whose first lines look like a chapter heading, for when there is no outline. */
async function chapterCandidates(doc: PdfDoc): Promise<{ page: number; line: string }[]> {
  const found: { page: number; line: string }[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const head = (await pageText(doc, p)).split('\n').slice(0, 4)
    const line = head.find((l) => /^\s*chapter\s+(\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(l))
    if (line) found.push({ page: p, line: line.trim() })
  }
  return found
}

export interface PdfOptions {
  /** 1-based first page of each chapter. Overrides the outline. */
  starts?: number[]
  /** 1-based last page of the last chapter (default: the last page). */
  end?: number
}

export async function extractPdf(data: Uint8Array, opts: PdfOptions = {}): Promise<RawSection[]> {
  const task = await loadPdf(data)
  const doc = await task.promise
  try {
    const last = Math.min(opts.end ?? doc.numPages, doc.numPages)
    const labels = (await doc.getPageLabels()) ?? undefined
    const label = (page: number) => labels?.[page - 1] || String(page)
    let spans: { title: string; kind: SectionKind; group?: string; start: number; headings?: Heading[] }[]
    if (opts.starts?.length) {
      const starts = [...opts.starts].sort((a, b) => a - b)
      if (starts.some((s) => !Number.isInteger(s) || s < 1 || s > last)) throw new Error(`--starts pages must be between 1 and ${last}`)
      spans = []
      for (const [i, start] of starts.entries()) {
        // Title from the page's first line, plus the next one when the first is just "Chapter N".
        const [first = '', second] = (await pageText(doc, start)).split('\n').map(collapse).filter((l) => l && !l.startsWith('```'))
        const heading = /^chapter\s+\S+$/i.test(first) && second ? `${first}. ${second}` : first
        spans.push({ title: heading.slice(0, 120) || `Chapter ${i + 1}`, kind: 'chapter', start })
      }
    } else {
      const outline = await pdfOutline(doc)
      if (outline.length === 0) throw new NeedStartsError(await chapterCandidates(doc))
      spans = pickSections(outline)
        .map(({ node, kind, group }) => ({
          title: node.title,
          kind,
          group,
          start: node.page,
          ...(kind === 'chapter' && { headings: headingsOf(node, (n) => label(n.page)) }),
        }))
        .filter((s) => s.start <= last)
        .sort((a, b) => a.start - b.start)
    }
    const raw: RawSection[] = []
    for (const [i, s] of spans.entries()) {
      const next = spans[i + 1]?.start
      const end = next === undefined ? last : Math.max(s.start, next - 1)
      const pages: string[] = []
      for (let p = s.start; p <= end; p++) pages.push(await pageText(doc, p))
      raw.push({ title: s.title, kind: s.kind, group: s.group, text: normalize(pages.join('\n\n')), pages: [s.start, end], startPage: label(s.start), ...(s.headings && { headings: s.headings }) })
    }
    if (opts.starts?.length) {
      // Pages given by hand are chapters 1..n in order.
      return raw.map((s, i) => ({ ...s, number: i + 1 }))
    }
    return finalize(raw)
  } finally {
    await task.destroy()
  }
}

// ---------- Output ----------

/** Fails unless git ignores `sources/` in `root`, so extracted text can never be committed by accident. */
export function assertSourcesIgnored(root: string): void {
  try {
    execFileSync('git', ['check-ignore', '-q', 'sources/probe.txt'], { cwd: root, stdio: 'ignore' })
  } catch {
    throw new Error(`Refusing to run: sources/ is not gitignored in ${root} (or this is not a git repository). Add "sources/" to .gitignore.`)
  }
}

export function sourcesDir(root: string, bookId: string): string {
  if (!BOOK_ID.test(bookId)) throw new Error(`Book id "${bookId}" must look like ddia-1e (lowercase letters, digits and dashes)`)
  const sources = resolve(root, 'sources')
  const dir = resolve(sources, bookId)
  const rel = relative(sources, dir)
  if (!rel || rel.startsWith('..') || rel.includes(sep)) throw new Error(`Output ${dir} is not directly inside ${sources}`)
  return dir
}

const pad = (n: number) => String(n).padStart(2, '0')

export function writeSections(dir: string, source: string, format: 'epub' | 'pdf', sections: RawSection[]): TocFile {
  mkdirSync(dir, { recursive: true })
  // Clear files from an earlier run of this script, and nothing else.
  for (const f of readdirSync(dir)) if (/^(?:other-)?\d{2,3}\.txt$/.test(f) || f === 'toc.json') rmSync(join(dir, f))

  const chapterWords = sections.filter((s) => s.kind === 'chapter').map((s) => countWords(s.text))
  const avg = chapterWords.reduce((a, b) => a + b, 0) / (chapterWords.length || 1)
  let other = 0
  const entries: TocEntry[] = sections.map((s) => {
    const file = s.kind === 'chapter' && s.number !== undefined ? `${pad(s.number)}.txt` : `other-${pad(++other)}.txt`
    const words = countWords(s.text)
    const sections = s.kind === 'chapter' && s.headings?.length ? splitSections(s.text, s.headings, s.startPage) : []
    writeFileSync(join(dir, file), `# ${s.title}\n\n${s.text}\n`)
    return {
      file,
      title: s.title,
      kind: s.kind,
      ...(s.number !== undefined && { number: s.number }),
      ...(s.group && { group: s.group }),
      words,
      ...(s.kind === 'chapter' && avg > 0 && { relativeLength: Math.max(0.1, Math.round((words / avg) * 10) / 10) }),
      ...(s.pages && { pages: s.pages }),
      ...(sections.length > 0 && { sections }),
    }
  })
  const toc: TocFile = { source: basename(source), format, extractedAt: new Date().toISOString(), sections: entries }
  writeFileSync(join(dir, 'toc.json'), `${JSON.stringify(toc, null, 2)}\n`)
  return toc
}

export interface ExtractOptions extends PdfOptions, EpubOptions {
  /** Repository root. Defaults to the folder above scripts/. */
  root?: string
}

export async function extract(file: string, bookId: string, opts: ExtractOptions = {}): Promise<{ dir: string; toc: TocFile }> {
  const root = opts.root ?? resolve(import.meta.dirname, '..')
  const dir = sourcesDir(root, bookId)
  assertSourcesIgnored(root)
  if (!existsSync(file)) throw new Error(`No such file: ${file}`)
  const ext = extname(file).toLowerCase()
  const data = new Uint8Array(readFileSync(file))
  let format: 'epub' | 'pdf'
  let sections: RawSection[]
  if (ext === '.epub') {
    format = 'epub'
    sections = await extractEpub(data, { warn: opts.warn })
  } else if (ext === '.pdf') {
    format = 'pdf'
    sections = await extractPdf(data, opts)
  } else throw new Error(`Unsupported file type ${ext || '(none)'}: use an .epub or .pdf`)
  return { dir, toc: writeSections(dir, file, format, sections) }
}

// ---------- CLI ----------

function parseArgs(argv: string[]) {
  const positional: string[] = []
  const opts: PdfOptions = {}
  const pages = (v: string | undefined, flag: string) => {
    if (!v) throw new Error(`${flag} needs a value`)
    const list = v.split(',').map((x) => Number(x.trim()))
    if (list.some((n) => !Number.isInteger(n) || n < 1)) throw new Error(`${flag} takes page numbers like 1,23,57`)
    return list
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    const [flag, inline] = a.split('=', 2) as [string, string | undefined]
    if (flag === '--starts') opts.starts = pages(inline ?? argv[++i], '--starts')
    else if (flag === '--end') opts.end = pages(inline ?? argv[++i], '--end')[0]
    else if (a.startsWith('--')) throw new Error(`Unknown option ${a}`)
    else positional.push(a)
  }
  if (positional.length !== 2) throw new Error('Usage: npm run extract -- <file.epub|file.pdf> <book-id> [--starts 1,23,57] [--end 410]')
  return { file: positional[0]!, bookId: positional[1]!, opts }
}

async function main() {
  try {
    const { file, bookId, opts } = parseArgs(process.argv.slice(2))
    const { dir, toc } = await extract(file, bookId, { ...opts, warn: (m) => console.warn(`Warning: ${m}`) })
    const root = resolve(import.meta.dirname, '..')
    console.log(`Wrote ${toc.sections.length} sections to ${relative(root, dir) || dir}/\n`)
    for (const s of toc.sections) {
      const len = s.relativeLength !== undefined ? `  x${s.relativeLength}` : ''
      const pages = s.pages ? `  pp. ${s.pages[0]}-${s.pages[1]}` : ''
      console.log(`  ${s.file.padEnd(13)} ${s.kind.padEnd(8)} ${String(s.words).padStart(7)} words${len}${pages}  ${s.title}`)
    }
    const empty = toc.sections.filter((s) => s.words < 50 && s.kind === 'chapter')
    if (empty.length) console.log(`\nCheck these near-empty chapters: ${empty.map((s) => s.file).join(', ')}`)
  } catch (e) {
    if (e instanceof NeedStartsError) {
      console.error(e.message)
      if (e.candidates.length) {
        console.error('\nPages that start with a "Chapter" heading:')
        for (const c of e.candidates) console.error(`  page ${String(c.page).padStart(4)}: ${c.line}`)
        console.error(`\nFor example: npm run extract -- <file> <book-id> --starts ${e.candidates.map((c) => c.page).join(',')}`)
      } else console.error('\nNo page starts with a "Chapter" heading. Find the chapter start pages in a PDF viewer.')
      process.exit(2)
    }
    console.error((e as Error).message)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main()
