import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand, QueryCommand, type PutCommandInput, type QueryCommandInput } from '@aws-sdk/lib-dynamodb'
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda'
import { mockClient } from 'aws-sdk-client-mock'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PULL_PAGE_SIZE, PUSH_BATCH_SIZE, type PullResponse, type PushResponse, type SyncItem } from '../../src/shared/sync-contract.ts'
import { GSI_NAME, SETTLE_MS, handler } from '../lambda/sync.ts'

// ---------- an in-memory table that honours the handler's condition and the GSI query ----------

type Row = Record<string, any> & { PK: string; SK: string; syncedAt: number; updatedAt: number }
let rows: Map<string, Row>
/** Rows a single query page may return before it stops early, like DynamoDB's 1 MB cap. */
let pageCap: number
const ddb = mockClient(DynamoDBDocumentClient)

function put(input: PutCommandInput) {
  expect(input.TableName).toBe('test-table')
  expect(input.ConditionExpression).toBe('attribute_not_exists(PK) OR updatedAt < :u')
  const item = input.Item as Row
  const key = `${item.PK}|${item.SK}`
  const cur = rows.get(key)
  if (cur && !(cur.updatedAt < input.ExpressionAttributeValues![':u'])) {
    throw new ConditionalCheckFailedException({ message: 'The conditional request failed', $metadata: {} })
  }
  rows.set(key, { ...item })
  return {}
}

function query(input: QueryCommandInput) {
  expect(input.IndexName).toBe(GSI_NAME)
  expect(input.KeyConditionExpression).toBe('PK = :pk AND syncedAt BETWEEN :from AND :to')
  const v = input.ExpressionAttributeValues!
  const start = input.ExclusiveStartKey as Row | undefined
  const sorted = [...rows.values()]
    .filter((r) => r.PK === v[':pk'] && r.syncedAt >= v[':from'] && r.syncedAt <= v[':to'])
    .sort((a, b) => a.syncedAt - b.syncedAt || a.SK.localeCompare(b.SK))
  const from = start ? sorted.findIndex((r) => r.SK === start.SK) + 1 : 0
  const take = Math.min(input.Limit ?? Infinity, pageCap)
  const items = sorted.slice(from, from + take)
  const last = items[items.length - 1]
  const more = from + items.length < sorted.length
  return { Items: items, LastEvaluatedKey: more && last ? { PK: last.PK, SK: last.SK, syncedAt: last.syncedAt } : undefined }
}

beforeEach(() => {
  rows = new Map()
  pageCap = Infinity
  ddb.reset()
  ddb.on(PutCommand).callsFake(put)
  ddb.on(QueryCommand).callsFake(query)
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
})
afterEach(() => vi.useRealTimers())

// ---------- helpers ----------

