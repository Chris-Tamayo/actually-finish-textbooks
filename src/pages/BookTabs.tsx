import { href } from '../router'

/** The book page's segmented control: Chapters / Reading plan (docs/DESIGN.md, Segmented control). */
export function BookTabs({ bookId, current }: { bookId: string; current: 'chapters' | 'plan' }) {
  return (
    <nav className="seg book-tabs" aria-label="Book sections">
      <a href={href('book', bookId)} aria-current={current === 'chapters' ? 'page' : undefined}>
        Chapters
      </a>
      <a href={href('book', bookId, 'plan')} aria-current={current === 'plan' ? 'page' : undefined}>
        Reading plan
      </a>
    </nav>
  )
}
