# Actually Finish Textbooks: Product Spec (v0.4, draft)

Status: **Draft, waiting for Chris's review.** Nothing gets built until this is signed off.
Decisions are in section 11, open questions in section 12.

## 1. Problem

Software engineering textbooks (DDIA, SICP, CLRS, Clean Architecture...) are long and dense. The failure modes we're designing against:

1. **Stalling.** You lose momentum in the middle and never finish.
2. **Forgetting.** You finish a chapter, and two weeks later you can't explain it.
3. **Bad notes.** Notes become copy-pasted highlights you never look at again.

The site should make the next step obvious ("read ch 5 today, 12 cards due, recall check for ch 3") and make remembering the default, not an extra chore.

## 2. Principles

- **Software-engineering specific.** Code cards, "how would I build this" prompts, trade-off comparisons. The data model still works for any textbook.
- **Chapter is the only required unit.** Every textbook has chapters. Parts, sections and page numbers vary by book and format, so nothing depends on them.
- **Curated content, shipped with the site.** Study material for each book (cards, key ideas, quizzes) is authored once by Chris with Claude, reviewed, and committed to the repo. Every user gets it; no one re-uploads a book or runs AI at runtime.
- **Your own work stays yours.** Progress, notes, your own cards and review history are per-user and synced.
- **Retrieval over re-reading.** Every feature pushes you to produce answers from memory.
- **Consistent across books.** A written content guide plus a Claude skill make book #5 look and feel like book #1.

## 3. Two kinds of data

| | **Book content** (shared, static) | **User data** (private, synced) |
|---|---|---|
| What | Book outline, chapter summaries, key ideas, cards, quizzes, synthesis prompts | Progress, plans, notes, your own cards, review history, recall attempts |
| Where | JSON files in `content/books/<book-id>/`, built into the site | IndexedDB on device, synced to Supabase |
| Who writes it | Chris + Claude, via the authoring workflow (section 7) | You, in the app |
| Changes | Through PRs | Live |

## 4. Core concepts

| Concept | Kind | What it is |
|---|---|---|
| **Book** | content | Title, authors, edition, ordered chapters, optional groups. |
| **Chapter** | content | Number, title, optional group, summary, key ideas, cards, quiz. The atomic unit for progress, plans and recall. |
| **Group** | content, optional | A display-only grouping of chapters ("Part II: Distributed Data"). Books without parts simply have none. |
| **Key idea** | content | One sentence stating a core idea of a chapter, in our own words. 6 to 12 per chapter. Used to self-check recall. |
| **Deck card** | content | Authored flashcard tied to a chapter and usually a key idea. Stable id. |
| **Synthesis** | content | A cross-chapter prompt ("How do replication and partitioning interact?") with expected points. Placed after a given chapter. |
| **Chapter progress** | user | Status (Not started, Reading, Read) and recall stage. |
| **Card state** | user | FSRS scheduling state for a deck card or own card, plus suspended flag. |
| **Own card** | user | A card you wrote. Same shape as a deck card. |
| **Note** | user | Markdown with code blocks, attached to a chapter. Has a type. |
| **Plan** | user | Target finish date and reading days for one book. |
| **Recall attempt** | user | What you wrote in a blank-page recall, and which key ideas you hit or missed. |

## 5. Main user flows

### 5.1 First run
1. Sign in (Supabase magic link). Land on **Library**, showing every book that has content.
2. Tap **Start DDIA**. Everything in the book is browsable right away (summaries, key ideas, cards, quizzes). Only chapters you've marked Read feed into your daily reviews and recall checks.
3. Offered: **Make a reading plan?**

### 5.2 Create a reading plan
1. Pick a target finish date or a pace ("1 chapter a week").
2. Pick reading days (e.g. Mon, Wed, Sat).
3. The app spreads the remaining chapters across those days. A long chapter can span several days ("Ch 5, day 2 of 3"). Chapter length comes from the content pack's optional `relativeLength` hint, otherwise chapters count equal.
4. Today shows the assignment. If you fall behind: "3 days behind", with **Re-plan** or **Push target date**.

### 5.3 A reading session (the core loop)
1. **Start reading Ch 5.** Chapter becomes *Reading*.
2. **Before (1 min, optional):** the chapter's pre-reading questions are shown; add your own.
3. **During:** quick notes with code blocks. Any note line can become an own card.
4. **After:**
   - **Blank-page recall** (5 min timer): write everything you remember, no peeking.
   - **Self-check:** the chapter's key ideas are revealed; tick the ones you covered. Missed ones are highlighted and their deck cards get pulled forward.
   - **Explain it simply:** a 3 to 5 sentence summary as if to a junior engineer (saved as a Summary note). Then compare with the authored summary.
   - **Apply:** one prompt like "Where does your current system use leader-based replication?"
