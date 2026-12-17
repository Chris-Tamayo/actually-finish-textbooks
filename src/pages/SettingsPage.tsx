import { useEffect, useRef, useState } from 'react'
import { authConfigured, login, logout, socialProviders, useUser, type Provider } from '../auth'
import { Card } from '../components/ui'
import { backupDue, exportAll, getSettings, importAll, lastExportedAt, markExported, saveSettings, type Settings } from '../store'
import { onSyncStatus, syncNow, syncStatus } from '../sync'
import { useLive } from '../useLive'
import './SettingsPage.css'

const PROVIDER_LABEL: Record<Provider, string> = { COGNITO: 'Email', Google: 'Continue with Google', SignInWithApple: 'Continue with Apple' }

const fmt = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function useSyncStatus() {
  const [s, setS] = useState(syncStatus())
  useEffect(() => onSyncStatus(setS), [])
  return s
}

function AccountCard() {
  const user = useUser()
  const sync = useSyncStatus()

  if (!authConfigured) {
    return (
      <Card title="Account">
        <p className="muted">
          This build is local-only: everything is saved in this browser, and there is no sign-in or sync. Use Backup below to move data
          between devices.
        </p>
      </Card>
    )
  }

  if (!user) {
    return (
      <Card title="Account">
        <p className="muted">Sign in to sync your progress, notes and cards between devices. Without an account, data stays in this browser.</p>
        <div className="row">
          <button className="btn primary" onClick={() => login('COGNITO')}>
            Sign in with email
          </button>
          <button className="btn" onClick={() => login('COGNITO', { signUp: true })}>
            Create account
          </button>
        </div>
        {socialProviders.length > 0 && (
          <div className="row">
            {socialProviders.map((p) => (
              <button key={p} className="btn" onClick={() => login(p)}>
                {PROVIDER_LABEL[p]}
              </button>
            ))}
          </div>
        )}
        <p className="muted small">Anything already in this browser is uploaded to your account the first time you sign in.</p>
      </Card>
    )
  }

  const stateText = {
    idle: sync.lastSync ? `Synced ${fmt(sync.lastSync)}` : 'Synced',
    syncing: 'Syncing…',
    error: `Sync failed: ${sync.error ?? 'unknown error'}`,
    offline: 'Offline. Changes sync when you reconnect.',
    'signed-out': 'Not synced yet',
  }[sync.state]

  return (
    <Card title="Account">
      <p>
        Signed in as <strong>{user.email ?? 'your account'}</strong>
      </p>
      <p className={`small ${sync.state === 'error' ? 'settings-error' : 'muted'}`} role="status">
        {stateText}
      </p>
      <div className="row">
        <button className="btn primary" onClick={() => syncNow()} disabled={sync.state === 'syncing'}>
          Sync now
        </button>
        <button className="btn" onClick={() => logout()}>
          Sign out
        </button>
      </div>
      <p className="muted small">Signing out keeps a copy of your data in this browser.</p>
    </Card>
  )
}

function NumberField({ label, hint, value, min, max, onSave }: { label: string; hint: string; value: number; min: number; max: number; onSave: (n: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  return (
    <label className="settings-field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => (text === '' ? setText(String(value)) : onSave(Number(text)))}
      />
      <span className="muted small">{hint}</span>
    </label>
  )
}

function ReviewCard() {
  const settings = useLive(getSettings, [])
  if (!settings) return null
  const save = (next: Partial<Settings>) => saveSettings(next)
  return (
    <Card title="Reviews">
      <NumberField label="New cards per day" hint="New cards introduced each day, across all books." value={settings.newPerDay} min={0} max={200} onSave={(newPerDay) => save({ newPerDay })} />
      <NumberField
        label="Maximum reviews per day"
        hint="Due cards beyond this wait until tomorrow."
        value={settings.maxReviewsPerDay}
        min={0}
        max={2000}
        onSave={(maxReviewsPerDay) => save({ maxReviewsPerDay })}
      />
      <label className="settings-field">
        <span>
          Target retention: <strong>{Math.round(settings.retention * 100)}%</strong>
        </span>
        <input
          type="range"
          min={0.8}
          max={0.95}
          step={0.01}
          value={settings.retention}
          onChange={(e) => save({ retention: Number(e.target.value) })}
        />
        <span className="muted small">How likely you are to remember a card when it comes due. Higher means more reviews. 90% suits most people.</span>
      </label>
    </Card>
  )
}

function BackupCard() {
  const data = useLive(async () => ({ last: await lastExportedAt(), due: await backupDue() }), [])
  const file = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()

  async function doExport() {
    const backup = await exportAll()
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `actually-finish-textbooks-${backup.exportedAt.slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    await markExported()
    setMessage({ ok: true, text: 'Backup downloaded.' })
  }

  async function doImport(f: File) {
    try {
      await importAll(JSON.parse(await f.text()))
      setMessage({ ok: true, text: `Imported ${f.name}. Newer entries already on this device were kept.` })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof SyntaxError ? 'That file is not valid JSON.' : e instanceof Error ? e.message : String(e) })
    } finally {
      if (file.current) file.current.value = ''
    }
  }

  return (
    <Card title="Backup">
      <p className="muted">Download everything (progress, notes, cards, plans, review history) as one JSON file, or restore from one.</p>
      {data?.due && (
        <p className="settings-reminder" role="note">
          {data.last ? 'It has been more than a week since your last backup.' : "You haven't made a backup yet."}
        </p>
      )}
      <p className="small muted">Last exported: {data?.last ? fmt(data.last) : 'never'}</p>
      <div className="row">
        <button className="btn primary" onClick={doExport}>
          Export
        </button>
        <button className="btn" onClick={() => file.current?.click()}>
          Import…
        </button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])} />
      </div>
      {message && (
        <p className={`small ${message.ok ? 'muted' : 'settings-error'}`} role="status">
          {message.text}
        </p>
      )}
    </Card>
  )
}

function InstallCard() {
  const standalone = typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches
  if (standalone) return null
  return (
    <Card title="Install on your phone">
      <p className="muted small">
        iPhone or iPad: open this site in Safari, tap Share, then <strong>Add to Home Screen</strong>. Android: in Chrome, open the menu and tap{' '}
        <strong>Install app</strong>. Once opened, it works offline.
      </p>
    </Card>
  )
}

export function SettingsPage() {
  return (
    <div className="page settings">
      <h1>Settings</h1>
      <AccountCard />
      <ReviewCard />
      <BackupCard />
      <InstallCard />
    </div>
  )
}
