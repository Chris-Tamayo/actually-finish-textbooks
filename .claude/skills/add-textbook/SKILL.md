---
name: add-textbook
description: Turn a textbook (EPUB or PDF) that Chris provides into a content pack for this site, or update an existing pack. Use when asked to add a book, author chapter content, or regenerate cards for a book.
---

# Add a textbook content pack

You are authoring shared study content for one textbook. Every book on the site must look and feel the same, so follow this file and `docs/CONTENT_GUIDE.md` exactly. Read both fully before starting. Look at one existing pack in `content/books/` as the reference for tone and depth.

## Inputs
- The book file, placed in `sources/` (gitignored). Never move, copy or commit it anywhere else.
- A book id: `<short-slug>-<edition>`, e.g. `ddia-1e`, `sicp-2e`. Confirm it with Chris.

## Steps (stop at each CHECKPOINT and wait for Chris)

1. **Extract text by chapter:** `npm run extract -- sources/<file> <book-id>`.
   - It writes `sources/<book-id>/NN.txt` per chapter (NN = chapter number, so `01.txt` matches `chapters/01.json`), `other-NN.txt` for front matter, part openers and back matter, and `toc.json` with each section's title, kind, part (`group`), word count and a suggested `relativeLength`.
   - For chapters, `toc.json` also lists `sections`: the headings inside the chapter (outline or nav levels 1 and 2) with `level`, printed `page` (PDF) and `words`. Each entry's words run to the next heading of any level; a leading "Introduction" holds text before the first heading, and a trailing references list is left out.
   - EPUB: sections come from the nav (EPUB 3) or NCX (EPUB 2), text from the spine. If the nav document is missing from the zip or has no table of contents, the script uses the NCX and prints a warning; no hand-patching needed. Parts that the TOC lists flat (as siblings of their chapters) come out ungrouped, so set chapter `group`s by hand. Code blocks are kept as fenced code; figures become `[Figure: alt text]`.
   - PDF: sections come from the outline (bookmarks); monospaced lines become fenced code. If there is no outline, the script lists pages that start with a "Chapter" heading and exits with code 2. Confirm the start pages with Chris, then rerun with `--starts 3,25,61,...` (PDF page indices as a viewer shows them, not printed page numbers) and optionally `--end <last page of the last chapter>` to leave out appendices and the index.
   - Read `toc.json` and spot-check a chapter or two: chapters with near-zero words, or one chapter swallowing the next, mean the TOC pointed somewhere odd. Rerunning replaces the earlier output.
   - The script only writes inside `sources/` and refuses to run if git doesn't ignore it.
2. **Draft `content/books/<book-id>/book.json`**: title, authors, edition, year, `isbn` (print ISBN-13, digits only, for the cover; never commit a cover image; if `https://openlibrary.org/isbn/<isbn>.json` shows no `covers`, find an edition of the same work with matching artwork and set its cover id as `coverId`), groups (only if the book has parts), chapters with number and exact title, optional `relativeLength` from word counts, and for each chapter `sections` copied from `toc.json` plus `words` as the sum of their words (reading plans split long chapters at these). Once published, keep section order stable: plans refer to sections by index.
   Skip front matter, appendices, index and glossary unless Chris wants them.
   **CHECKPOINT 1:** show Chris the chapter list.
3. **Author two sample chapters** (chapter 1 and one mid-book chapter) as `chapters/NN.json`, following the content guide.
   **CHECKPOINT 2:** Chris reviews. Apply feedback to the guide itself if it's a general rule, so later books get it too.
4. **Author the remaining chapters**, one per turn or one per subagent, reading only that chapter's text. Re-read the content guide before each.
5. **Write `synthesis.json`**: one prompt at the end of each group, or every 3 to 4 chapters if no groups, plus one whole-book prompt.
6. **Self-review each chapter file** against the checklist at the end of the content guide, especially the copyright rules.
7. **Validate:** `npm run validate-content`. Fix every error.
8. **Open a PR** titled "Add <book title> content" with chapter count, card count, and anything Chris should look at.

## Updating an existing pack
- Never change or reuse an existing `id`. Users' review history is keyed on it.
- To fix a card, edit it in place, same id. To remove one, set `"retired": true`.
- New items get new ids following the id scheme in the content guide.

## Never
- Commit anything under `sources/`, or any EPUB/PDF.
- Copy sentences, figures, tables or code listings from the book.
- Invent facts the chapter doesn't support. If unsure, leave it out.
