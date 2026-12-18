import { Markdown } from '../../components/Markdown'
import { Card, Empty } from '../../components/ui'
import type { ChapterContent } from '../../content/schema'
import { studyView } from '../../lib/study'
import { href } from '../../router'

/**
 * Authored study material from the content pack (spec 6.3). The short preview and the pre-reading
 * questions sit at the top of the chapter page (ChapterIntro). Before the chapter's recall dump the
 * full summary stays one tap away here, so it doesn't stand in for the chapter at recall time. Afterwards the
 * summary and key ideas open by default, as feedback on what was missed.
 */
export function StudyTab({ bookId, chapterId, content, recalled }: { bookId: string; chapterId: string; content?: ChapterContent; recalled: boolean }) {
  if (!content)
    return (
      <Card>
        <Empty>Study material for this chapter is coming soon. Your notes and own cards work the same without it.</Empty>
      </Card>
    )
  const keyIdeas = content.keyIdeas.filter((k) => !k.retired)
  const view = studyView(content, recalled)
  return (
    <div className="study">
      {!view.open && (
        <p className="muted small">
          After reading, do the <a href={href('finish', bookId, chapterId)}>recall dump</a> before the full summary. Recalling first, then checking, sticks much better than re-reading. The summary opens here once you have.
        </p>
      )}
      {(view.open || view.hasMore) && (
        <Card title="Summary">
          {view.open ? (
            <Markdown text={content.summary} />
          ) : (
            <details>
              <summary>Show full summary</summary>
              <Markdown text={content.summary} />
            </details>
          )}
        </Card>
      )}
      {keyIdeas.length > 0 && (
        <Card title="Key ideas">
          <details open={view.open}>
            <summary>{view.open ? 'Key ideas' : `Show ${keyIdeas.length} key ideas`}</summary>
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
      {content.compareTables
        .filter((t) => !t.retired)
        .map((t) => (
          <Card key={t.id} title={t.title}>
            <div className="compare-scroll">
              <table className="compare compare-static">
                <thead>
                  <tr>
                    <th />
                    {t.columns.map((c, i) => (
                      <th key={i} scope="col">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((row, ri) => (
                    <tr key={ri}>
                      <th scope="row">{row.label}</th>
                      {t.columns.map((_, ci) => (
                        <td key={ci}>
                          <Markdown text={row.cells[ci] ?? ''} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))}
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
