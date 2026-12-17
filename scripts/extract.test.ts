// Fixtures are generated here with our own text, so no book is ever committed.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import JSZip from 'jszip'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chapterNumber, extract, extractPdf, htmlToText, NeedStartsError, sourcesDir, splitSections, type TocFile } from './extract.ts'

// ---------- Fixture builders ----------

const xhtml = (body: string) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>x</title><style>p{}</style></head><body>${body}</body></html>`

const words = (n: number, seed: string) => Array.from({ length: n }, (_, i) => `${seed}${i}`).join(' ')

async function epub3(): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip')
  zip.file('META-INF/container.xml', `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><manifest>
      <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      <item id="cover" href="text/cover.xhtml" media-type="application/xhtml+xml"/>
      <item id="pref" href="text/preface.xhtml" media-type="application/xhtml+xml"/>
      <item id="p1" href="text/part1.xhtml" media-type="application/xhtml+xml"/>
      <item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
      <item id="c1b" href="text/ch1b.xhtml" media-type="application/xhtml+xml"/>
      <item id="c23" href="text/ch2-3.xhtml" media-type="application/xhtml+xml"/>
      <item id="idx" href="text/index.xhtml" media-type="application/xhtml+xml"/>
    </manifest><spine><itemref idref="cover"/><itemref idref="pref"/><itemref idref="p1"/><itemref idref="c1"/><itemref idref="c1b"/><itemref idref="c23"/><itemref idref="idx"/></spine></package>`,
  )
  zip.file(
    'OEBPS/nav.xhtml',
    xhtml(`<nav epub:type="landmarks"><ol><li><a href="text/cover.xhtml">Cover</a></li></ol></nav>
    <nav epub:type="toc"><h1>Contents</h1><ol>
      <li><a href="text/preface.xhtml">Preface</a></li>
      <li><a href="text/part1.xhtml">Part I. Basics</a><ol>
        <li><a href="text/ch1.xhtml">1. Starting Out</a><ol><li><a href="text/ch1.xhtml#s1">A Section</a></li></ol></li>
        <li><a href="text/ch2-3.xhtml#ch2">2. Moving &amp; Shaking</a></li>
        <li><a href="text/ch2-3.xhtml#ch3">3. Wrapping Up</a></li>
      </ol></li>
      <li><a href="text/index.xhtml">Index</a></li>
    </ol></nav>`),
  )
  zip.file('OEBPS/text/cover.xhtml', xhtml('<p>COVER PAGE</p>'))
  zip.file('OEBPS/text/preface.xhtml', xhtml(`<h1>Preface</h1><p>Why this book. ${words(20, 'pre')}</p>`))
  zip.file('OEBPS/text/part1.xhtml', xhtml('<h1>Part I. Basics</h1><p>PART INTRO</p>'))
  zip.file(
    'OEBPS/text/ch1.xhtml',
    xhtml(`<section><h1>Chapter 1. Starting Out</h1><p>First   paragraph
    with <em>emphasis</em> and <code>inline()</code> code.</p>
    <h2 id="s1">A Section</h2><ul><li>one</li><li>two</li></ul>
    <pre><code class="language-python">def f(x):
    return x  &lt; 2
