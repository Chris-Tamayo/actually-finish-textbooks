# Actually Finish Textbooks

A study companion for software engineering textbooks: reading plans, directed notes, spaced-repetition flashcards, chapter recall checks.

## Read first, when relevant
- `docs/SPEC.md`: product spec and decisions (source of truth for behavior).
- `docs/research/learning-science.md`: the research behind notes, recall and review. Read before changing any learning feature or the content guide.
- `docs/DESIGN.md`: the design system (tokens, components, responsive layout). Read before building or restyling any screen.
- `docs/TASKS.md`: the task breakdown and the rules for working in parallel (routes, styles, shared contracts).
- `docs/CONTENT_GUIDE.md` and `.claude/skills/add-textbook/SKILL.md`: how book content packs are authored. Use the skill when adding or updating a book.

## Layout
- `src/`: React + TypeScript app (Vite).
- `content/books/<book-id>/`: shared book content packs (JSON), validated by `src/content/schema.ts`.
- `infra/`: AWS CDK app (Cognito, API Gateway + Lambda, DynamoDB). Built in task T7.
- `src/shared/sync-contract.ts`: the sync API contract, imported by both the app and the Lambda.
- `sources/`: local book files and extracted text. Gitignored. Never commit it, or any EPUB/PDF.

## Commands
- `npm run dev` (http://localhost:5173/actually-finish-textbooks/), `npm run typecheck`, `npm test`, `npm run validate-content`, `npm run build`
- Copy `.env.example` to `.env.local` to enable sign-in and sync; without it the app runs local-only.

## Rules
- Content pack ids are permanent: never change or reuse one; retire instead.
- Book content is written in our own words; see the copyright rules in the content guide.
- The goal is a production-ready public release. New logic needs unit tests in the same PR (store functions in `src/store.test.ts`, pure helpers next to them as `*.test.ts`). Keep page components thin so logic stays testable. Integration and end-to-end tests come later (task T10 in `docs/TASKS.md`).
