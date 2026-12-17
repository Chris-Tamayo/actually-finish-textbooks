# Actually Finish Textbooks: Product Spec (v0.2, draft)

Status: **Draft, waiting for Chris's review.** Nothing gets built until this is signed off.
Open questions are marked **Q1, Q2, ...** and collected at the end.

## 1. Problem

Software engineering textbooks (DDIA, SICP, CLRS, Clean Architecture...) are long and dense. The failure modes we're designing against:

1. **Stalling.** You lose momentum in the middle and never finish.
2. **Forgetting.** You finish a chapter, and two weeks later you can't explain it.
3. **Bad notes.** Notes become copy-pasted highlights you never look at again.

The site should make the next step obvious ("read 2.3 today, review 12 cards") and make remembering the default, not an extra chore.

## 2. Principles

- **Software-engineering specific.** Code snippets, diagrams-as-text, "how would I build this" prompts. Not a generic flashcard app. (Q1)
- **Local-first, synced.** The app works offline from a local IndexedDB copy and syncs to a small backend so phone and laptop stay in step. (Q6)
- **Small daily loop.** One "Today" screen. Opening the app should take under 10 seconds to know what to do.
- **Retrieval over re-reading.** Every feature should push you to produce answers from memory, not to look at the book again.
- **Easy to extend and share later.** Clean data model, books as importable JSON "packs" so others could use the same book outlines.

## 3. Core concepts

| Concept | What it is |
|---|---|
| **Book** | A textbook: title, author, edition, Parts and chapters. |
| **Chapter** | A chapter, grouped into Parts. Has a status and a recall stage. Chapter-level only: no pages (ebooks reflow). |
| **Part** | A group of chapters (DDIA has 3). Finishing one triggers a Part review. |
| **Note** | Markdown with fenced code blocks, attached to a book and optionally a chapter. Has a type (see 5.2). |
| **Card** | A flashcard (front/back, markdown + code). Scheduled with spaced repetition. Linked to a chapter. |
| **Plan** | A reading schedule for one book: target finish date and reading days. Unit is the chapter. |
| **Recall check** | A scheduled blank-page recall for a chapter (see 5.3). |
| **Source file** | Your own EPUB/PDF, uploaded privately, split by chapter for AI features (v1.1). |
| **Session** | A logged reading or review sitting (date, duration, what you covered). Powers streaks and stats. |

## 4. Main user flows

### 4.1 First run
1. Land on an empty "Library". One button: **Add DDIA** (seeded), plus **Add a book** (manual).
2. Adding DDIA creates the book with all chapters pre-filled.
3. Immediately offered: **"Make a reading plan?"** → flow 4.2.

### 4.2 Create a reading plan
1. Pick a target finish date (or a pace: "1 chapter a week").
2. Pick reading days (e.g. Mon/Wed/Sat).
3. The app splits the remaining chapters across those days and shows a calendar preview. A long chapter can span several reading days ("Ch 5, day 2 of 3"); you just tick the chapter done when it's done.
4. Save. From now on, **Today** shows "Read: Ch 5 Replication".
5. If you fall behind, the plan shows "3 days behind" and offers **Re-plan** (spread the rest over remaining days) or **Push target date**. No guilt screens.

### 4.3 A reading session (the core loop)
1. From Today, tap **Start reading Ch 5**. Chapter becomes *Reading*.
2. **Before reading (optional, 1 min):** "Skim the headings. Write 2 or 3 questions you expect this chapter to answer." Saved as a *Questions* note.
3. **While reading:** quick-capture notes for the chapter, with a code block button. Can write a card right from a note (select text → "Make card").
4. **After reading (the important part):**
   - **Blank-page recall** (2 to 5 min): write everything you remember *without looking*. Then open the book/notes and mark what you missed. Saved as a *Recall* note.
   - **Explain it simply** (Feynman): a 3 to 5 sentence summary as if to a junior engineer.
   - **Make 3 to 8 cards** from what you missed or found important.
5. Mark chapter *Read*. Session is logged (duration). Recall checks get scheduled (5.3).

### 4.4 Daily review
1. Today shows "**12 cards due**". Tap **Review**.
2. See front → try to answer (optionally type it) → reveal → grade **Again / Hard / Good / Easy**.
3. The scheduler sets the next due date. Session ends with a short summary.
4. Cards you keep failing ("leeches", 4+ lapses) get flagged: "Rewrite this card or re-read the chapter."

