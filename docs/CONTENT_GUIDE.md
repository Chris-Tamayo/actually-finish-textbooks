# Content guide (draft)

How every book's study content is written. The `add-textbook` skill follows this file. When Chris gives feedback that applies to all books, update this file.

## Voice
- Plain, direct, engineer-to-engineer. Second person is fine ("You'd pick an LSM-tree when...").
- Our own words, always. Prefer concrete systems (Postgres, Kafka, Cassandra) when the book names them.
- Explain trade-offs, not just definitions. The test: could a mid-level engineer use this in a design review?

## IDs
- Key idea: `<book-id>.<NN>.k<M>`, e.g. `ddia-1e.05.k3`
- Card: `<book-id>.<NN>.c<M>`, quiz: `.q<M>`, synthesis: `<book-id>.s<M>`
- Numbering only ever grows. Never renumber.

## Per chapter

| Field | Count | Rules |
|---|---|---|
| `summary` | 150 to 250 words | The chapter's argument in one pass: problem, main ideas, trade-offs. No "In this chapter..." |
| `preReadingQuestions` | 3 to 5 | Questions the chapter answers. Make the reader curious. |
| `keyIdeas` | 6 to 12 | One sentence each, a claim not a topic. Good: "Synchronous replication guarantees an up-to-date follower but blocks writes if that follower stalls." Bad: "Synchronous replication." |
| `terms` | as needed | Term of art + one-sentence definition. |
| `cards` | 15 to 40 | See card rules. Every key idea has at least one card. |
| `quiz` | 5 to 10 | Mix of mcq and short. Every answer has an `explanation`. |
| `applyPrompts` | 2 to 3 | "In a system you've worked on..." prompts. |

## Card rules
- **One idea per card.** If the back needs "and", split it.
- **Front is a question you can answer from memory**, not a prompt to recite a list. Lists of more than 3 items become several cards or a cloze.
- **Back is short**: one to three sentences, or a small code block.
- Types:
  - `basic`: question / answer.
  - `cloze`: `front` contains `{{c1::hidden text}}`; `back` adds context. One cloze per card.
  - `code`: front shows a short snippet (our own, under 15 lines, fenced with a language) and asks what it does, what breaks, or its complexity.
  - `compare`: "X vs Y: which and why for <situation>?" Back gives the deciding factor.
- Aim for roughly 50% basic, 20% cloze, 30% code + compare (code/compare where the chapter supports it).
- Tags: lowercase kebab-case topics (`replication`, `consistency-models`). Reuse existing tags across books where they fit.

## Copyright checklist (every chapter)
- [ ] No sentence copied or lightly paraphrased from the book. Rewrite from understanding.
- [ ] No quoted phrase longer than a few words, and only for terms of art.
- [ ] No figures, tables or code listings reproduced. Code is our own minimal example.
- [ ] Nothing from `sources/` staged in git.

## Quality checklist (every chapter)
- [ ] Every key idea is covered by at least one card.
- [ ] Every claim is supported by the chapter. Nothing invented.
- [ ] Counts are within the ranges above.
- [ ] Reads consistently with the reference pack's tone and depth.
