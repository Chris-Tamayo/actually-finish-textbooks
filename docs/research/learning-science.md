# Learning science notes: textbook recall and note-taking

Why the app works the way it does. Read this before changing notes, review, recall checks, or the content guide. Gathered December 2026 while writing the spec; add to it when new evidence comes up, with a source.

## Findings

| Finding | Source | What we do with it |
|---|---|---|
| **Practice testing** (self-testing, flashcards) and **distributed practice** (spacing) rated the highest-utility study techniques. **Re-reading, highlighting and summarization** rated low utility. Elaborative interrogation and self-explanation rated moderate. | Dunlosky, Rawson, Marsh, Nathan & Willingham (2013), *Improving Students' Learning With Effective Learning Techniques*, Psychological Science in the Public Interest 14(1). [link](https://www.psychologicalscience.org/journals/pspi/1529100612453266/) | Cards with FSRS spacing are the backbone. Recall checks are spaced (+1/+7/+30 days). No highlight or quote feature. |
| **Retrieval practice beat concept mapping** with the text available, including on inference questions, even though students predicted the opposite. | Karpicke & Blunt (2011), *Retrieval Practice Produces More Learning than Elaborative Studying with Concept Mapping*, Science 331. [link](https://pubmed.ncbi.nlm.nih.gov/21252317/) | After-reading work happens with the book closed: recall dump first, then compare. |
| **Verbatim transcription** in notes is associated with worse conceptual learning than rephrasing. The original laptop-vs-longhand result had mixed replications, but the "don't transcribe" lesson holds. | Mueller & Oppenheimer (2014), Psychological Science; Morehead, Dunlosky & Rawson (2019) replication, Educational Psychology Review. | Notes are short Q&A in your own words. No paste-a-quote. |
| **Guided / structured notes** generally outperform free-form notes, especially for learners new to a topic. | Review literature on guided notes, e.g. Konrad, Joseph & Eveleigh (2009), Education and Treatment of Children; recent classroom studies ([example](https://digitalcommons.georgiasouthern.edu/gera/2022/2022/14)). | One directed notes page per chapter, every prompt skippable, plus a free Scratch section. |
| **Matrix (comparison-table) notes** help learners compare options across criteria better than linear notes. | Kiewra and colleagues' work on matrix notes (1990s onward). | Optional compare-table block; `compare` card type. |
| **Cornell notes**: most of the value is the cue column that turns notes into questions to self-test with. | Pauk, *How to Study in College*; consistent with the testing effect above. | Notes are question-first; each Q&A is one tap from a card. |
| **SQ3R / PQ4R**: survey and question before reading, recite and review after. | Robinson (1946); Thomas & Robinson (1972). | Pre-reading questions; recall after. |
| **Advance organizers**: a short, more abstract framing read before the material helps a little. The benefit comes from brief framing, not a detailed recap. | Ausubel (1960), Journal of Educational Psychology 51(5); Luiten, Ames & Ackerson (1980) meta-analysis, American Educational Research Journal 17(2), found a small, reliable effect. | Study tab leads with a 3 to 4 sentence `preview`, not the full summary. |
| **Pretesting / pre-questions**: trying to answer questions before studying improves later learning, even when the first answers are wrong. | Richland, Kornell & Kao (2009), *The Pretesting Effect*, Journal of Experimental Psychology: Applied 15(3). | Pre-reading questions sit beside the preview with "try to answer before you read". |
| **Our inference, not directly tested:** a full summary read up front becomes the easiest thing to recall, so the recall dump partly tests the summary, and it can inflate the feeling of knowing. Shown after recall it works as feedback. | Follows from the testing-effect and fluency-illusion literature above; no study tests it directly. | Full summary stays collapsed until the chapter has a recall attempt, then opens by default. |
| **Interleaving** across topics improves discrimination and long-term retention versus blocked practice. | Rohrer & Taylor (2007); Dunlosky et al. (2013) rate it moderate. | Reviews mix chapters and books. |
| **Generation effect**: material you generate yourself is remembered better than material you only read. | Slamecka & Graf (1978). | Deck cards are a starting point; users are nudged to write their own cards from Q&A notes and missed key ideas. |
| **FSRS** schedules reviews by predicted recall probability and reaches the same retention with fewer reviews than SM-2. | open-spaced-repetition/fsrs4anki benchmarks; Anki added FSRS in 23.10. | `ts-fsrs`, target retention 0.9. |

## Design rules that follow

1. Retrieval beats review. Any new feature should make the user produce an answer before showing one.
2. Book closed for the after-reading flow.
3. Space it out, and keep old chapters in rotation at growing intervals.
4. Notes are directed and short, written in the user's own words, and feed cards.
5. Never force: every prompt is skippable, and there is always a free-form escape hatch.
6. Keep the daily load bounded (caps on new cards, at most one recall check a day) so the habit survives.