</code></pre>
    <figure><img src="a.png" alt="A diagram"/></figure><p>${words(200, 'one')}</p></section>`),
  )
  zip.file('OEBPS/text/ch1b.xhtml', xhtml('<p>CHAPTER ONE CONTINUES</p>'))
  zip.file(
    'OEBPS/text/ch2-3.xhtml',
    xhtml(`<div id="ch2"><h1>2. Moving &amp; Shaking</h1><p>${words(400, 'two')}</p></div><div><h1 id="ch3">3. Wrapping Up</h1><p>${words(100, 'three')}</p></div>`),
  )
  zip.file('OEBPS/text/index.xhtml', xhtml('<h1>Index</h1><p>apples, 3</p>'))
  return zip.generateAsync({ type: 'uint8array' })
}

/** An EPUB 2 book. `nav` adds an EPUB 3 nav entry to the manifest: 'missing' leaves its file out, 'empty' ships one with no TOC. */
async function epub2(nav?: 'missing' | 'empty'): Promise<Uint8Array> {
  const zip = new JSZip()
  if (nav === 'empty') zip.file('nav.xhtml', xhtml('<nav epub:type="landmarks"><ol><li><a href="a.html">Start</a></li></ol></nav>'))
  zip.file('mimetype', 'application/epub+zip')
  zip.file('META-INF/container.xml', `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>`)
  zip.file(
    'content.opf',
    `<?xml version="1.0"?><opf:package xmlns:opf="http://www.idpf.org/2007/opf" version="2.0"><opf:manifest>
      <opf:item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>${nav ? '\n      <opf:item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>' : ''}
      <opf:item id="a" href="a.html" media-type="application/xhtml+xml"/>
      <opf:item id="b" href="b.html" media-type="application/xhtml+xml"/>
    </opf:manifest><opf:spine toc="ncx"><opf:itemref idref="a"/><opf:itemref idref="b"/></opf:spine></opf:package>`,
  )
  zip.file(
    'toc.ncx',
    `<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap>
      <navPoint id="n1" playOrder="1"><navLabel><text>Chapter 1 The Beginning</text></navLabel><content src="a.html"/></navPoint>
      <navPoint id="n2" playOrder="2"><navLabel><text>Chapter 2 The End</text></navLabel><content src="b.html"/></navPoint>
    </navMap></ncx>`,
  )
  zip.file('a.html', xhtml(`<h1>The Beginning</h1><p>${words(50, 'a')}</p>`))
  zip.file('b.html', xhtml(`<h1>The End</h1><p>${words(50, 'b')}</p>`))
  return zip.generateAsync({ type: 'uint8array' })
}

interface PdfLine {
  text: string
  mono?: boolean
}
interface PdfOutline {
  title: string
  page: number
  children?: PdfOutline[]
}

/** A minimal valid PDF: Helvetica body text, Courier for code, optional outline. */
function pdf(pages: PdfLine[][], outline?: PdfOutline[]): Uint8Array {
  const objs: string[] = [] // objs[i] is object number i + 1
  const add = (body = '') => objs.push(body)
  const set = (n: number, body: string) => (objs[n - 1] = body)
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`)
  const catalog = add()
  const pagesObj = add()
  const helv = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  const cour = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>')
  const pageNums: number[] = []
  for (const lines of pages) {
    const ops = lines.map((l, i) => `BT /${l.mono ? 'F2' : 'F1'} 11 Tf 72 ${740 - i * 16} Td (${esc(l.text)}) Tj ET`).join('\n')
    const content = add(`<< /Length ${Buffer.byteLength(ops)} >>\nstream\n${ops}\nendstream`)
    pageNums.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${helv} 0 R /F2 ${cour} 0 R >> >> /Contents ${content} 0 R >>`))
  }
  set(pagesObj, `<< /Type /Pages /Kids [${pageNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageNums.length} >>`)
  let outlinesRef = ''
  if (outline) {
    const root = add()
    const build = (items: PdfOutline[], parent: number): number[] => {
      const nums = items.map(() => add())
      items.forEach((it, i) => {
        const kidNums = build(it.children ?? [], nums[i]!)
        const parts = [`/Title (${esc(it.title)})`, `/Parent ${parent} 0 R`, `/Dest [${pageNums[it.page - 1]} 0 R /Fit]`]
        if (i > 0) parts.push(`/Prev ${nums[i - 1]} 0 R`)
        if (i < items.length - 1) parts.push(`/Next ${nums[i + 1]} 0 R`)
        if (kidNums.length) parts.push(`/First ${kidNums[0]} 0 R /Last ${kidNums.at(-1)} 0 R /Count ${kidNums.length}`)
        set(nums[i]!, `<< ${parts.join(' ')} >>`)
      })
      return nums
    }
    const top = build(outline, root)
    set(root, `<< /Type /Outlines /First ${top[0]} 0 R /Last ${top.at(-1)} 0 R /Count ${top.length} >>`)
    outlinesRef = ` /Outlines ${root} 0 R`
  }
  set(catalog, `<< /Type /Catalog /Pages ${pagesObj} 0 R${outlinesRef} >>`)
  let out = '%PDF-1.4\n'
  const offsets: number[] = []
  objs.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out))
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
  })
  const xref = Buffer.byteLength(out)
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new Uint8Array(Buffer.from(out, 'latin1'))
}

const pdfPages: PdfLine[][] = [
  [{ text: 'A Small Book' }, { text: 'Title page' }],
  [{ text: 'Chapter 1' }, { text: 'Getting Going' }, { text: 'Some words about the first idea.' }],
  [{ text: 'Second Thoughts' }, { text: 'More of chapter one here.' }, { text: 'def add(a, b):', mono: true }, { text: '    return a + b', mono: true }, { text: 'Back to prose.' }],
  [{ text: 'Chapter 2' }, { text: 'Keeping On' }, { text: 'The second chapter text.' }],
  [{ text: 'Index' }, { text: 'apples, 2' }],
]

// ---------- Tests ----------

let root: string
const repo = (ignored: boolean) => {
  root = mkdtempSync(join(tmpdir(), 'extract-'))
  execFileSync('git', ['init', '-q'], { cwd: root })
  writeFileSync(join(root, '.gitignore'), ignored ? 'node_modules\nsources/\n' : 'node_modules\n')
  return root
}
const fixture = (name: string, data: Uint8Array) => {
  const dir = join(root, 'fixtures')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, name), data)
  return join(dir, name)
}
const readToc = (bookId: string): TocFile => JSON.parse(readFileSync(join(root, 'sources', bookId, 'toc.json'), 'utf8'))
const readOut = (bookId: string, file: string) => readFileSync(join(root, 'sources', bookId, file), 'utf8')

beforeEach(() => repo(true))
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('chapterNumber', () => {
  it('reads common chapter title styles', () => {
    expect(chapterNumber('1. Reliable, Scalable, and Maintainable Applications')).toBe(1)
    expect(chapterNumber('Chapter 12. The Future of Data Systems')).toBe(12)
    expect(chapterNumber('Chapter 3')).toBe(3)
    expect(chapterNumber('4 Encoding and Evolution')).toBe(4)
    expect(chapterNumber('Preface')).toBeUndefined()
    expect(chapterNumber('Part I. Foundations')).toBeUndefined()
  })
})

describe('splitSections', () => {
  const text = [
    '# Chapter 1. Going',
    words(60, 'intro'),
    'Big Idea',
    words(30, 'big'),
    'Small Part',
    words(20, 'small'),
    'Missing heading is skipped, but Big Idea in prose is not a heading.',
    'Wrap Up',
    words(10, 'wrap'),
    'References',
    words(500, 'ref'),
  ].join('\n')

  it('splits at headings in order, keeps an introduction, and drops trailing references', () => {
    const out = splitSections(text, [
      { title: 'Big Idea', level: 1, page: '4' },
      { title: 'Small Part', level: 2 },
      { title: 'Not In Text', level: 2 },
      { title: 'Wrap Up', level: 1 },
    ], '3')
    expect(out.map((s) => [s.title, s.level, s.words, s.page])).toEqual([
      ['Introduction', 1, 60 + 3, '3'], // the title line counts too
      ['Big Idea', 1, 30, '4'],
      ['Small Part', 2, 20 + 13, undefined],
      ['Wrap Up', 1, 10, undefined],
    ])
  })

  it('matches headings regardless of curly quotes and spacing, and returns nothing when none match', () => {
    expect(splitSections('Intro\nWhat’s  Next\nabc def', [{ title: "What's Next", level: 1 }])).toEqual([{ title: "What's Next", level: 1, words: 2 }])
    expect(splitSections(text, [{ title: 'Nope', level: 1 }])).toEqual([])
  })
})

describe('htmlToText', () => {
  it('keeps code blocks fenced and verbatim, and tidies prose', () => {
    const t = htmlToText(xhtml('<h2>Title</h2><p>a   b\n c <code>x()</code></p><pre>  if (a &lt; b)\n    go()</pre><ol><li>one</li></ol>'))
    expect(t).toBe('## Title\n\na b c `x()`\n\n```\n  if (a < b)\n    go()\n```\n\n- one')
  })
})

describe('EPUB', () => {
  it('splits an EPUB 3 by its nav, following the spine', async () => {
    const file = fixture('book.epub', await epub3())
    const { toc } = await extract(file, 'tiny-1e', { root })
    expect(toc.format).toBe('epub')
    expect(readToc('tiny-1e')).toEqual(toc)
    expect(toc.sections.map((s) => [s.file, s.kind, s.title])).toEqual([
      ['other-01.txt', 'other', 'Preface'],
      ['other-02.txt', 'part', 'Part I. Basics'],
      ['01.txt', 'chapter', '1. Starting Out'],
      ['02.txt', 'chapter', '2. Moving & Shaking'],
      ['03.txt', 'chapter', '3. Wrapping Up'],
      ['other-03.txt', 'other', 'Index'],
    ])
    expect(toc.sections[2]).toMatchObject({ number: 1, group: 'Part I. Basics' })

    const ch1 = readOut('tiny-1e', '01.txt')
    expect(ch1).toContain('First paragraph with emphasis and `inline()` code.')
    expect(ch1).toContain('## A Section') // a nested TOC entry doesn't split the chapter
    expect(ch1).toContain('```python\ndef f(x):\n    return x  < 2\n```')
    expect(ch1).toContain('[Figure: A diagram]')
    expect(ch1).toContain('CHAPTER ONE CONTINUES') // the chapter spans two spine files
    expect(ch1).not.toContain('two0')

    // Two chapters in one file split at their fragment ids.
    const ch2 = readOut('tiny-1e', '02.txt')
    expect(ch2).toContain('two399')
    expect(ch2).not.toContain('three0')
    expect(readOut('tiny-1e', '03.txt')).toContain('three99')
    expect(readOut('tiny-1e', 'other-02.txt')).toContain('PART INTRO')
    for (const f of readdirSync(join(root, 'sources', 'tiny-1e'))) expect(readOut('tiny-1e', f)).not.toContain('COVER PAGE')

    // Word counts and relative lengths.
    const ch = toc.sections.filter((s) => s.kind === 'chapter')
    expect(ch[1]!.words).toBeGreaterThan(ch[0]!.words)
    expect(ch[1]!.relativeLength).toBeGreaterThan(1)
    expect(ch[2]!.relativeLength).toBeLessThan(1)
  })

  it('falls back to the NCX for EPUB 2', async () => {
    const file = fixture('old.epub', await epub2())
    const { toc } = await extract(file, 'old-2e', { root })
    expect(toc.sections.map((s) => s.file)).toEqual(['01.txt', '02.txt'])
    expect(readOut('old-2e', '01.txt')).toContain('a49')
    expect(readOut('old-2e', '02.txt')).toContain('b0')
    expect(readOut('old-2e', '02.txt')).not.toContain('a49')
  })

  it('falls back to the NCX, with a warning, when the listed nav document is missing', async () => {
    const warnings: string[] = []
    const { toc } = await extract(fixture('nonav.epub', await epub2('missing')), 'nonav-1e', { root, warn: (m) => warnings.push(m) })
    expect(toc.sections.map((s) => [s.file, s.title])).toEqual([
      ['01.txt', 'Chapter 1 The Beginning'],
      ['02.txt', 'Chapter 2 The End'],
    ])
    expect(readOut('nonav-1e', '02.txt')).not.toContain('a49')
    expect(warnings).toEqual([expect.stringMatching(/nav\.xhtml.*NCX/)])
  })

  it('falls back to the NCX, with a warning, when the nav document has no table of contents', async () => {
    const warnings: string[] = []
    const { toc } = await extract(fixture('emptynav.epub', await epub2('empty')), 'emptynav-1e', { root, warn: (m) => warnings.push(m) })
    expect(toc.sections.map((s) => s.file)).toEqual(['01.txt', '02.txt'])
    expect(warnings).toEqual([expect.stringMatching(/no table of contents.*NCX/)])
  })

  it('does not warn when the nav document is used', async () => {
    const warnings: string[] = []
    await extract(fixture('book.epub', await epub3()), 'tiny-1e', { root, warn: (m) => warnings.push(m) })
    expect(warnings).toEqual([])
  })

  it('fails clearly when there is no usable table of contents', async () => {
    const zip = await JSZip.loadAsync(await epub2('missing'))
    zip.remove('toc.ncx')
    const file = fixture('notoc.epub', await zip.generateAsync({ type: 'uint8array' }))
    await expect(extract(file, 'notoc-1e', { root })).rejects.toThrow(/no usable table of contents/)
  })

  it('clears an earlier run but leaves other files alone', async () => {
    const dir = join(root, 'sources', 'old-2e')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, '07.txt'), 'stale')
    writeFileSync(join(dir, 'book.epub'), 'keep me')
    await extract(fixture('old.epub', await epub2()), 'old-2e', { root })
    expect(existsSync(join(dir, '07.txt'))).toBe(false)
    expect(readFileSync(join(dir, 'book.epub'), 'utf8')).toBe('keep me')
  })
})

describe('PDF', () => {
  const outline: PdfOutline[] = [
    { title: 'Front', page: 1 },
    { title: 'Part I. Everything', page: 2, children: [{ title: 'Chapter 1. Getting Going', page: 2, children: [{ title: 'Second Thoughts', page: 3 }] }, { title: 'Chapter 2. Keeping On', page: 4 }] },
    { title: 'Index', page: 5 },
  ]

  it('splits by the outline and fences monospaced code', async () => {
    const file = fixture('book.pdf', pdf(pdfPages, outline))
    const { toc } = await extract(file, 'small-1e', { root })
    expect(toc.format).toBe('pdf')
    expect(toc.sections.map((s) => [s.file, s.kind, s.pages])).toEqual([
      ['other-01.txt', 'other', [1, 1]],
      ['other-02.txt', 'part', [2, 2]], // the part starts on the same page as chapter 1
      ['01.txt', 'chapter', [2, 3]],
      ['02.txt', 'chapter', [4, 4]],
      ['other-03.txt', 'other', [5, 5]],
    ])
    const ch1 = readOut('small-1e', '01.txt')
    expect(ch1).toContain('Some words about the first idea.')
    expect(ch1).toContain('```\ndef add(a, b):\n    return a + b\n```\n\nBack to prose.')
    expect(ch1).not.toContain('Keeping On')
    expect(readOut('small-1e', '02.txt')).toContain('The second chapter text.')
    // Outline children become sections; without page labels the page is the PDF page number.
    const sections = toc.sections.find((s) => s.file === '01.txt')!.sections!
    expect(sections.map((s) => [s.title, s.level, s.page])).toEqual([['Second Thoughts', 1, '3']])
    expect(sections[0]!.words).toBeGreaterThan(5)
  })

  it('without an outline, lists chapter pages and asks for --starts', async () => {
    const data = pdf(pdfPages)
    const err = await extractPdf(data).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(NeedStartsError)
    expect((err as NeedStartsError).candidates).toEqual([
      { page: 2, line: 'Chapter 1' },
      { page: 4, line: 'Chapter 2' },
    ])
    expect(existsSync(join(root, 'sources'))).toBe(false)
  })

  it('uses --starts and --end when given', async () => {
    const file = fixture('book.pdf', pdf(pdfPages))
    const { toc } = await extract(file, 'small-1e', { root, starts: [4, 2], end: 4 })
    expect(toc.sections.map((s) => [s.file, s.number, s.pages])).toEqual([
      ['01.txt', 1, [2, 3]],
      ['02.txt', 2, [4, 4]],
    ])
    expect(toc.sections[0]!.title).toBe('Chapter 1. Getting Going')
    expect(readOut('small-1e', '02.txt')).not.toContain('apples')
  })
})

describe('safety', () => {
  it('refuses to run when sources/ is not gitignored', async () => {
    rmSync(root, { recursive: true, force: true })
    repo(false)
    const file = fixture('old.epub', await epub2())
    await expect(extract(file, 'old-2e', { root })).rejects.toThrow(/not gitignored/)
    expect(existsSync(join(root, 'sources'))).toBe(false)
  })

  it('only writes directly inside sources/', () => {
    expect(() => sourcesDir(root, '../escape')).toThrow()
    expect(() => sourcesDir(root, 'a/b')).toThrow()
    expect(() => sourcesDir(root, 'DDIA')).toThrow()
    expect(sourcesDir(root, 'ddia-1e')).toBe(join(root, 'sources', 'ddia-1e'))
  })

  it('this repository ignores sources/', () => {
    expect(() => execFileSync('git', ['check-ignore', '-q', 'sources/probe.txt'], { cwd: join(import.meta.dirname, '..') })).not.toThrow()
  })
})
