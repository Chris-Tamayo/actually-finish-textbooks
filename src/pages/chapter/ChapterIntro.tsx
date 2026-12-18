import { Markdown } from '../../components/Markdown'
import type { ChapterContent } from '../../content/schema'
import { studyView } from '../../lib/study'
import { href } from '../../router'

/**
 * The top of the chapter page: the short summary and the questions to keep in mind while reading.
 * Only the short preview shows here; the full summary stays on the Study tab, behind the recall dump
 * (spec 6.3), so it doesn't stand in for the chapter.
 */
export function ChapterIntro({ bookId, chapterId, content, recalled }: { bookId: string; chapterId: string; content: ChapterContent; recalled: boolean }) {
  const view = studyView(content, recalled)
  const questions = content.preReadingQuestions
  return (
    <section className="chapter-intro" aria-label="Chapter at a glance">
      <div className="intro-summary">
        <h2 className="label">In short</h2>
        <Markdown text={view.preview} />
        {view.hasMore && (
          <a className="small" href={href('book', bookId, 'ch', chapterId, 'study')}>
            {recalled ? 'Full summary and key ideas' : 'Full summary (best after your recall dump)'}
          </a>
        )}
      </div>
      {questions.length > 0 && (
        <div className="intro-questions">
          <h2 className="label">Questions to keep in mind</h2>
          <ul className="pre-questions">
            {questions.map((q, i) => (
              <li key={i}>
                <Markdown text={q} />
              </li>
            ))}
          </ul>
          {!recalled && <p className="small muted">Have a guess before you read. Trying first, even wrongly, helps the chapter stick.</p>}
        </div>
      )}
    </section>
  )
}
