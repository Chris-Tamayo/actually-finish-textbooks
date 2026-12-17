# Actually Finish Textbooks

A study companion for software engineering textbooks: reading plans, directed notes, spaced-repetition flashcards, chapter recall checks.

## Read first, when relevant
- `docs/SPEC.md`: product spec and decisions (source of truth for behavior).
- `docs/research/learning-science.md`: the research behind notes, recall and review. Read before changing any learning feature or the content guide.
- `docs/CONTENT_GUIDE.md` and `.claude/skills/add-textbook/SKILL.md`: how book content packs are authored. Use the skill when adding or updating a book.

## Layout
- `src/`: React + TypeScript app (Vite).
- `content/books/<book-id>/`: shared book content packs (JSON), validated by `src/content/schema.ts`.
- `infra/`: AWS CDK app (Cognito, API Gateway + Lambda, DynamoDB).
- `sources/`: local book files and extracted text. Gitignored. Never commit it, or any EPUB/PDF.

## Commands
- `npm run dev`, `npm run build`, `npm test`, `npm run validate-content`
- `cd infra && npx cdk deploy`

## Rules
- Content pack ids are permanent: never change or reuse one; retire instead.
- Book content is written in our own words; see the copyright rules in the content guide.