### 4.5 Look things up later
- Search across notes and cards.
- Per-book view: chapters with status, notes and cards per chapter, % done, plan status.

## 5. Features in detail

### 5.1 Progress tracking
- Chapter status: **Not started → Reading → Read**.
- Separate **recall stage** per chapter: **Read → Recalled 1/3 → 2/3 → Solid**, advanced by recall checks (5.3).
- Book progress bar by chapters, plus a "retained" bar (chapters at Solid).
- Streak and a simple calendar heatmap of reading + review days.

### 5.2 Notes
- Markdown editor with live preview, syntax-highlighted fenced code blocks (```` ```sql ````, ```` ```go ````).
- Note types, each with a short prompt/template so you're never staring at a blank page:
  - **Notes**: free-form while reading.
  - **Questions**: pre-reading questions, answered after.
  - **Recall**: blank-page recall dump and what you missed.
  - **Summary**: explain-it-simply.
  - **Apply**: "Where have I seen this at work? How would I build it?" SE-specific, ties ideas to real systems.
- Tags (e.g. `#replication`, `#consistency`) that cut across books.

### 5.3 Active recall
Two layers, both scheduled by the app so you never have to remember to review.

**Layer 1: Flashcards (automatic, all chapters forever).**
- Scheduled with **FSRS** via `ts-fsrs`. FSRS predicts the chance you recall each card and shows it when that drops to a target retention (default 90%). Fewer reviews than SM-2 for the same retention.
- Old chapters keep coming back, but rarely: by chapter 10, chapter 1 cards appear every few weeks.
- Daily caps: new cards/day (default 15) and max reviews/day, so a backlog never becomes a wall.
- Card types:
  - **Basic** (Q → A)
  - **Cloze** ("Leader-based replication sends writes to the {{leader}}")
  - **Code** (show code, ask "what's wrong / what does this do / what's the complexity")
  - **Compare** ("LSM-tree vs B-tree: write amplification?")
- **Interleaved review**: due cards from all chapters and books mixed together (better retention than blocked review).

**Layer 2: Chapter recall checks (blank-page recall, fixed expanding schedule).**
- When a chapter is marked Read, checks are scheduled at **+1 day, +7 days, +30 days**. Each completed check advances the recall stage; after the third the chapter is *Solid* and cards carry it from there.
- A check: write everything you remember about the chapter without looking (5 min timer), then compare against your notes (and, in v1.1, an AI comparison against the chapter text) and mark what you missed. Missed items become one-tap card drafts.
- **At most one recall check per day** on Today, oldest due first. Late checks just slide; no penalty.
- **Part review**: finishing all chapters in a Part schedules one synthesis prompt across them ("How do replication, partitioning and transactions interact?").
- **Chapter quiz mode**: drill one chapter's cards regardless of due date (before a re-read or an interview).

### 5.4 Reading plans
- One active plan per book. Target date + reading days → computed schedule, chapter-granular (a chapter can span several days).
- On track / behind / ahead indicator, and Re-plan.
- Plan can include **review days** (e.g. Sunday = no new reading, only recall + cards).

### 5.5 Today dashboard
- Today's reading assignment (from plans).
- Cards due count + Review button.
- Recall check due today (at most one), or a Part review.
- Streak.

### 5.6 AI from your ebook (v1.1)
- Upload your own EPUB (preferred: has a real TOC) or PDF (uses its bookmarks; fallback is manual chapter boundaries). File goes to private storage; never committed, never shared.
- Text is split per chapter and matched to the book's chapters.
- Per chapter the LLM produces **draft** cards (basic, cloze, code, compare) and quiz questions. You accept / edit / reject each; nothing lands in your deck unreviewed (making cards yourself is part of learning).
- **Recall grading**: after a blank-page recall, the LLM compares your text to the chapter and lists key ideas you missed, each with a "make card" button.
- **Chapter quiz**: short-answer questions graded by the LLM, for when cards feel too atomic.
- LLM calls go through a server function holding the API key (Q8), with the chapter text cached so each chapter is processed once.

### 5.7 Data and sync
- Local copy in **IndexedDB** (Dexie) so the app works offline and feels instant.
- Syncs to **Supabase** (Postgres + auth + storage, free tier) for phone + laptop. Single user, last-write-wins per record with `updatedAt` is enough for now. (Q6)
- Installable as a **PWA** on your phone (reviews and recall checks on the go).
- **Export / import** full JSON backup still available.
- **Book packs**: a JSON file format for a book's outline (title, chapters, pages). DDIA ships as the first pack. Later people can share packs.

