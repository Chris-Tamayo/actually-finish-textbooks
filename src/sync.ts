import type { Table } from 'dexie'
import { API_URL, currentUser, getIdToken } from './auth'
import { db, getMeta, onChange, setMeta, type Synced } from './db'
import { PUSH_BATCH_SIZE, SYNCED_TABLES, type PullResponse, type SyncedTable, type SyncItem } from './shared/sync-contract'

type Status = { state: 'idle' | 'syncing' | 'error' | 'offline' | 'signed-out'; lastSync?: number; error?: string }
let status: Status = { state: 'signed-out' }
const subs = new Set<(s: Status) => void>()
export const syncStatus = () => status
export function onSyncStatus(fn: (s: Status) => void) {
  subs.add(fn)
  return () => void subs.delete(fn)
}
function setStatus(s: Status) {
  status = s
  subs.forEach((fn) => fn(s))
}

const table = (name: SyncedTable) => db[name] as unknown as Table<Synced, string>

async function api(path: string, init: RequestInit = {}) {
  const token = await getIdToken()
  if (!token) throw new Error('signed-out')
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  })
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
  return res.json()
}

export async function push() {
  const items: SyncItem[] = []
  for (const name of SYNCED_TABLES) {
    const rows = await table(name).where('dirty').equals(1).toArray()
    for (const { dirty: _d, ...data } of rows) {
      items.push({ table: name, id: data.id, updatedAt: data.updatedAt, deleted: data.deleted, data })
    }
  }
  for (let i = 0; i < items.length; i += PUSH_BATCH_SIZE) {
    const batch = items.slice(i, i + PUSH_BATCH_SIZE)
    await api('/sync', { method: 'POST', body: JSON.stringify({ items: batch }) })
    for (const it of batch) {
      // Only clear the flag if nothing changed while we were pushing.
      const cur = await table(it.table).get(it.id)
      if (cur && cur.updatedAt === it.updatedAt) await table(it.table).update(it.id, { dirty: 0 })
    }
  }
  return items.length
}

/** The pull cursor belongs to one account: start from scratch when a different user signs in here. */
async function checkAccount() {
  const sub = currentUser()?.sub
  if (!sub) return
  if ((await getMeta<string | undefined>('sync.user', undefined)) !== sub) {
    await db.meta.put({ key: 'sync.cursor', value: 0 })
    await db.meta.put({ key: 'sync.user', value: sub })
  }
}

export async function pull() {
  await checkAccount()
  let cursor = await getMeta<number>('sync.cursor', 0)
  let changed = 0
  for (;;) {
    const res: PullResponse = await api(`/sync?since=${cursor}`)
    for (const it of res.items) {
      if (!SYNCED_TABLES.includes(it.table)) continue
      const t = table(it.table)
      const cur = await t.get(it.id)
      // Last write wins, but never overwrite a local edit that hasn't been pushed and is newer.
      if (!cur || cur.updatedAt < it.updatedAt) {
        await t.put({ ...(it.data as unknown as Synced), dirty: 0 })
        changed++
      }
    }
    cursor = res.cursor
    if (!res.more) break
  }
  await setMeta('sync.cursor', cursor)
  return changed
}

let running: Promise<void> | undefined
export function syncNow(): Promise<void> {
  if (!API_URL) return Promise.resolve()
  if (running) return running
  running = (async () => {
    if (!navigator.onLine) return setStatus({ ...status, state: 'offline' })
    if (!(await getIdToken())) return setStatus({ state: 'signed-out' })
    setStatus({ ...status, state: 'syncing' })
    try {
      await push()
      await pull()
      setStatus({ state: 'idle', lastSync: Date.now() })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setStatus(msg === 'signed-out' ? { state: 'signed-out' } : { ...status, state: 'error', error: msg })
    }
  })().finally(() => (running = undefined))
  return running
}

/** Push soon after local edits, and pull periodically and when the tab regains focus. */
export function startSyncLoop() {
  if (!API_URL) return () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  const soon = () => {
    clearTimeout(timer)
    timer = setTimeout(syncNow, 2000)
  }
  const off = onChange(soon)
  const interval = setInterval(syncNow, 60_000)
  const onFocus = () => document.visibilityState === 'visible' && syncNow()
  window.addEventListener('online', syncNow)
  document.addEventListener('visibilitychange', onFocus)
  window.addEventListener('aft-auth', syncNow)
  syncNow()
  return () => {
    off()
    clearInterval(interval)
    window.removeEventListener('online', syncNow)
    document.removeEventListener('visibilitychange', onFocus)
    window.removeEventListener('aft-auth', syncNow)
  }
}
