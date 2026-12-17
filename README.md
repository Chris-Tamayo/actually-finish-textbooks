# Actually Finish Textbooks

A study companion for software engineering textbooks. It gives you reading plans that tell you what to read today, directed chapter notes, spaced-repetition flashcards (FSRS), and recall checks that bring old chapters back before you forget them. The first book is *Designing Data-Intensive Applications* (1st edition).

- Spec: [docs/SPEC.md](docs/SPEC.md)
- Why it works this way: [docs/research/learning-science.md](docs/research/learning-science.md)
- Work in progress: [docs/TASKS.md](docs/TASKS.md)

## Run it

```sh
npm install
npm run dev     # http://localhost:5173/actually-finish-textbooks/
npm test
```

Data lives in your browser (IndexedDB). Sign-in and sync across devices use AWS (Cognito, Lambda, DynamoDB); see [infra/README.md](infra/README.md) to deploy them and `.env.example` for the settings.

Book content is written in our own words as study aids. Get the books themselves from the publisher or your library.
