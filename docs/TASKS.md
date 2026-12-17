# Tasks after the foundation

The foundation (PR 1) gives every task the same base: data model (`src/db.ts`), domain logic (`src/store.ts`, `src/lib/*`), content schema and loader (`src/content/*`), sync client and wire contract (`src/sync.ts`, `src/shared/sync-contract.ts`), Cognito login (`src/auth.ts`), the app shell and hash routes (`src/App.tsx`, `src/router.ts`), shared UI (`src/components/*`), tests, CI and the Pages deploy.

Each task below can run in its own thread in parallel, on its own branch, with its own PR into `main`.

## Rules for every task (to avoid merge conflicts)

- **Read first:** `CLAUDE.md`, `docs/SPEC.md` (the sections listed in the task), and `docs/research/learning-science.md` for anything learning-related.
- **Routes:** in `src/App.tsx`, replace only your task's `<Placeholder task="Tn" />` lines. Don't restructure the shell.
- **Design:** follow `docs/DESIGN.md` (Calm utility). Use its tokens and shared classes; no raw hex values in page CSS.
- **Styles:** put page styles in `src/pages/<Page>.css`, imported by the page. Edit `src/styles.css` only for a shared token or component, and say so in the PR.
- **Store:** use the functions in `src/store.ts`. If you need a new one, add it in the matching section of `store.ts` with a test in `src/store.test.ts`. Don't change existing signatures without saying so in the PR; other tasks depend on them.
- **Data model:** `src/db.ts` and `src/shared/sync-contract.ts` are shared contracts. A change to either needs a Dexie version bump (if indexes change) and a note in the PR. Prefer adding optional fields over changing existing ones.
- **Patterns:** follow `src/pages/LibraryPage.tsx`: `useLive` to read, store functions to write, components from `src/components/ui.tsx`. Markdown with code goes through `<Markdown>` / `<MdEditor>`.
- **Done means:** `npm run typecheck`, `npm test`, `npm run validate-content` and `npm run build` pass, the screen works in a browser at phone width (375px) and desktop, and the PR has a screenshot.

## Dependency graph

```
foundation ─┬─ T1 Review + quiz
            ├─ T2 Reading plans
            ├─ T3 Chapter page + notes
            ├─ T4 After-reading flow + recall checks
            ├─ T5 Today
            ├─ T6 Settings, backup, account, PWA
            ├─ T7 AWS backend (CDK)
            └─ T8 Book extraction script ── T9 DDIA content (needs Chris + the ebook)
```

T10 (testing pass for a public release) comes later, once most features are built.

All of T1 to T8 depend only on the foundation and can start at once. Screens link to each other's routes, which already exist as placeholders, so no task waits on another. T9 needs T8 and Chris's review checkpoints.

---

## T1. Review and quiz

**Spec:** 5.4, 6.3 (layer 1, quiz mode). **Routes:** `#/review`, `#/review/starred`, `#/quiz/:bookId/:chapterId`.

**Scope**
- Review session over `reviewQueue()`: due cards first, then new cards up to the daily cap; interleaved (already done by the store).
- Card face: front → optional "type your answer" box → **Show answer** (or tap the card) → back. Keyboard: Space = reveal, 1 / ← = Still learning, 2 / → = Know. Touch: swipe left / right.
- Two grade buttons, **Still learning / Know** (FSRS Again / Good, spec 5.4), each showing its next interval from `previewIntervals()`. Grade with `gradeCard()`.
- Star cards (`setStarred`) and study starred cards only at `#/review/starred` (`starredCards`).
- Card types: `basic`; `cloze` via `clozeFront` / `clozeBack`; `code` and `compare` render markdown with highlighted code.
- Show which book and chapter a card is from. Leech flag (`isLeech`) with "Rewrite (own cards) / Suspend / Open chapter".
- Session end summary: cards reviewed, again count, next due time.
- Quiz page: a chapter's `quiz` items; mcq is clickable with the explanation after answering; short answer shows the model answer for self-grading. Chapter with no content shows an empty state.

**Acceptance**
- With a chapter Read and own cards added, `#/review` runs a full session and the queue empties; reloading shows nothing due.
- Grades are written as `cardStates` and `reviewLogs` (check in a store test).
- Cloze cards hide and reveal correctly; code blocks are highlighted.
- Works with keyboard only.

## T2. Reading plans

**Spec:** 5.2, 6.4. **Route:** `#/book/:bookId/plan`.