## 6. Seed content: DDIA

**1st edition (2017)**: 12 chapters in 3 parts. We seed chapter titles and part names only (no book content).

- Part I, Foundations of Data Systems: 1 Reliable, Scalable, and Maintainable Applications · 2 Data Models and Query Languages · 3 Storage and Retrieval · 4 Encoding and Evolution
- Part II, Distributed Data: 5 Replication · 6 Partitioning · 7 Transactions · 8 The Trouble with Distributed Systems · 9 Consistency and Consensus
- Part III, Derived Data: 10 Batch Processing · 11 Stream Processing · 12 The Future of Data Systems

## 7. Tech stack (proposed)

| Choice | Why | Alternatives |
|---|---|---|
| **Vite + React + TypeScript** | Fast, common, easy to extend and for others to contribute | SvelteKit, plain HTML |
| **IndexedDB (Dexie) + Supabase sync** | Offline + two devices; Supabase also hosts auth, file storage and the AI server function | Firebase, self-hosted Postgres, export/import only |
| **LLM: Claude via server function** (v1.1) | Key stays server-side; good at long chapter text | OpenAI, Gemini |
| **EPUB parsing: `epub.js`/JSZip; PDF: `pdf.js`** (v1.1) | Chapter extraction | |
| **Markdown: `marked` + `DOMPurify`, highlight with `highlight.js` or Shiki** | Code snippets are a first-class need | MDX, a rich-text editor |
| **FSRS (`ts-fsrs`)** | Best current spaced repetition | SM-2 |
| **Plain CSS, light/dark** | No framework to learn | Tailwind |
| **Hosting: GitHub Pages** (static front end) | Free; backend is Supabase | Netlify, Vercel |
| **Vitest** for scheduler + plan math | The logic that must be right | |


## 8. Scope

**v1 (MVP):** Library, DDIA seed, manual book add, chapter status + recall stages, notes (all 5 types, markdown + code), basic + cloze cards, FSRS review, chapter recall checks + Part reviews, reading plans with on-track indicator, Today screen, Supabase login + sync, PWA, export/import, GitHub Pages deploy.

**v1.1:** EPUB/PDF upload and chapter split, AI card/quiz drafts, AI recall grading. (Q7)

**Later:** code/compare card types, tags, search, heatmap, leech handling, book packs import, sharing with others.

## 9. Screens

1. **Today**: assignment, cards due, recall checks, streak.
2. **Library**: book cards with progress bars.
3. **Book**: chapter list (status, notes/cards count), plan summary.
4. **Chapter**: notes tabs by type, cards, recall stage, "Start/Finish reading" with the after-reading prompts.
4b. **Recall check**: timer, blank editor, then compare view.
5. **Review**: one card at a time, grade buttons.
6. **Plan editor**: date, days, preview calendar.
7. **Settings**: export/import, theme, review limits (new cards/day).

## 10. Decisions so far

- **D1.** DDIA 1st edition.
- **D2.** Chapter-level tracking only, no page numbers (ebooks reflow).
- **D3.** Phone + laptop, so sync is in v1.
- **D4.** FSRS (proposed; Chris asked what it is, see 5.3).
- **D5.** Two-layer recall: FSRS cards across all chapters + chapter recall checks at +1d/+7d/+30d + Part reviews. Replaces the "Reviewed" status.
- **D6.** No "suggest cards from notes" AI. Instead: AI generates draft cards/quizzes from the uploaded ebook, and grades blank-page recall.
- **D7.** Repo stays public. Book files and generated content are never committed.

## 11. Open questions for Chris

- **Q1. Scope:** SE-specific (code cards, "Apply" notes), but the data model works for any textbook. OK?
- **Q6. Sync backend:** Supabase OK, or prefer Firebase / self-hosting?
- **Q7. AI timing:** core loop in v1, ebook + AI in v1.1 right after? Or AI in v1?
- **Q8. LLM:** Claude with your own API key, or another provider?
- **Q9. Name:** keep "Actually Finish Textbooks"? Alternatives: *Spine*, *Margins*, *Chapterwise*, *ReadDeep*, *Recall.dev*.
