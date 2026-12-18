import { useEffect, useState, type ReactNode } from 'react'
import { authConfigured, currentUser } from './auth'
import { BookPage } from './pages/BookPage'
import { ChapterPage } from './pages/ChapterPage'
import { FinishPage } from './pages/FinishPage'
import { FlashcardsPage } from './pages/FlashcardsPage'
import { BrowsePage } from './pages/BrowsePage'
import { parseShelf } from './lib/library'
import { LibraryPage } from './pages/LibraryPage'
import { NotFound } from './pages/Placeholder'
import { SettingsPage } from './pages/SettingsPage'
import { TodayPage } from './pages/TodayPage'
import { PlanPage } from './pages/PlanPage'
import { QuizPage } from './pages/QuizPage'
import { RecallPage } from './pages/RecallPage'
import { ReviewPage } from './pages/ReviewPage'
import { href, useRoute } from './router'
import { reviewQueue } from './store'
import { onSyncStatus, startSyncLoop, syncStatus } from './sync'
import { useLive } from './useLive'

/**
 * Routes. Each page is a component in src/pages/ that takes its route params as props.
 */
function page(route: string[]): ReactNode {
  const [a, b, c, d] = route
  switch (a) {
    case undefined:
      return <TodayPage />
    case 'library':
      if (b === 'browse') return <BrowsePage />
      return <LibraryPage key={b ?? 'reading'} shelf={parseShelf(b)} />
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
    case 'cards':
      if (b && c && (!d || d === 'starred')) return <FlashcardsPage key={route.join('/')} bookId={b} chapterId={c} starredOnly={d === 'starred'} />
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
  ['library', 'Library'],
  ['review', 'Review'],
  ['settings', 'Settings'],
] as const

/** 22px stroke icons for the nav (docs/DESIGN.md, Icons). */
const NAV_ICONS: Record<string, ReactNode> = {
  '': <><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M8.5 12l2.5 2.5 4.5-5" /></>,
  library: <path d="M5 4h4v16H5zM10 4h4v16h-4zM15.5 5l3.5 1-3 14-3.5-1z" />,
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
  const section = route[0] ?? ''
  const queue = useLive(reviewQueue, [])
  const reviewCount = queue ? queue.due.length + queue.fresh.length : 0
  // Flashcard study takes over the whole window, like Quizlet: no sidebar or tab bar.
  if (section === 'cards') return page(route)
  return (
    <div className="app">
      <aside className="sidenav">
        <a className="brand" href={href()}>
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={22} height={22} />
          <span>Actually Finish Textbooks</span>
        </a>
        <nav className="nav" aria-label="Main">
          {NAV.map(([path, label]) => {
            const active = section === path || (path === 'library' && section === 'book')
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
