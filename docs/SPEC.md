# Actually Finish Textbooks: Product Spec (v0.5, draft)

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
| Where | JSON files in `content/books/<book-id>/`, built into the site | IndexedDB on device, synced to AWS (DynamoDB) |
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
1. Sign in (Cognito: email + password, Google, Apple). Land on **My books** (`#/books`). With no books yet it points to **Browse** (`#/browse`), which lists every book on the site with **Start this book** and **Want to read**.
2. Tap **Start this book**. Everything in the book is browsable right away (summaries, key ideas, cards, quizzes). Only chapters you've marked Read feed into your daily reviews and recall checks.
3. Offered: **Make a reading plan?**

**My books and Browse.** Two separate nav tabs, like Apple Books' Home / Library split and StoryGraph's shelves: **Browse** (`#/browse`) is the catalog of every book on the site; **My books** (`#/books`) is your own books, in sections, with no counts: **Reading** (started, with plan status and the next chapter), **On hold** (paused), **Want to read** (saved, not started; Today ignores them) and **Finished** (every chapter checked off; unchecking one moves it back). Starting a saved book, or checking off any of its chapters, moves it to Reading. A saved book can be removed; a started one stays, since its progress lives on. Old `#/library` links still open the matching page.

**On hold and reset.** From the book page: **Put on hold** stops a book without losing anything: it leaves Reading and Today's reading assignments, while its progress, notes, cards and plan are kept, and cards from chapters already read stay in reviews (forgetting doesn't pause). **Resume** (or starting or checking off a chapter) brings it back and moves the plan's target date out by the days it was on hold, so it isn't shown as behind. **Reset progress** (**Read again** on a Finished book) asks once inline, then clears chapter checkmarks, recall history, card scheduling and the plan; the user's notes and own cards stay. The enrollment carries `shelf: 'want'` and `pausedAt`, both optional and synced like the rest.

**Back navigation.** Book, chapter and plan pages have a back arrow at the top. It returns to the section the page was opened from (Browse, My books, Today, Review) via history, so search and scroll survive; on a direct link it goes to the page's parent.

### 5.2 Create a reading plan
1. Pick a target finish date or a pace ("1 chapter a week").
2. Pick reading days (e.g. Mon, Wed, Sat).
3. The app spreads the remaining reading across those days as roughly equal daily loads, measured in words, not pages (page numbers differ across editions, ebook readers and font sizes). See 6.4 for how days are cut.
4. Today shows the assignment, for example "Ch 5: Leaders and Followers → Problems with Replication Lag". You tick each day off as you read it (on Today, the chapter page or the plan's schedule); there is no reading timer. If you fall behind: "3 reading days behind", with **Re-plan** or **Push target date**.

### 5.3 A reading session (the core loop)
1. **Start reading Ch 5.** Chapter becomes *Reading*.
2. **Before (2 to 3 min, optional):** skim the chapter's headings, intro and end-of-chapter summary without reading it, look over the pre-reading questions, then optionally add one or two of your own. The notes page says this in plain words.
3. **During:** question-first notes (see 6.2). Any Q/A pair can become an own card in one tap.
4. **After (book closed):** the chapter notes page, in order (see 6.2):
   - **Recall dump** (5 min timer): everything you remember, no peeking.
   - **Self-check:** key ideas revealed; tick what you covered. Missed ones are highlighted and their deck cards pulled forward.
   - **Big ideas, connect, confusing:** short prompts written from memory. Then compare with the authored summary.
5. Mark *Read*. That chapter's deck cards join your review queue, and recall checks get scheduled. (You can also add an unread chapter's cards to reviews by hand, e.g. if you read it before using the app.)

