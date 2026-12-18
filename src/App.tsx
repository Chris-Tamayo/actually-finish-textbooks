import { useEffect, useState, type ReactNode } from 'react'
import { authConfigured, currentUser } from './auth'
import { BookPage } from './pages/BookPage'
import { ChapterPage } from './pages/ChapterPage'
import { FinishPage } from './pages/FinishPage'
import { BrowsePage } from './pages/BrowsePage'
import { legacyRoute } from './lib/back'
import { LibraryPage } from './pages/LibraryPage'
import { NotFound } from './pages/Placeholder'
import { SettingsPage } from './pages/SettingsPage'
import { TodayPage } from './pages/TodayPage'
import { PlanPage } from './pages/PlanPage'
import { QuizPage } from './pages/QuizPage'
import { RecallPage } from './pages/RecallPage'
import { ReviewPage } from './pages/ReviewPage'
import { href, useRoute } from './router'
import { libraryEntries, reviewQueue } from './store'
import { onSyncStatus, startSyncLoop, syncStatus } from './sync'
import { useLive } from './useLive'

/**
 * Routes. Each page is a component in src/pages/ that takes its route params as props.
 */
function page(route: string[]): ReactNode {
  const [a, b, c, d] = legacyRoute(route)
  switch (a) {
    case undefined:
      return <TodayPage />
    case 'books':
      return <LibraryPage />
    case 'browse':
      return <BrowsePage />
    case 'book':
      if (b && !c) return <BookPage bookId={b} />
      if (b && c === 'ch' && d) return <ChapterPage key={`${b}/${d}`} bookId={b} chapterId={d} tab={route[4]} />
      if (b && c === 'plan') return <PlanPage bookId={b} />
      break
    case 'finish':
      if (b && c) return <FinishPage key={`${b}/${c}`} bookId={b} chapterId={c} />
      break
    case 'recall':
      if (b && c === 's' && d) return <RecallPage key={`${b}/s/${d}`} bookId={b} synthesisId={d} />
      if (b && c && !d) return <RecallPage key={`${b}/${c}`} bookId={b} chapterId={c} />
      break
    case 'review':
      if (b === 'starred') return <ReviewPage key="starred" mode="starred" />
      if (b === 'terms') return <ReviewPage key="terms" mode="terms" />
      if (!b) return <ReviewPage key="due" />
      break
    case 'quiz':
      if (b && c) return <QuizPage bookId={b} chapterId={c} />
      break
    case 'settings':
      return <SettingsPage />
  }
  return <NotFound />
}

const NAV = [
  ['', 'Today'],
  ['books', 'My books'],
  ['browse', 'Browse'],
  ['review', 'Review'],
  ['settings', 'Settings'],
] as const

/** 22px stroke icons for the nav (docs/DESIGN.md, Icons). */
const NAV_ICONS: Record<string, ReactNode> = {
  '': <><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M8.5 12l2.5 2.5 4.5-5" /></>,
  books: <path d="M5 4h4v16H5zM10 4h4v16h-4zM15.5 5l3.5 1-3 14-3.5-1z" />,
  browse: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  review: <><rect x="3" y="7" width="14" height="12" rx="2" /><path d="M7 4h12a2 2 0 0 1 2 2v10" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" /></>,
}

function SyncBadge() {
  const [s, setS] = useState(syncStatus())
  useEffect(() => {
    const off = onSyncStatus(setS)
    return () => void off()
  }, [])
  if (!authConfigured) return null
  if (!currentUser()) return <a className="sync-badge" href={href('settings')}>Sign in to sync</a>
  const text = { idle: 'Synced', syncing: 'Syncing…', error: 'Sync error', offline: 'Offline', 'signed-out': 'Signed out' }[s.state]
  return (
    <span className={`sync-badge ${s.state}`} title={s.error}>
      {text}
    </span>
  )
}

export function App() {
  const route = useRoute()
  useEffect(() => startSyncLoop(), [])
  const queue = useLive(reviewQueue, [])
  const owned = useLive(async () => new Set((await libraryEntries()).map((e) => e.bookId)), [])
  // Book pages (and the pages inside a book) belong to My books once the book is in the library, else to Browse.
  const [first, bookId] = legacyRoute(route)
  const inBook = ['book', 'finish', 'recall', 'quiz'].includes(first ?? '')
  const section = inBook ? (owned?.has(bookId) ? 'books' : 'browse') : (first ?? '')
  const reviewCount = queue ? queue.due.length + queue.fresh.length : 0
  return (
    <div className="app">
      <aside className="sidenav">
        <a className="brand" href={href()}>
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={22} height={22} />
          <span>Actually Finish Textbooks</span>
        </a>
        <nav className="nav" aria-label="Main">
          {NAV.map(([path, label]) => {
            const active = section === path
            return (
              <a key={path} href={href(...(path ? [path] : []))} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
                <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {NAV_ICONS[path]}
                </svg>
                {label}
                {path === 'review' && reviewCount > 0 && (
                  <span className="nav-count num" aria-label={`${reviewCount} to review`}>
                    {reviewCount}
                  </span>
                )}
              </a>
            )
          })}
        </nav>
        <div className="sidenav-foot">
          <SyncBadge />
        </div>
      </aside>
      <main className="main">{page(route)}</main>
    </div>
  )
}
