import { Markdown } from '../../components/Markdown'
import { Card, Empty } from '../../components/ui'
import type { ChapterContent } from '../../content/schema'
import { href } from '../../router'

/** Authored study material from the content pack. */
export function StudyTab({ bookId, chapterId, content, isRead }: { bookId: string; chapterId: string; content?: ChapterContent; isRead: boolean }) {
  if (!content)
    return (
      <Card>
        <Empty>No study material for this chapter yet. Your notes and own cards work the same without it.</Empty>
      </Card>
    )
  const keyIdeas = content.keyIdeas.filter((k) => !k.retired)
  return (
    <div className="study">
      {!isRead && (
        <p className="muted small">
          Tip: after reading, try the <a href={href('finish', bookId, chapterId)}>recall dump</a> before looking here. Recalling first, then checking, sticks much better than re-reading.
        </p>
      )}
      <Card title="Summary">
        <Markdown text={content.summary} />
      </Card>
      {keyIdeas.length > 0 && (
        <Card title="Key ideas">
          <details open={isRead}>
            <summary>{isRead ? 'Key ideas' : `Show ${keyIdeas.length} key ideas`}</summary>
            <ol className="key-ideas">
              {keyIdeas.map((k) => (
                <li key={k.id}>
                  <Markdown text={k.text} />
                </li>
              ))}
            </ol>
          </details>
        </Card>
      )}
      {content.terms.length > 0 && (
        <Card title="Terms">
          <dl className="terms">
            {content.terms.map((t) => (
              <div key={t.term}>
                <dt>{t.term}</dt>
                <dd>
                  <Markdown text={t.definition} />
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
      {content.applyPrompts.length > 0 && (
        <Card title="Apply it">
          <p className="muted small">How would you build or use this? Answer in your Scratch notes or out loud.</p>
          <ul>
            {content.applyPrompts.map((p, i) => (
              <li key={i}>
                <Markdown text={p} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