### 5.4 Daily review
1. Today: "12 cards due". Review mixes all chapters and books.
2. Front, try to answer in your head (typing is optional), tap to flip, then grade with two choices, like Quizlet: **Know** or **Still learning**. On a phone, swipe right for Know and left for Still learning; on a keyboard, 2 / → and 1 / ←. They map to FSRS **Good** and **Again**. FSRS fully supports pass/fail grading; Hard and Easy only fine-tune intervals, so we drop them to keep review fast on a phone.
3. Cards with 4+ lapses get flagged: "Rewrite this card or re-read the chapter."
4. Any deck card can be suspended, or copied into an own card and edited.
5. Any card can be **starred** (Quizlet-style). Review has a **Starred** tab that studies every starred card, due or not, and a **Terms only** tab: the usual due and new cards, narrowed to deck cards tagged `term`. Starring doesn't change scheduling; grades in a starred session go to FSRS as usual (an early review just grows the interval less).

### 5.5 Recall checks
- On Today, at most one a day, oldest first. Same blank-page plus self-check flow as 5.3, against the same key ideas.
- **Synthesis reviews** show up after the chapter they're placed after.

## 6. Features in detail

### 6.1 Progress
- Chapter status: **Not started → Reading → Read**.
- Recall stage per chapter: **Read → Recalled 1/3 → 2/3 → Solid**.
- Two bars per book: chapters read, chapters Solid. Streak and a calendar heatmap.

### 6.2 Notes: directed, short, retrieval-based

