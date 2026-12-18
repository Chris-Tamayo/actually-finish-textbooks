# Design system: Calm utility

The look of the site: crisp, quiet and fast to scan, in the spirit of Linear and Things. The UI stays out of the way so the effort goes into reading and recall. Chris picked this direction from four options; the mocks are on the [visual directions canvas](https://claude.ai/artifact/Pvoo5gLZt6F4t3yXfpSftb) (row C, phone and desktop).

Two ideas are borrowed from the other directions:
- **Chapter path** (from Momentum): a book's chapters are a vertical path of check circles you tick off. Ticking chapters off is the main motivation, so it gets the most visual weight on the book page.
- **Code cards** (from Terminal): code on cards and in notes uses a monospace block with syntax colors, and cloze blanks in code are highlighted.

Everything here is implemented as CSS custom properties and classes in `src/styles.css`. Page styles go in `src/pages/<Page>.css` and should only use these tokens, never raw hex values.

## 1. Principles

1. **One obvious next step.** Each screen has at most one primary (filled) button. Everything else is secondary, ghost or a link.
2. **Whitespace and hairlines, not boxes.** Group with spacing and 1px dividers. Use a card only for a thing you can act on as a unit (a book, a note, the review card).
3. **Calm color.** Neutral greys plus one indigo accent. Status colors (green, orange, red) only mark state, never decorate.
4. **Progress you can see.** Bars, check circles and the chapter path show progress. No confetti, badges or leaderboards. The streak is a small chip on Today, nothing more.
5. **Same site, two widths.** It's one responsive website: phone first, then a sidebar layout from 768px up. No separate app.
6. **Accessible as a baseline.** Text contrast 4.5:1 or more, touch targets 44px or more, every control a real `<button>`, `<a>`, `<input>` or `<label>`, and visible focus rings.

## 2. Tokens

All tokens live in `:root` in `src/styles.css`, with dark values under `prefers-color-scheme: dark`. The old token names (`--bg`, `--surface`, `--text`, `--muted`, `--border`, `--accent`, `--accent-soft`, `--good`, `--warn`, `--bad` and their `-soft` versions) are kept, so pages already written keep working.

### Color

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#FFFFFF` | `#111113` | Page background |
| `--surface` | `#FFFFFF` | `#18181B` | Cards, inputs |
| `--surface-2` | `#F7F7F9` | `#1C1C20` | Sidebar, quiet panels (plan summary, review background) |
| `--sunken` | `#F4F4F6` | `#26262B` | Segmented control track, code blocks, chips |
| `--text` | `#18181B` | `#EDEDF0` | Body text, headings |
| `--muted` | `#6B6B76` | `#A0A0AB` | Secondary text, labels (5.3:1 on white) |
| `--border` | `#E6E6EA` | `#2E2E34` | Card borders, inputs |
| `--border-strong` | `#C4C4CC` | `#45454D` | Empty check circles, input hover |
| `--divider` | `#F0F0F3` | `#232328` | Row separators inside lists |
| `--accent` | `#5B5BD6` | `#8B8BF0` | Primary buttons, active nav, done check circles, progress |
| `--accent-strong` | `#4F4FC8` | `#A5A5F5` | Links and accent text (6:1 on white) |
| `--accent-soft` | `#ECECFB` | `#26264A` | Active nav background, current-chapter circle |
| `--accent-tint` | `#9B9BEA` | `#5A5AB8` | "Read" part of a progress bar |
| `--accent-deep` | `#3B3BA8` | `#C4C4FA` | "Solid" part of a progress bar, Solid status text |
| `--good` / `--good-soft` | `#1F7A4D` / `#E3F5E8` | `#3FB950` / `#15301D` | On track, done, Know |
| `--warn` / `--warn-soft` / `--warn-border` | `#B4541A` / `#FFF6EE` / `#F2C9A8` | `#E3A15A` / `#33230F` / `#5C3B17` | Recall check due, missed key idea, behind plan |
| `--bad` / `--bad-soft` | `#C2302B` / `#FDECEC` | `#F47067` / `#3A1715` | Errors, leech flag |
| `--streak` | `#E5762E` | `#F0954F` | The streak flame icon only |

Rules: accent text uses `--accent-strong`, not `--accent`. Status is never shown by color alone: it always comes with a word ("Check due", "On track") or an icon.

### Type

| Token | Value |
|---|---|
| `--font-sans` | `Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif` (Inter if installed, otherwise the system UI font; no web font is loaded) |
| `--mono` | `ui-monospace, 'JetBrains Mono', SFMono-Regular, Menlo, Consolas, monospace` |

| Role | Size / line height | Weight | Notes |
|---|---|---|---|
| Page title (`h1`) | 28px / 1.15 (30px from 768px) | 700 | letter-spacing -0.02em |
| Section title (`h2`) | 17px / 1.3 | 600 | |
| Review card question | 22px / 1.45 | 500 | letter-spacing -0.01em |
| Body | 15px / 1.5 | 400 | Default |
| Body small | 14px / 1.45 | 400 | List rows, card text |
| Caption | 13px / 1.4 | 400 | Meta lines |
| Label (`.label`) | 12px / 1.3 | 600 | Section labels such as "Up next". Uppercase only for group headers in chapter lists ("PART I · FOUNDATIONS") |
| Code | 13px / 1.6, `--mono` | 400 | |

Numbers that change (counts, timers, "6 of 12") use `font-variant-numeric: tabular-nums`.

### Space, radius, elevation, motion

- **Space:** a 4px scale. `--s-1` 4px, `--s-2` 8px, `--s-3` 12px, `--s-4` 16px, `--s-5` 20px, `--s-6` 24px, `--s-8` 32px, `--s-12` 48px. Phone page padding is 20px; desktop is `clamp(16px, 4vw, 48px)`.
- **Radius:** `--r-sm` 6px (kbd, small chips), `--r-md` 8px (buttons, inputs, segmented control), `--r-lg` 12px (cards), `--r-xl` 16px (review card), `--r-pill` 999px.
- **Elevation:** cards are flat (border only). Two shadows exist: `--shadow-raise` for the review card, and `--shadow-seg` for the selected segment.
- **Motion:** 150ms ease-out for hover and press, 300ms for progress bar width. All transitions turn off under `prefers-reduced-motion: reduce`.

## 3. Layout and responsiveness

One markup, two layouts, switched at **768px**:

| | Phone (< 768px) | Laptop (≥ 768px) |
|---|---|---|
| Navigation | Bottom tab bar, fixed: Today, Library, Review, Settings, each icon plus label, 56px tall plus the safe-area inset | Left sidebar, 220px: brand, the same four items, sync status at the bottom |
| Content | One column, 20px side padding, bottom padding clears the tab bar | Content column max 1120px; pages split into a main column and a side column with `flex-wrap`, so they stack again on narrow windows |
| Review count | Small number on the Review tab | Number on the right of the Review item |

Rules for page authors:
- Build with flex and `flex-wrap` or `grid` with `minmax()`, never fixed widths. A two-column page is `display: flex; flex-wrap: wrap; gap: 24px`, main column `flex: 3 1 420px`, side column `flex: 2 1 300px`.
- Book-card grids use `grid-template-columns: repeat(auto-fill, minmax(300px, 1fr))`.
- Wide things (compare tables, code) scroll inside their own box with `overflow-x: auto`.
- **Focus screens** (review, quiz, finish flow, recall check) center a single column, max 760px, with their own top bar (End, progress, count). On phones their main buttons stick to the bottom of the screen.
- Check every screen at 375px and 1280px before opening a PR.

## 4. Components

Classes are in `src/styles.css`. React wrappers are in `src/components/ui.tsx` where one exists.

### Buttons (`.btn`)
- `.btn.primary`: indigo fill, white text. One per screen.
- `.btn`: secondary, surface background, 1px border.
- `.btn.ghost`: no border, accent text, for low-weight actions (Edit, Skip).
- `.btn.dark`: near-black fill, used only for **Show answer** on the review card, so revealing reads differently from grading.
- Sizes: default min-height 44px, radius 8px, 15px semibold. `.btn.small` is 32px tall, for inline row actions on desktop only.
- Keyboard hints sit inside the button as `<kbd>` and hide under 600px.

### Card (`.card`, `<Card>`)
Surface, 1px `--border`, radius 12px, padding 16px (20px from 768px), gap 12px. No shadow. A card that is a link gets a hover border of `--border-strong`.

### Section label (`.label`)
12px semibold `--muted`. Sits above a list or card group ("Up next", "Books", "Reading plan").

### List row (`.list-row`)
44px min height, 12px gap, 1px `--divider` between rows. Layout: leading control (check circle or number), title plus optional meta line, trailing value (time, status). Whole row is the link target.

### Check circle (`.check`)
The core progress mark, used in Today's task list and the chapter path. 20 to 24px circle.
- Open: 1.5px `--border-strong` ring.
- Current (Reading): `--accent` ring, `--accent-soft` fill.
- Done: `--accent` fill with a white check. On Today, a done task uses `--good` instead, and its title is struck through in `--muted`.

### Chapter path (`.chapter-path`)
The book page's chapter list. Each chapter is a list row with a check circle; a 2px line runs between the circles, `--accent` through the done chapters and `--border` after. Group headers (parts) are uppercase labels. The trailing status uses words and color: **Solid** (`--accent-deep`), **Recall 2/3** (`--muted`), **Check due** (`--warn`), **Reading** (`--accent-strong`), planned day (`--muted`). Tapping a circle toggles it: an open circle marks the chapter Read, and tapping a done circle unchecks it (no undo toast). Checking a chapter shows a small prompt card above the tab bar: "Recall it now, while it's fresh?" with **Later** (ghost) and **Do recall now** (primary, opens the finish flow). Until its finish flow is done, the chapter shows on Today as a "Recall what you read" task. Tapping the row opens the chapter.

### Progress
- `.bar`: 6px track `--sunken`, radius pill, fill `--accent`.
- Stacked book bar: `--accent-deep` for Solid, then `--accent-tint` for Read, with a small legend.
- Segmented chapter bar (`.segbar`): one 8px cell per chapter, 3px gap. Solid `--accent-deep`, read `--accent-tint`, reading `--accent-soft`, not started `--sunken`.
- Step bar (`.steps`): 4px segments, one per step of a flow (the five after-reading steps), done in `--accent`.

### Segmented control (`.seg`)
A `--sunken` track with radius 8px and 3px padding. The selected segment is `--surface` with `--shadow-seg` and semibold text. Used for Library filters (Reading, Want to read, Finished) and book tabs (Chapters, Reading plan). Built from real buttons or links with `aria-pressed` or `aria-current`.

### Chips and pills (`.pill`)
12px, radius pill. Tones: default (`--accent-soft` / `--accent-strong`), `.good`, `.warn`, `.dim` (`--sunken` / `--muted`). Used for "On track", "new", "my card", card type, and Today's streak chip (flame icon in `--streak` plus "9 days").

### Week strip (`.week`)
Seven equal cells with weekday initials. Done reading day `--accent` fill, today an `--accent` 2px outline, a planned day a 1px `--border-strong` outline, other days `--sunken`. A day may show its chapter number.

### Review card
- Background of the screen `--surface-2`; the card is `--surface`, radius 16px, `--shadow-raise`, padding 24px.
- Top line: book and chapter (caption, links to the chapter) and the card type pill (Basic, Fill in, Code, Compare).
- Question at 22px. The answer sits below a divider after the flip.
- A star toggle button sits top right (outline star, filled `--warn` when starred), `aria-pressed`.
- Grading is **Know** and **Still learning** (FSRS Good and Again, see PR 6): two equal buttons side by side. Know is `.btn.primary`; Still learning is `.btn` with `--warn` text. Each shows its next interval as a caption ("in 6 days", "in 1 min"). Before the flip, a single `.btn.dark` **Show answer** fills the same spot.
- An optional typed answer field ("Type it out instead") sits under the question; the typed text shows next to the real answer after the flip.
- Progress: a thin `.bar` and "6 of 12" in the top bar.

### Flashcard (`<Flashcard>`, `src/components/Flashcard.tsx`)
A flip card for practice: `--surface`, radius 16px, `--shadow-raise`, a "Question" or "Answer" label top left and a star top right. Tap, Enter or Space flips it with a 400ms 3D turn (none under reduced motion). Both faces share one grid cell, so the card keeps its height when flipped. The back shows the question, a divider and the answer. Once flipped it can be swiped: right is Know (`--good` ring), left is Still learning (`--warn` ring). `compact` is the shorter card at the top of a chapter's Cards tab.

### Code blocks and code cards
- `pre` blocks use `--sunken` background, radius 8px, 12 to 14px padding, 13px `--mono`, and highlight.js colors (GitHub light; dark mode keeps the existing filter).
- A cloze blank inside code is a `--good-soft` box with `--good` text once revealed, and a dashed `--border-strong` box before.
- Code cards carry a "Code" pill in the card's top line.

### Notes: Q&A note card
A `.card` with the question at 17px semibold, the answer at 14px, optional code block, and a trailing **+ Make card** `.btn.small` (or "Card made" in `--muted`). New questions are added with a dashed-border input row.

### Key-idea check row (self-check step)
A `<label>` wrapping a checkbox (`accent-color: var(--accent)`) and the idea text, radius 10px, padding 10px 12px, 1px `--border`. An unticked idea after submit becomes `--warn-soft` with a `--warn-border` border, meaning "missed; its cards move up".

### Inputs
Surface background, 1px `--border` (`--border-strong` on hover), radius 8px, 12px by 14px padding, 15px (16px on phones to avoid iOS zoom). Focus: 2px `--accent` outline with 2px offset. Labels sit above inputs as 12px semibold `--muted`.

### Keyboard hints (`kbd`)
`--mono` 11px, 1px border, radius 4px. Hidden under 600px.

### Empty states
One muted sentence and, when there's a next step, one button ("No books yet. Browse books").

## 5. Screen recipes

Mock references: row C on the canvas.

- **Today** (`#/`): page title and date line, streak chip top right. A reading card (chapter, the day's sections such as "Leaders and Followers → Problems with Replication Lag", day N of M, **Resume** or **Start reading**, and **Done for today**, or **Finished the chapter** on its last day). No reading timer. "Up next": a list of task rows with check circles (Review N cards, Recall what you read, Recall check, Synthesis), each with its time estimate. "Books": one stacked bar per enrolled book with an on-track line. Desktop: session card and tasks in the main column; current book's next chapters and the week strip in the side column.
- **Library** (`#/library`, `#/library/want`, `#/library/finished`): title plus **Browse books** (primary). Segmented control: Reading, Want to read, Finished, each with its count; an empty tab says so in one line with a Browse button. Want to read cards have **Start this book** and a ghost **Remove**.
- **Browse** (`#/library/browse`): crumb back to Library, one intro line, the same book cards with subtitle and year, and **Start this book** (primary) plus **Want to read** (secondary); books already started show their shelf pill and **Open**. A search field appears once there are more than three books. Book cards: cover (`BookCover`: Open Library's large image when the book has a `coverId` or `isbn`, otherwise the book's short name on a solid color; 2:3, soft shadow), title, author, then for started books a stacked bar with "N of M chapters" and the plan status, and a "Next" row (Want to read cards and Browse show "M chapters" instead). Cover width: 88px on phones, 120px from 768px, where cards turn cover-forward: the cover takes its own column and everything else stacks beside it. Book page header: 112px, 160px from 768px. Desktop: card grid, columns at least 340px.
- **Book** (`#/book/:id`): title, author line, segmented control Chapters / Reading plan. Plan summary panel (`--surface-2`): "4 of 12 read", on-track text, segmented chapter bar, next sessions. Then the chapter path. Desktop: chapter path in the main column; plan card and progress card in the side column.
- **Review** (`#/review`): focus screen as described under Review card.
- **Chapter notes** (`#/book/:id/ch/:n`): chapter title and status, then a `--surface-2` panel with **In short** (the short preview) and **Questions to keep in mind**, side by side from 768px, before the reading buttons and tabs. The Cards tab leads with a compact flashcard and **Study N cards** (primary); the card list below shows every answer, no dropdowns.
- **Flashcards** (`#/cards/:bookId/:chapterId`): a full-window stage (Chris picked direction A on the [flashcard mocks](https://claude.ai/artifact/DopSAKn5xUTiMbs6aE7YXa)). No sidebar or tab bar; `--surface-2` background. Top bar: round close button, "12 / 68" over the chapter name, round Shuffle toggle; a 4px progress line under it. One centered card (max 720px, radius 20px, soft shadow, no border), question centered at 28px (22px on phones), "Tap or press Space to flip" at its foot; the back shows the question small and muted over the answer at 20px. Under it, two 64px round sort buttons with their counts ("Still learning · 3" in `--warn`, "Know · 8" in `--good`) and a round Undo between them, then a keyboard hint line (hidden on touch). On phones the card fills the height and the buttons sit at the bottom. Round end: a card with what you know and **Study the N still learning** (primary).
- **Chapter tabs** (Notes, Study, Cards): the Notes tab has Before / During / After steps. Q&A note cards, pre-reading questions, compare table and scratch. Desktop: steps as a left rail, notes in the middle, pre-reading questions and key terms on the right.
- **Finish flow** (`#/finish/...`): focus screen, step bar on top ("Step 2 of 5"), one prompt per step, **Skip** (ghost) and **Next** (primary) in a sticky footer.

## 6. Icons

Inline SVG, 22px in navigation and 16 to 20px elsewhere, 1.8px stroke, `currentColor`, rounded caps. Decorative icons get `aria-hidden="true"`; icon-only buttons get an `aria-label`. No emoji in the UI.

## 7. Checklist for a PR that adds a screen

- Uses tokens and the classes above; no new hex values in page CSS.
- One primary button on the screen.
- Works at 375px and 1280px; nothing overflows; touch targets 44px or more.
- Text contrast 4.5:1 or more in light and dark.
- Keyboard: every action reachable with Tab, focus ring visible.