function event(method: 'GET' | 'POST', opts: { sub?: string | null; body?: unknown; since?: string; base64?: boolean } = {}) {
  const sub = opts.sub === undefined ? 'user-a' : opts.sub
  const raw = opts.body === undefined ? undefined : JSON.stringify(opts.body)
  return {
    requestContext: { http: { method }, authorizer: { jwt: { claims: sub ? { sub } : {}, scopes: [] } } },
    queryStringParameters: opts.since === undefined ? undefined : { since: opts.since },
    body: raw && opts.base64 ? Buffer.from(raw).toString('base64') : raw,
    isBase64Encoded: Boolean(opts.base64),
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer
}

const item = (id: string, updatedAt: number, extra: Partial<SyncItem> = {}): SyncItem => ({
  table: 'notes',
  id,
  updatedAt,
  data: { id, updatedAt, body: `note ${id} v${updatedAt}` },
  ...extra,
})

async function push(items: SyncItem[], sub?: string) {
  const res = await handler(event('POST', { body: { items }, sub }))
  expect(res.statusCode).toBe(200)
  return JSON.parse(res.body!) as PushResponse
}

async function pull(since: number, sub?: string) {
  const res = await handler(event('GET', { since: String(since), sub }))
  expect(res.statusCode).toBe(200)
  return JSON.parse(res.body!) as PullResponse
}

/** Pull everything, following `more`, as a client would. */
async function pullAll(since = 0, sub?: string) {
  const items: SyncItem[] = []
  let cursor = since
  let pages = 0
  for (;;) {
    const res = await pull(cursor, sub)
    items.push(...res.items)
    cursor = res.cursor
    pages++
    if (!res.more) return { items, cursor, pages }
  }
}

const settle = () => vi.advanceTimersByTime(SETTLE_MS + 1)

// ---------- push ----------

describe('POST /sync', () => {
  it('stores items under the caller with a server-stamped syncedAt', async () => {
    expect(await push([item('n1', 50), item('n2', 60, { deleted: true })])).toEqual({ accepted: 2, stale: 0 })
    const stored = rows.get('USER#user-a|notes#n1')!
    expect(stored).toMatchObject({ updatedAt: 50, syncedAt: 1_000_000, deleted: false })
    expect(JSON.parse(stored.data)).toEqual(item('n1', 50).data)
    expect(rows.get('USER#user-a|notes#n2')!.deleted).toBe(true)
  })

  it('lets the newer write win and counts the older one as stale', async () => {
    await push([item('n1', 100)])
    expect(await push([item('n1', 200)])).toEqual({ accepted: 1, stale: 0 })
    expect(await push([item('n1', 150), item('n1', 200)])).toEqual({ accepted: 0, stale: 2 })
    expect(rows.get('USER#user-a|notes#n1')!.updatedAt).toBe(200)
    expect(JSON.parse(rows.get('USER#user-a|notes#n1')!.data).body).toBe('note n1 v200')
  })

  it('takes the user from the token, not the body', async () => {
    await push([item('n1', 1)], 'user-b')
    expect([...rows.keys()]).toEqual(['USER#user-b|notes#n1'])
  })

  it('decodes base64 bodies', async () => {
    const res = await handler(event('POST', { body: { items: [item('n1', 1)] }, base64: true }))
    expect(JSON.parse(res.body!)).toEqual({ accepted: 1, stale: 0 })
  })

  it('rejects bad input without writing anything', async () => {
    const bad = [
      'not json',
      {},
      { items: Array.from({ length: PUSH_BATCH_SIZE + 1 }, (_, i) => item(`n${i}`, 1)) },
      { items: [{ ...item('n1', 1), table: 'meta' }] },
      { items: [{ ...item('n1', 1), id: '' }] },
      { items: [{ ...item('n1', 1), updatedAt: '5' }] },
      { items: [item('ok', 1), { ...item('n1', 1), data: [] }] },
      { items: [item('ok', 1), { ...item('big', 1), data: { body: 'x'.repeat(400_000) } }] },
    ]
    for (const body of bad) {
      const ev = event('POST', { body })
      if (body === 'not json') ev.body = 'not json'
      expect((await handler(ev)).statusCode).toBe(400)
    }
    expect(rows.size).toBe(0)
  })

  it('returns 401 without a sub and 500 on DynamoDB errors', async () => {
    expect((await handler(event('POST', { body: { items: [] }, sub: null }))).statusCode).toBe(401)
    ddb.on(PutCommand).rejects(new Error('boom'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await handler(event('POST', { body: { items: [item('n1', 1)] } }))).statusCode).toBe(500)
  })
})

// ---------- pull ----------

describe('GET /sync', () => {
  it('returns items changed since the cursor, oldest first, only for the caller', async () => {
    await push([item('n1', 1)])
    vi.advanceTimersByTime(10)
    await push([item('n2', 1, { deleted: true })])
    await push([item('other', 1)], 'user-b')
    settle()

    const all = await pull(0)
    expect(all.items.map((i) => i.id)).toEqual(['n1', 'n2'])
    expect(all.items[0]).toEqual(item('n1', 1))
    expect(all.items[1].deleted).toBe(true)
    expect(all.cursor).toBe(1_000_010)
    expect(all.more).toBe(false)

    expect((await pull(1_000_000)).items.map((i) => i.id)).toEqual(['n2'])
    expect(await pull(all.cursor)).toEqual({ items: [], cursor: all.cursor, more: false })
  })

  it('holds back items until the settle window passes', async () => {
    await push([item('n1', 1)])
    expect(await pull(0)).toEqual({ items: [], cursor: 0, more: false })
    settle()
    expect((await pull(0)).items).toHaveLength(1)
  })

  it('pages at PULL_PAGE_SIZE with a cursor that resumes where the last page ended', async () => {
    const total = PULL_PAGE_SIZE * 2 + 37
    for (let i = 0; i < total; i++) {
      await push([item(`n${String(i).padStart(4, '0')}`, 1)])
      vi.advanceTimersByTime(1)
    }
    settle()

    const first = await pull(0)
    expect(first.items).toHaveLength(PULL_PAGE_SIZE)
    expect(first.more).toBe(true)
    expect(first.cursor).toBe(first.items.length && rows.get(`USER#user-a|notes#${first.items.at(-1)!.id}`)!.syncedAt)

    const { items, pages } = await pullAll()
    expect(pages).toBe(3)
    expect(new Set(items.map((i) => i.id)).size).toBe(total)
  })

  it('never splits items that share a syncedAt across pages', async () => {
    // 495 items, then a push of 25 in the same millisecond straddling the page boundary.
    for (let i = 0; i < PULL_PAGE_SIZE - 5; i++) {
      await push([item(`a${String(i).padStart(4, '0')}`, 1)])
      vi.advanceTimersByTime(1)
    }
    await push(Array.from({ length: PUSH_BATCH_SIZE }, (_, i) => item(`b${i}`, 1)))
    settle()

    const first = await pull(0)
    expect(first.items).toHaveLength(PULL_PAGE_SIZE - 5)
    expect(first.more).toBe(true)
    const second = await pull(first.cursor)
    expect(second.items).toHaveLength(PUSH_BATCH_SIZE)
    expect(second.more).toBe(false)
  })

  it('keeps reading when DynamoDB stops a query page early', async () => {
    pageCap = 120
    for (let i = 0; i < PULL_PAGE_SIZE + 10; i++) {
      await push([item(`n${String(i).padStart(4, '0')}`, 1)])
      vi.advanceTimersByTime(1)
    }
    settle()
    const first = await pull(0)
    expect(first.items).toHaveLength(PULL_PAGE_SIZE)
    expect(first.more).toBe(true)
    const { items } = await pullAll()
    expect(items).toHaveLength(PULL_PAGE_SIZE + 10)
  })

  it('a stale push is not re-sent on pull, the newer stored version is', async () => {
    await push([item('n1', 200)])
    settle()
    const { cursor } = await pull(0)
    await push([item('n1', 100)])
    settle()
    expect((await pull(cursor)).items).toEqual([])
    expect((await pull(0)).items).toEqual([item('n1', 200)])
  })

  it('rejects a bad cursor', async () => {
    for (const since of ['-1', 'abc', '1.5']) {
      expect((await handler(event('GET', { since }))).statusCode).toBe(400)
    }
    expect((await handler(event('GET'))).statusCode).toBe(200)
  })
})