Research summary (why notes are directed, not a blank box):
- Re-reading, highlighting and summarizing with the book open are low-value; practice testing and spaced practice are the most effective techniques (Dunlosky et al., 2013).
- Retrieving from memory beat building concept maps with the text open, even on inference questions (Karpicke & Blunt, 2011).
- Copying the text near-verbatim leads to worse learning than putting it in your own words (Mueller & Oppenheimer, 2014; the replication was mixed, but the "don't transcribe" lesson holds).
- Guided or structured notes generally beat free-form notes, especially for novices to a topic. Comparison matrices help with "X vs Y" material (Kiewra's matrix-notes work).
- The Cornell method's value comes mostly from its cue column, which turns notes into questions you can self-test with.

So notes are **directed, short, and built to feed recall**, but always skippable, and a free-form box is always there.

**One notes page per chapter**, with these sections:

| Section | When | Prompt | Why |
|---|---|---|---|
| **Questions** | Before | Skim headings, intro and summary first; pre-reading questions shown; optionally add 1 or 2 of your own | Gives reading a purpose (survey/question step of SQ3R) |
| **Q&A notes** | During | Each note is a *question* + short *answer* in your words. Code blocks allowed. **Make card** first shows up to 3 similar cards already in the chapter (word overlap, offline) with **Use existing** or **Create anyway**, to avoid near-duplicates. | Cornell cue column; each pair is one tap from a card |
| **Recall dump** | After, book closed | "Write everything you remember." 5 min timer | Retrieval practice, the strongest lever |
| **3 big ideas** | After, book closed | "The 3 ideas from this chapter you'd want in 6 months, one sentence each" | Self-explanation from memory, not summarizing from the page |
| **Connect** | After | "How does this relate to an earlier chapter, or to a system you've worked on?" | Elaboration; builds cross-chapter links |
| **Confusing** | After | "What's still unclear?" | Flags what to re-read; shows up on that chapter's next recall check |
| **Scratch** | Any time | Free-form markdown | The escape hatch, never forced |

Optional **compare table** block: a quick matrix (rows = options, columns = criteria) for trade-off chapters, like B-tree vs LSM-tree. Users can always build their own in their notes, since comparing in your own words is good practice. Authors can also provide tables in the content pack (`compareTables`), shown on the Study tab; the notes page suggests building yours from memory first, then checking.

**Study tab** (authored material). Before the chapter has any recall attempt, it shows a short **preview** (the pack's `preview`, else the summary's first paragraph) with the pre-reading questions ("try to answer before you read"), and the full summary sits behind **Show full summary**; key ideas stay collapsed. Once the recall dump (or any later recall check) is done, the full summary and key ideas open by default, as feedback on what you missed. See the advance-organizer and pretesting rows in the research notes.

Rules: every prompt is skippable; Q&A notes are capped visually (short answers), and there's no "paste a quote" feature, since highlights belong in your e-reader. The whole after-reading flow should take about 10 to 15 minutes.

### 6.3 Active recall (generic for any book)

**Layer 1, flashcards.** FSRS via `ts-fsrs`. FSRS estimates the chance you'd recall each card right now and shows it when that falls to a target (default 90%). It needs fewer reviews than SM-2 for the same retention. Cards from all read chapters stay in rotation forever, at growing gaps, so chapter 1 keeps coming back while you're on chapter 10, but rarely. Daily caps on new cards (default 15) and reviews.

**Layer 2, chapter recall checks.** Blank-page recall scheduled **+1 day, +7 days, +30 days** after a chapter is Read (light chapters: +7 days only). Each completed check advances the recall stage. After the third, the chapter is Solid and cards carry it. Self-check against key ideas, so no AI needed at runtime. Late checks slide with no penalty.

**Layer 3, synthesis reviews.** Cross-chapter prompts, authored per book and placed after a chapter. This works for any book structure:
- Books with parts: one at the end of each part (DDIA: after ch 4, 9, 12).
- Books without parts: one roughly every 3 to 4 chapters, wherever the ideas naturally connect.
- One whole-book synthesis at the end.

**Quiz mode.** Per chapter, multiple choice and short answer from the content pack. Short answers are self-graded against the model answer.

### 6.4 Reading plans
One active plan per book, on-track indicator, re-plan, optional review-only days.

**Reading load.** Each chapter's load is its word count from book.json (`words`, or the sum of its `sections`). A chapter without a count is the average chapter times its `relativeLength`. With no word counts at all, chapters count equal (or by `relativeLength`).

**Cutting days.**
- Each day aims for an equal share of what's left, so a long day evens out over the rest.
- Chapters with section data split at section boundaries. A day prefers to stop before a top-level heading over a subheading, and avoids cutting inside a section.
- A section (or a whole chapter without sections) longer than about 1.25 days is cut into equal parts: "Leaders and Followers (part 1 of 2)".
- **No tiny remnants:** if less than 25% of a day's load would be left of a chapter, it's folded into the day before, so a day never holds just the last few pages.
- A day can finish one chapter and start the next; it then lists both, in reading order.
- Without section data, chapters split into equal parts: "day 2 of 3".

**Checking off days.** A day is done when it's ticked off or its chapter is Read. Status: behind = past reading dates with a day not done (a missed day inside a multi-day chapter counts); ahead = future reading dates already done; otherwise on track. Re-planning keeps going from the sections already ticked off, so it picks up mid-chapter (a split section counts once all its parts are ticked).

### 6.5 Today
Reading assignment, cards due, one recall check or synthesis, streak.

### 6.6 Data and sync
- User data in IndexedDB (Dexie) so the app is offline-capable and instant.
- Synced to **AWS**: Cognito for login (email/password, Google, and Sign in with Apple, all in v1; Chris has an Apple Developer account), a small Lambda API behind API Gateway that verifies the Cognito JWT, and one DynamoDB table (`PK = USER#<sub>`, `SK = <entity>#<id>`, GSI on `updatedAt` for "changes since"). Last-write-wins per record. Cognito emails go through SES.
- Infra defined in **CDK (TypeScript)** under `infra/`.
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
  book.json                       outline: id, title, authors, edition, year, isbn?, coverId?, groups[], chapters[]
  chapters/01.json ... NN.json    per-chapter study content
  synthesis.json                  cross-chapter prompts
```

`chapters/NN.json` holds:
- `weight`: `core | supporting | light`. The author's judgment of how much the chapter matters. Light chapters get one recall check instead of three.
- `preview` (optional): 3 to 4 sentences of abstract framing shown before reading; not a mini summary. Missing: the summary's first paragraph is used.
- `summary`: own words, length proportional to substance.
- `preReadingQuestions`, `keyIdeas` (`{ id, text }`), `terms` (`{ term, definition }`).
- `cards`: `{ id, type: basic | cloze | code | compare, front, back, keyIdeaId?, tags[] }`.
- `quiz`: `{ id, type: mcq | short, question, options?, answer, explanation }`.
- `applyPrompts`: "in your own systems" prompts.
- `compareTables`: `{ id, title, columns[], rows: [{ label, cells[] }] }` for trade-off chapters (optional).
- optional `relativeLength` (1 = average chapter) for plan pacing.
- optional `isbn` in book.json: the print ISBN-13, digits only, checksum validated. The cover is loaded at runtime from Open Library (`covers.openlibrary.org/b/isbn/<isbn>-M.jpg?default=false`), so no publisher artwork is committed. The browser fetches it directly (no referrer); when there's no ISBN, no cover or no network, the generated title tile shows instead. When Open Library has no cover for the ISBN (common for newer editions), set optional `coverId` to an Open Library cover id with the same artwork, e.g. an earlier edition's; it wins over the ISBN (`covers.openlibrary.org/b/id/<id>-M.jpg?default=false`).
- optional `words` (reading words, references left out) and `sections: [{ title, level?: 1 | 2, words, page? }]` on each chapter in book.json: the chapter's headings in reading order, flat (level 1 and 2), each counting the words up to the next heading. `page` is the printed page label, display only. Plans refer to sections by position, so their order is permanent once published.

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
| IndexedDB (Dexie) + AWS: Cognito, API Gateway + Lambda, DynamoDB, SES, all in CDK | Offline + phone and laptop sync; Chris knows AWS; never pauses; about $0 for one user |
| `ts-fsrs` | Spaced repetition |
| `marked` + DOMPurify + highlight.js | Markdown notes and cards with code |
| Plain CSS, light and dark | No framework to learn |
| GitHub Pages | Free static hosting; deploys on merge to main |
| Vitest | Scheduler, plan math, content validation |

## 10. Scope

**v1:** Library, DDIA outline, chapter status and recall stages, notes, own cards, deck cards from content packs, FSRS review, recall checks with key-idea self-check, synthesis reviews, quiz mode, reading plans, Today, Cognito login and DynamoDB sync (CDK), PWA, export/import, GitHub Pages, content schema + validator, `add-textbook` skill and content guide.

**Right after v1:** author DDIA chapters 1 to 12 with the skill.

**Later:** search, tags, heatmap polish, sharing (public sign-up), stats.

## 11. Decisions

- **D1.** DDIA 1st edition.
- **D2.** Chapter is the only required unit. Groups (parts) are optional and display-only. No page numbers.
- **D3.** Phone and laptop, so sync is in v1.
- **D4.** FSRS.
- **D5.** Three-layer recall: FSRS cards forever, chapter recall checks at +1/+7/+30 days, synthesis reviews authored per book.
- **D6.** No AI in the app. Content is authored once per book by Chris with Claude, reviewed, and committed. A repo skill keeps it consistent across books.
- **D7.** Public repo. Source books never committed; content in our own words.
- **D8.** Content amounts follow the material: no fixed card quotas; chapters carry a `weight`.
- **D9.** All content is visible from the start; only chapters marked Read (or added by hand) feed reviews and recall checks.
- **D10.** Name stays "Actually Finish Textbooks".
- **D11.** Backend is AWS (Cognito, Lambda, DynamoDB, SES) defined with CDK.
- **D12.** Notes are directed: one page per chapter with Questions, Q&A notes, Recall dump, 3 big ideas, Connect, Confusing, plus a free Scratch section. Everything skippable.

## 12. Open questions for Chris

- None. Chris said the rest of the spec looks good; final sign-off on the notes design (6.2) pending.