5. Mark *Read*. That chapter's deck cards join your review queue, and recall checks get scheduled. (You can also add an unread chapter's cards to reviews by hand, e.g. if you read it before using the app.)

### 5.4 Daily review
1. Today: "12 cards due". Review mixes all chapters and books.
2. Front, try to answer (optionally type), reveal, grade **Again / Hard / Good / Easy**.
3. Cards with 4+ lapses get flagged: "Rewrite this card or re-read the chapter."
4. Any deck card can be suspended, or copied into an own card and edited.

### 5.5 Recall checks
- On Today, at most one a day, oldest first. Same blank-page plus self-check flow as 5.3, against the same key ideas.
- **Synthesis reviews** show up after the chapter they're placed after.

## 6. Features in detail

### 6.1 Progress
- Chapter status: **Not started → Reading → Read**.
- Recall stage per chapter: **Read → Recalled 1/3 → 2/3 → Solid**.
- Two bars per book: chapters read, chapters Solid. Streak and a calendar heatmap.

### 6.2 Notes
- Markdown with syntax-highlighted fenced code blocks.
- Types, each with a short template: **Notes**, **Questions**, **Recall**, **Summary**, **Apply**.

### 6.3 Active recall (generic for any book)

**Layer 1, flashcards.** FSRS via `ts-fsrs`. FSRS estimates the chance you'd recall each card right now and shows it when that falls to a target (default 90%). It needs fewer reviews than SM-2 for the same retention. Cards from all read chapters stay in rotation forever, at growing gaps, so chapter 1 keeps coming back while you're on chapter 10, but rarely. Daily caps on new cards (default 15) and reviews.

**Layer 2, chapter recall checks.** Blank-page recall scheduled **+1 day, +7 days, +30 days** after a chapter is Read (light chapters: +7 days only). Each completed check advances the recall stage. After the third, the chapter is Solid and cards carry it. Self-check against key ideas, so no AI needed at runtime. Late checks slide with no penalty.

**Layer 3, synthesis reviews.** Cross-chapter prompts, authored per book and placed after a chapter. This works for any book structure:
- Books with parts: one at the end of each part (DDIA: after ch 4, 9, 12).
- Books without parts: one roughly every 3 to 4 chapters, wherever the ideas naturally connect.
- One whole-book synthesis at the end.

**Quiz mode.** Per chapter, multiple choice and short answer from the content pack. Short answers are self-graded against the model answer.

### 6.4 Reading plans
One active plan per book, chapter granularity, on-track indicator, re-plan, optional review-only days.

### 6.5 Today
Reading assignment, cards due, one recall check or synthesis, streak.

### 6.6 Data and sync
- User data in IndexedDB (Dexie) so the app is offline-capable and instant; synced to Supabase Postgres with row-level security (`user_id = auth.uid()`). Last-write-wins per record via `updated_at` is enough for single-user use.
- Card state is keyed by stable card ids from the content pack, so content updates never wipe your history.
- PWA, installable on phone. JSON export/import as a backup.

## 7. Content authoring workflow (the AI part)

AI is used **offline, by Chris, in a Claude Code session**, not inside the app.

1. Chris starts a session in this repo and provides the ebook. The file goes in `sources/` (gitignored, never committed).
2. The session follows the **`add-textbook` skill** (`.claude/skills/add-textbook/SKILL.md`) and **`docs/CONTENT_GUIDE.md`**:
   1. Extract the table of contents → draft `book.json`. **Chris confirms** the chapter list.
   2. Split the text by chapter into `sources/<book-id>/` (still gitignored).
   3. Author **two sample chapters** → **Chris reviews** tone, depth and card count before the rest.
   4. Author the remaining chapters one at a time, then synthesis prompts.
   5. Run `npm run validate-content` (schema, unique ids, counts in range, references resolve).
   6. Open a PR. Chris reviews and merges; the site redeploys with the new book.
3. Updates to an existing book keep every existing id. Removed cards are marked `retired: true` rather than deleted, so review history survives.

### 7.1 Content pack format

```
content/books/<book-id>/          e.g. ddia-1e
  book.json                       outline: id, title, authors, edition, year, groups[], chapters[]
  chapters/01.json ... NN.json    per-chapter study content
  synthesis.json                  cross-chapter prompts
```

