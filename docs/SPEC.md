# Actually Finish Textbooks: Product Spec (v0.1, draft)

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
- **Local-first.** Data lives in your browser. No account, no server. Export/import a JSON file for backups and moving machines.
- **Small daily loop.** One "Today" screen. Opening the app should take under 10 seconds to know what to do.
- **Retrieval over re-reading.** Every feature should push you to produce answers from memory, not to look at the book again.
- **Easy to extend and share later.** Clean data model, books as importable JSON "packs" so others could use the same book outlines.

## 3. Core concepts

| Concept | What it is |
|---|---|
| **Book** | A textbook: title, author, edition, ordered list of sections. |
| **Section** | A chapter or sub-chapter. Has a status and optional page range. (Q3) |
| **Note** | Markdown with fenced code blocks, attached to a book and optionally a section. Has a type (see 5.2). |
| **Card** | A flashcard (front/back, markdown + code). Scheduled with spaced repetition. Linked to a section. |
| **Plan** | A reading schedule for one book: target finish date, which days you read, how much per session. |
| **Session** | A logged reading or review sitting (date, duration, what you covered). Powers streaks and stats. |

## 4. Main user flows

### 4.1 First run
1. Land on an empty "Library". One button: **Add DDIA** (seeded), plus **Add a book** (manual).
2. Adding DDIA creates the book with all chapters pre-filled.
3. Immediately offered: **"Make a reading plan?"** → flow 4.2.

### 4.2 Create a reading plan
1. Pick a target finish date (or a pace: "1 chapter a week").
2. Pick reading days (e.g. Mon/Wed/Sat).
3. The app splits the remaining chapters (or pages, Q3) across those days and shows a calendar preview.
4. Save. From now on, **Today** shows "Read: Ch 5 Replication (pp. 151 to 197)".
5. If you fall behind, the plan shows "3 days behind" and offers **Re-plan** (spread the rest over remaining days) or **Push target date**. No guilt screens.

### 4.3 A reading session (the core loop)
1. From Today, tap **Start reading Ch 5**. Section becomes *Reading*.
2. **Before reading (optional, 1 min):** "Skim the headings. Write 2 or 3 questions you expect this chapter to answer." Saved as a *Questions* note.
3. **While reading:** quick-capture notes for the section, with a code block button. Can write a card right from a note (select text → "Make card").
4. **After reading (the important part):**
   - **Blank-page recall** (2 to 5 min): write everything you remember *without looking*. Then open the book/notes and mark what you missed. Saved as a *Recall* note.
   - **Explain it simply** (Feynman): a 3 to 5 sentence summary as if to a junior engineer.
   - **Make 3 to 8 cards** from what you missed or found important.
5. Mark section *Read*. Session is logged (duration, pages).

### 4.4 Daily review
1. Today shows "**12 cards due**". Tap **Review**.
2. See front → try to answer (optionally type it) → reveal → grade **Again / Hard / Good / Easy**.
3. The scheduler sets the next due date. Session ends with a short summary.
4. Cards you keep failing ("leeches", 4+ lapses) get flagged: "Rewrite this card or re-read the section."

### 4.5 Look things up later
- Search across notes and cards.
- Per-book view: chapters with status, notes and cards per chapter, % done, plan status.

## 5. Features in detail

### 5.1 Progress tracking
- Section statuses: **Not started → Reading → Read → Reviewed**. "Reviewed" means you came back after a few days and did a recall pass. (Q4)
- Book progress bar (by sections, or pages if available).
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
- **Flashcards** with spaced repetition. Proposed algorithm: **FSRS** (modern, what Anki uses now) via the `ts-fsrs` library, fallback SM-2 if we want zero dependencies. (Q5)
- Card types:
  - **Basic** (Q → A)
  - **Cloze** ("Leader-based replication sends writes to the {{leader}}")
  - **Code** (show code, ask "what's wrong / what does this do / what's the complexity")
  - **Compare** ("LSM-tree vs B-tree: write amplification?")
- **Interleaved review**: due cards from all books mixed together (better retention than blocked review).
- **Chapter quiz mode**: drill one chapter's cards regardless of due date (before a re-read or an interview).