**Scope**
- Plan editor: target date, or a pace ("N chapters a week", which computes a target date), and reading weekdays.
- Live preview of the schedule from `buildSchedule` / `readingDates` before saving: a list or mini calendar showing "Ch 5, day 2 of 3".
- Save with `makePlan()`. On an existing plan: status from `planStatus()`, **Re-plan** (`replan`), **Push target by a week** (`pushTarget`), **Delete plan**.
- Show the plan status line on the Book page (`src/pages/BookPage.tsx`, Progress card).

**Acceptance**
- Creating a plan for DDIA with Mon/Wed/Sat and a date three months out shows a sensible schedule covering every unread chapter.
- Behind / ahead / on track labels match `planStatus` (covered by `src/lib/plan.test.ts`).
- Re-plan from a behind state produces a schedule starting today.

## T3. Chapter page and directed notes

**Spec:** 5.3 (before and during), 6.2 (the notes table). **Route:** `#/book/:bookId/ch/:chapterId`.

**Scope**
- Header: chapter number and title, status, and buttons **Start reading** (`startReading`), **Finish reading** (links to `#/finish/:bookId/:chapterId`, built in T4), and **Add cards to reviews** when not Read (`setReviewEnabled`).
- **Notes tab:** one page per chapter backed by `getNotes` / `saveNotes`, autosaving, sections in this order:
  - Questions: the chapter's `preReadingQuestions` shown read-only, plus the user's own (markdown).
  - Q&A notes: a list of question + short answer pairs (markdown, code allowed). Add, edit, delete, reorder. Each has **Make card**, which opens a small card form prefilled from the pair (`addOwnCard`).
  - Recall dump, 3 big ideas, Connect, Confusing: show what was written (they're filled in during the T4 flow) and allow edits.
  - Compare table (optional): add/remove rows and columns, cells editable.
  - Scratch: free markdown.
- **Study tab** (authored content, if the chapter has a content pack): summary, key ideas, terms, apply prompts. Empty state for outline-only chapters.
- **Cards tab:** deck and own cards for the chapter (`chapterCards`), with state (new, due date, leech), suspend/unsuspend (`setSuspended`), and add/edit own cards (`addOwnCard`, `updateOwnCard`). Link to quiz (`#/quiz/...`, T1).

**Acceptance**
- Notes survive reload; typing never loses characters (autosave debounce).
- A Q&A pair becomes a card in two clicks and appears in the Cards tab.
- Usable at 375px width.

## T4. After-reading flow and recall checks

**Spec:** 5.3 (after), 5.5, 6.3 (layers 2 and 3). **Routes:** `#/finish/:bookId/:chapterId`, `#/recall/:bookId/:chapterId`, `#/recall/:bookId/s/:synthesisId`.

**Scope**
- **Finish flow** (stepper, book closed):
  1. Recall dump with a 5-minute `<Timer>`. Saved to notes `recallDump`.
  2. Self-check: reveal key ideas; tick the ones covered. If the chapter has no content pack, compare against the user's own Q&A notes instead (no ticks). Missed key ideas offer **Make card** each.
  3. 3 big ideas, Connect, Confusing (saved to notes).
  4. **Mark as Read** (`markRead`). Save the attempt with `saveAttempt({ kind: 'after-reading', ... })`.
- **Recall check** (from Today): same blank-page + self-check steps, and shows last time's "Confusing" note after the self-check. `saveAttempt({ kind: 'chapter-check' })` advances the stage.
- **Synthesis review:** prompt, blank page, then the expected `keyPoints` to tick. `saveAttempt({ kind: 'synthesis', synthesisId })`.
- Every step skippable.

**Acceptance**
- Finishing chapter 1 sets it Read, schedules a check for tomorrow, and enables its cards.
- Completing a chapter check moves Read → Recalled 1/3 and the next due date to +7 days (store logic exists; test the flow).
- Missed key ideas pull their cards forward (`pullForward`, already called by `saveAttempt`).

## T5. Today

**Spec:** 6.5. **Route:** `#/` (index).

**Scope**
- Reading assignment per enrolled book from the plan (`todaysAssignment`, `planStatus`), with a **Start reading** link to the chapter page. Books without a plan get a "Make a plan" nudge.
- Cards due + new left today (`reviewQueue`), with a **Review** button.
- Today's recall check or synthesis (`todaysRecall`), linking to T4's routes.
- Streak (`streak`).
- First-run empty state: no books started → link to Library.

**Acceptance**
- Each card on Today reflects the store state and updates live after actions in other tabs.
- With nothing due: a short "all done" state, not an empty page.

## T6. Settings, backup, account, PWA

**Spec:** 6.6. **Route:** `#/settings`.

**Scope**
- Account: if `authConfigured`, sign-in buttons for email, Google and Apple (`login('COGNITO' | 'Google' | 'SignInWithApple')`), signed-in email, sign out, sync status and **Sync now** (`syncNow`). If not configured, explain that the build is local-only.
- Review settings stored with `setMeta('settings', ...)`: new cards per day, max reviews per day, target retention (0.8 to 0.95).
- Backup: **Export** (`exportAll` → download JSON) and **Import** (file → `importAll`), plus "last exported" date and a weekly reminder.
- PWA: `public/manifest.webmanifest`, icons, and a small service worker caching the app shell for offline use (respecting the `/actually-finish-textbooks/` base). Register it in `main.tsx`.

**Acceptance**
- Export, clear site data, import: everything is back.
- Installable on iOS Safari and Android Chrome; app opens offline after first load.

## T7. AWS backend (CDK)

**Spec:** 6.6, D11. **Folder:** `infra/` (its own `package.json`, separate from the app).

**Scope**
- CDK app in TypeScript, one stack:
  - **Cognito** user pool: email sign-up with verification, password policy, Google and Sign in with Apple identity providers (client ids/secrets read from SSM Parameter Store or Secrets Manager, never committed), managed login domain, a public app client (no secret) with authorization-code + PKCE, callback and logout URLs for `http://localhost:5173/actually-finish-textbooks/` and the Pages URL.
  - **SES** for Cognito emails (sandbox notes in the README).
  - **DynamoDB** table and GSI exactly as in `src/shared/sync-contract.ts`, on-demand billing, point-in-time recovery on.
  - **HTTP API** (API Gateway v2) with a Cognito JWT authorizer and CORS for the Pages origin and localhost.
  - **Lambda** (Node 22, `NodejsFunction`) implementing `POST /sync` and `GET /sync` per the contract, importing `../src/shared/sync-contract.ts`. Conditional writes for last-write-wins; server-stamped `syncedAt`.
  - Stack outputs for the three `VITE_*` values.
- `infra/README.md`: prerequisites, setting the IdP secrets, deploy, where to put outputs (`.env.local` and GitHub repo variables).
- Unit tests for the Lambda handler (mock DynamoDB, e.g. `aws-sdk-client-mock`): newer write wins, older write is counted stale, pull paging and cursor.

**Acceptance**
- `npx cdk synth` passes in CI (add a job; no deploy from CI).
- Chris can deploy with `npx cdk deploy`, put outputs in `.env.local`, sign in locally with email, and see data sync between two browsers.

## T8. Book extraction script

**Spec:** 7. **Files:** `scripts/extract.ts`, the `extract` npm script, `.claude/skills/add-textbook/SKILL.md` step 1.

**Scope**
- `npm run extract -- <file> <book-id>` writes `sources/<book-id>/NN.txt` per chapter plus `sources/<book-id>/toc.json` (titles, word counts).
- EPUB: read the nav document (EPUB 3) or NCX (EPUB 2), follow the spine, strip HTML to text, keep code blocks as fenced text.
- PDF: use the outline (bookmarks) via `pdfjs-dist`; if there's no outline, print pages with "Chapter" headings and exit asking for `--starts 1,23,57,...`.
- Never writes outside `sources/`. Refuses to run if `sources/` isn't gitignored.

**Acceptance**
- Works on a public-domain or freely licensed EPUB and PDF used as fixtures (generate small fixtures in the test; never commit a copyrighted book).

## T9. DDIA content

**Needs:** T8 merged, and Chris providing the ebook and joining two review checkpoints.

**Scope:** run the `add-textbook` skill for `ddia-1e`, following `docs/CONTENT_GUIDE.md`, producing `content/books/ddia-1e/chapters/01.json` to `12.json` and `synthesis.json`.

**Acceptance:** `npm run validate-content` has zero errors; warnings reviewed; Chris approves the two sample chapters before the rest are written.

---

## T10. Testing pass for a public release (later)

**When:** after most features are built, before opening the site to other users. Not started yet; until then every change keeps adding unit tests (see `CLAUDE.md`).

**Scope**
- **Integration tests:** the app against a real sync backend (a deployed dev stack or a local DynamoDB): sign-in, push and pull, conflict resolution between two clients, import and export round trips.
- **End-to-end tests:** Playwright against a deployed stack, covering the main journeys at phone and desktop width: start a book, make a plan, read and finish a chapter, review cards, a recall check, backup and restore, offline use of the PWA.
- **Component tests** for the screens with the most logic (review, finish flow, plan editor, Today).
- **Coverage targets** for `src/store.ts`, `src/lib/`, `src/sync.ts` and the Lambda, reported in CI.
- **CI gates:** the suites above required on every PR, plus accessibility checks (axe) and a bundle size budget.

**Acceptance**
- A PR that breaks a main journey fails CI.
- Coverage targets agreed with Chris and enforced.
