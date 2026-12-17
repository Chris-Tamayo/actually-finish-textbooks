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

## How much to write

The material decides, not a quota. Before writing a chapter, decide its `weight`:
- `core`: central to the book; ideas a reader must keep. Full treatment.
- `supporting`: useful context or detail. Fewer cards, focus on the few ideas that matter.
- `light`: history, survey, motivation, or a wrap-up. A summary, a few key ideas, a handful of cards.

Then write one card per idea worth remembering in six months, and stop. Don't pad a thin chapter, and don't cap a dense one. The ranges below are what a typical chapter lands on; they are a sanity check, not a target. The validator warns when a chapter is far outside them so a human looks, and that's all.

## Per chapter

| Field | Typical (core chapter) | Rules |
|---|---|---|
| `preview` | 3 to 4 sentences, at most about 90 words | Optional. What the chapter is about and why it matters, framed abstractly: the problem and the shape of the answer, no detailed claims or lists. Shown before reading; the full summary stays hidden until the reader's recall dump. If missing, the summary's first paragraph is used, so write that paragraph to stand alone. |
| `summary` | 100 to 300 words, by substance | The chapter's argument in one pass: problem, main ideas, trade-offs. No "In this chapter..." |
| `preReadingQuestions` | 3 to 5 | Questions the chapter answers. Make the reader curious. |
| `keyIdeas` | 3 to 12 | One sentence each, a claim not a topic. Good: "Synchronous replication guarantees an up-to-date follower but blocks writes if that follower stalls." Bad: "Synchronous replication." |
| `terms` | as needed | Term of art + one-sentence definition. |
| `cards` | 5 to 60 | See card rules. Every key idea has at least one card. |
| `quiz` | 3 to 10 | Mix of mcq and short. Every answer has an `explanation`. |
| `applyPrompts` | 2 to 3 | "In a system you've worked on..." prompts. |
| `compareTables` | 0 to 2 | Only for chapters built around a trade-off (B-tree vs LSM-tree, single-leader vs leaderless). Rows are the options, columns the criteria; every row has one cell per column, a few words each, in our own words. Id prefix `<book>.<chapter>.t`, permanent like other ids. Users also build their own tables, so a table shouldn't replace a card for each deciding factor. |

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
- Tag every card that tests a term's definition with `term` (Review has a "Terms only" filter for them).
- Tags: lowercase kebab-case topics (`replication`, `consistency-models`). Reuse existing tags across books where they fit.

## Copyright checklist (every chapter)
- [ ] No sentence copied or lightly paraphrased from the book. Rewrite from understanding.
- [ ] No quoted phrase longer than a few words, and only for terms of art.
- [ ] No figures, tables or code listings reproduced. Code is our own minimal example.
- [ ] Nothing from `sources/` staged in git.

## Quality checklist (every chapter)
- [ ] Every key idea is covered by at least one card.
- [ ] Every claim is supported by the chapter. Nothing invented.
- [ ] `weight` is set, and the amount of content matches it and the chapter's substance.
- [ ] Reads consistently with the reference pack's tone and depth.