### 5.4 Reading plans
- One active plan per book. Target date + reading days → computed schedule.
- On track / behind / ahead indicator, and Re-plan.
- Plan can include **review days** (e.g. Sunday = no new reading, only recall + cards).

### 5.5 Today dashboard
- Today's reading assignment (from plans).
- Cards due count + Review button.
- "Recall check due": sections you read 3+ days ago and haven't recalled since. (Drives the *Reviewed* status.)
- Streak.

### 5.6 Data
- Stored in **IndexedDB** (via `idb` or Dexie). Bigger and sturdier than localStorage.
- **Export / import** full JSON backup. Reminder to back up weekly.
- **Book packs**: a JSON file format for a book's outline (title, chapters, pages). DDIA ships as the first pack. Later people can share packs.

## 6. Seed content: DDIA

Chapters are seeded from the book's table of contents. Which edition? (Q2)
- **1st edition (2017)**: 12 chapters in 3 parts (Foundations, Distributed Data, Derived Data).
- **2nd edition (2026, Kleppmann & Riccomini)**: 14 chapters, restructured.

We seed chapter titles and part names only (no book content). Page ranges optional.

## 7. Tech stack (proposed)

| Choice | Why | Alternatives |
|---|---|---|
| **Vite + React + TypeScript** | Fast, common, easy to extend and for others to contribute | SvelteKit, plain HTML |
| **IndexedDB (Dexie)** | Local-first, handles lots of notes | localStorage (simpler, 5MB cap) |
| **Markdown: `marked` + `DOMPurify`, highlight with `highlight.js` or Shiki** | Code snippets are a first-class need | MDX, a rich-text editor |
| **FSRS (`ts-fsrs`)** | Best current spaced repetition | SM-2 |
| **Plain CSS, light/dark** | No framework to learn | Tailwind |
| **Hosting: GitHub Pages** (static) | Free, no server since data is local | Netlify, Vercel |
| **Vitest** for scheduler + plan math | The logic that must be right | |

Sync across devices is **out of scope for v1** (export/import only). (Q6)

## 8. Scope

**v1 (MVP):** Library, DDIA seed, manual book add, section statuses, notes (all 5 types, markdown + code), basic + cloze cards, FSRS review, reading plans with on-track indicator, Today screen, export/import, GitHub Pages deploy.

**Later:** code/compare card types, tags, search, heatmap, leech handling, book packs import, PWA/offline install, multi-device sync, AI-generated card suggestions from your notes (Q7), sharing.

## 9. Screens

1. **Today**: assignment, cards due, recall checks, streak.
2. **Library**: book cards with progress bars.
3. **Book**: chapter list (status, notes/cards count), plan summary.
4. **Section**: notes tabs by type, cards, "Start/Finish reading" with the after-reading prompts.
5. **Review**: one card at a time, grade buttons.
6. **Plan editor**: date, days, preview calendar.
7. **Settings**: export/import, theme, review limits (new cards/day).

## 10. Open questions for Chris

- **Q1. Scope:** SE-specific as above (code cards, "Apply" notes), but the data model works for any textbook. OK?
- **Q2. DDIA edition:** which one are you reading, 1st or 2nd?
- **Q3. Granularity:** track chapters only, or chapters plus sub-sections (e.g. 5.1 Leaders and Followers)? Do you want page numbers so plans can be "pp. 151 to 175" instead of whole chapters? Sub-sections make sessions smaller and plans more realistic, but need more data entry.
- **Q4. "Reviewed" status:** keep it (encourages a recall pass days later) or just Not started / Reading / Read?
- **Q5. Spaced repetition:** FSRS (better, one small library) or SM-2 (simpler, classic Anki)?
- **Q6. Devices:** do you read on one computer, or do you need phone + laptop? If both, sync moves up in priority.
- **Q7. AI help:** want "suggest cards from my notes" or "quiz me on this chapter" using an LLM later? Needs an API key, so not v1.
- **Q8. Public repo:** the repo is currently public. Fine, or make it private for now?
- **Q9. Name:** keep "Actually Finish Textbooks"? Some alternatives: *Spine*, *Margins*, *Chapterwise*, *ReadDeep*, *Recall.dev*.
