import { useEffect, useState, type ReactNode } from 'react'
import { authConfigured, currentUser } from './auth'
import { BookPage } from './pages/BookPage'
import { FinishPage } from './pages/FinishPage'
import { LibraryPage } from './pages/LibraryPage'
import { NotFound, Placeholder } from './pages/Placeholder'
import { RecallPage } from './pages/RecallPage'
import { href, useRoute } from './router'
import { onSyncStatus, startSyncLoop, syncStatus } from './sync'

/**
 * Routes. Each page is a component in src/pages/ that takes its route params as props.
 * Placeholders name the task in docs/TASKS.md that builds them.
 */
function page(route: string[]): ReactNode {
  const [a, b, c, d] = route
  switch (a) {
    case undefined:
      return <Placeholder title="Today" task="T5" />
    case 'library':
      return <LibraryPage />
    case 'book':
      if (b && !c) return <BookPage bookId={b} />
      if (b && c === 'ch' && d) return <Placeholder title="Chapter: notes and study material" task="T3" />
      if (b && c === 'plan') return <Placeholder title="Reading plan" task="T2" />
      break
    case 'finish':
      if (b && c) return <FinishPage key={`${b}/${c}`} bookId={b} chapterId={c} />
      break
    case 'recall':
      if (b && c === 's' && d) return <RecallPage key={`${b}/s/${d}`} bookId={b} synthesisId={d} />
      if (b && c && !d) return <RecallPage key={`${b}/${c}`} bookId={b} chapterId={c} />
      break
    case 'review':
      return <Placeholder title="Review" task="T1" />
    case 'quiz':
      return <Placeholder title="Quiz" task="T1" />
    case 'settings':
      return <Placeholder title="Settings, backup, account" task="T6" />
  }
  return <NotFound />
}

const NAV = [
  ['', 'Today'],
  ['library', 'Library'],
  ['review', 'Review'],
  ['settings', 'Settings'],
] as const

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
  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href={href()}>
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={22} height={22} />
          <span>Actually Finish Textbooks</span>
        </a>
        <nav className="nav">
          {NAV.map(([path, label]) => (
            <a key={path} href={href(...(path ? [path] : []))} className={section === path || (path === 'library' && section === 'book') ? 'active' : ''}>
              {label}
            </a>
          ))}
        </nav>
        <SyncBadge />
      </header>
      <main className="main">{page(route)}</main>
    </div>
  )
}