`chapters/NN.json` holds:
- `weight`: `core | supporting | light`. The author's judgment of how much the chapter matters. Light chapters get one recall check instead of three.
- `summary`: own words, length proportional to substance.
- `preReadingQuestions`, `keyIdeas` (`{ id, text }`), `terms` (`{ term, definition }`).
- `cards`: `{ id, type: basic | cloze | code | compare, front, back, keyIdeaId?, tags[] }`.
- `quiz`: `{ id, type: mcq | short, question, options?, answer, explanation }`.
- `applyPrompts`: "in your own systems" prompts.
- optional `relativeLength` (1 = average chapter) for plan pacing.

**Amounts are decided by the material, not by quotas.** The author writes one card per idea worth remembering in six months, and stops there. A thin chapter might get 5 cards and a dense one 60. The content guide gives typical ranges only as a sanity check, and the validator warns (never fails) when a chapter falls far outside them, so a human takes a look.

The exact schema lives in code (`src/content/schema.ts`, zod) and is the source of truth once written.

### 7.2 Copyright guardrails
The repo is public, so content packs are a publication. Ideas and facts aren't copyrightable, but the author's wording, figures and code listings are. Rules in the content guide:
- Everything in our own words. No passages copied; at most a short quoted phrase where a term of art needs it.
- No figures, tables or code listings copied. Code cards use our own minimal examples.
- The source file and extracted text never leave `sources/`, which is gitignored.
- Each book lists edition and authors and tells readers to get the book.

## 8. Seed: DDIA, 1st edition (2017)

- Group "Part I. Foundations of Data Systems": 1 Reliable, Scalable, and Maintainable Applications · 2 Data Models and Query Languages · 3 Storage and Retrieval · 4 Encoding and Evolution
- Group "Part II. Distributed Data": 5 Replication · 6 Partitioning · 7 Transactions · 8 The Trouble with Distributed Systems · 9 Consistency and Consensus
- Group "Part III. Derived Data": 10 Batch Processing · 11 Stream Processing · 12 The Future of Data Systems

v1 ships the outline. Chapter content is authored with the workflow in section 7, as the first real run of the skill.

## 9. Tech stack

| Choice | Why |
|---|---|
| Vite + React + TypeScript | Common, fast, easy to extend |
| Content as JSON in repo, validated with zod | Reviewable in PRs, no runtime AI, free to serve |
| IndexedDB (Dexie) + Supabase (auth, Postgres, RLS) | Offline + phone and laptop sync |
| `ts-fsrs` | Spaced repetition |
| `marked` + DOMPurify + highlight.js | Markdown notes and cards with code |
| Plain CSS, light and dark | No framework to learn |
| GitHub Pages | Free static hosting; deploys on merge to main |
| Vitest | Scheduler, plan math, content validation |

## 10. Scope

**v1:** Library, DDIA outline, chapter status and recall stages, notes, own cards, deck cards from content packs, FSRS review, recall checks with key-idea self-check, synthesis reviews, quiz mode, reading plans, Today, Supabase login and sync, PWA, export/import, GitHub Pages, content schema + validator, `add-textbook` skill and content guide.

**Right after v1:** author DDIA chapters 1 to 12 with the skill.

**Later:** search, tags, heatmap polish, sharing (public sign-up), stats.

## 11. Decisions

- **D1.** DDIA 1st edition.
- **D2.** Chapter is the only required unit. Groups (parts) are optional and display-only. No page numbers.
- **D3.** Phone and laptop, so sync is in v1.
- **D4.** FSRS.
- **D5.** Three-layer recall: FSRS cards forever, chapter recall checks at +1/+7/+30 days, synthesis reviews authored per book.
- **D6.** No AI in the app. Content is authored once per book by Chris with Claude, reviewed, and committed. A repo skill keeps it consistent across books.
- **D8.** Content amounts follow the material: no fixed card quotas; chapters carry a `weight`.
- **D9.** All content is visible from the start; only chapters marked Read (or added by hand) feed reviews and recall checks.
- **D7.** Public repo. Source books never committed; content in our own words.

## 12. Open questions for Chris

- **Q1. Supabase project:** Supabase's free plan allows two active free projects per account, so with two apps already you'd likely need to pause one, reuse one, or pay. Options in the thread reply.
- **Q4. Name:** keep "Actually Finish Textbooks"? Alternatives: Spine, Margins, Chapterwise.
