/**
 * POST /sync and GET /sync, per src/shared/sync-contract.ts.
 *
 * API Gateway's JWT authorizer has already checked the Cognito ID token, so the caller's `sub`
 * is read from the request context and never from the body.
 */
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from 'aws-lambda'
import {
  PULL_PAGE_SIZE,
  PUSH_BATCH_SIZE,
  SYNCED_TABLES,
  type PullResponse,
  type PushResponse,
  type SyncItem,
  type SyncedTable,
} from '../../src/shared/sync-contract.ts'

export const GSI_NAME = 'bySyncedAt'

/**
 * Pull only returns items stamped at least this long ago. The GSI is eventually consistent and
 * concurrent pushes stamp `syncedAt` before their write lands, so without a settle window a pull
 * could move the cursor past an item that becomes visible a moment later, and that item would
 * never be pulled. Items show up on other devices this much later, which is fine for this app.
 */
export const SETTLE_MS = 5_000

/** DynamoDB's item limit is 400 KB; keep headroom for keys and attributes. */
const MAX_DATA_BYTES = 350_000

const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
})

type Event = APIGatewayProxyEventV2WithJWTAuthorizer
type Result = APIGatewayProxyStructuredResultV2

class BadRequest extends Error {}

const json = (statusCode: number, body: unknown): Result => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

const tableName = () => {
  const name = process.env.TABLE_NAME
  if (!name) throw new Error('TABLE_NAME is not set')
  return name
}

export async function handler(event: Event): Promise<Result> {
  const sub = event.requestContext.authorizer?.jwt?.claims?.sub
  if (typeof sub !== 'string' || !sub) return json(401, { error: 'unauthorized' })
  const pk = `USER#${sub}`
  try {
    const method = event.requestContext.http.method
    if (method === 'POST') return json(200, await pushItems(pk, parsePush(event)))
    if (method === 'GET') return json(200, await pullItems(pk, parseSince(event)))
    return json(405, { error: 'method not allowed' })
  } catch (e) {
    if (e instanceof BadRequest) return json(400, { error: e.message })
    console.error(e)
    return json(500, { error: 'internal error' })
  }
}

// ---------- push ----------

interface Incoming {
  table: SyncedTable
  id: string
  updatedAt: number
  deleted: boolean
  /** `data` already serialized, so its size is checked before anything is written. */
  data: string
}

function parsePush(event: Event): Incoming[] {
  let body: unknown
  try {
    const raw = event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString('utf8') : (event.body ?? '')
    body = JSON.parse(raw)
  } catch {
    throw new BadRequest('body must be JSON')
  }
  const items = (body as { items?: unknown })?.items
  if (!Array.isArray(items)) throw new BadRequest('items must be an array')
  if (items.length > PUSH_BATCH_SIZE) throw new BadRequest(`at most ${PUSH_BATCH_SIZE} items per push`)
  return items.map((it, i) => {
    const { table, id, updatedAt, deleted, data } = (it ?? {}) as Partial<SyncItem>
    if (!SYNCED_TABLES.includes(table as SyncedTable)) throw new BadRequest(`items[${i}].table is not a synced table`)
    if (typeof id !== 'string' || !id || id.length > 512) throw new BadRequest(`items[${i}].id must be a non-empty string`)
    if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) throw new BadRequest(`items[${i}].updatedAt must be a number`)
    if (deleted !== undefined && typeof deleted !== 'boolean') throw new BadRequest(`items[${i}].deleted must be a boolean`)
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new BadRequest(`items[${i}].data must be an object`)
    const json = JSON.stringify(data)
    if (Buffer.byteLength(json) > MAX_DATA_BYTES) throw new BadRequest(`items[${i}] is too large to sync`)
    return { table: table as SyncedTable, id, updatedAt, deleted: deleted === true, data: json }
  })
}

async function pushItems(pk: string, items: Incoming[]): Promise<PushResponse> {
  const now = Date.now()
  const results = await Promise.all(
    items.map(async (it) => {
      try {
        await doc.send(
          new PutCommand({
            TableName: tableName(),
            Item: { PK: pk, SK: `${it.table}#${it.id}`, updatedAt: it.updatedAt, syncedAt: now, deleted: it.deleted, data: it.data },
            // Last write wins: keep the item only if it's newer than what's stored.
            ConditionExpression: 'attribute_not_exists(PK) OR updatedAt < :u',
            ExpressionAttributeValues: { ':u': it.updatedAt },
          }),
        )
        return true
      } catch (e) {
        if (e instanceof ConditionalCheckFailedException) return false
        throw e
      }
    }),
  )
  const accepted = results.filter(Boolean).length
  return { accepted, stale: results.length - accepted }
}

// ---------- pull ----------

function parseSince(event: Event): number {
  const raw = event.queryStringParameters?.since ?? '0'
  const since = Number(raw)
  if (!Number.isSafeInteger(since) || since < 0) throw new BadRequest('since must be a non-negative integer')
  return since
}

interface Row {
  SK: string
  updatedAt: number
  syncedAt: number
  deleted?: boolean
  data: string
}

async function pullItems(pk: string, since: number): Promise<PullResponse> {
  const upTo = Date.now() - SETTLE_MS
  if (upTo <= since) return { items: [], cursor: since, more: false }

  // Read one past the page size to learn whether another page exists. A query page can stop
  // early at 1 MB, so keep reading until we have enough rows or the range is exhausted.
  const rows: Row[] = []
  let startKey: Record<string, unknown> | undefined
  do {
    const res = await doc.send(
      new QueryCommand({
        TableName: tableName(),
        IndexName: GSI_NAME,
        KeyConditionExpression: 'PK = :pk AND syncedAt BETWEEN :from AND :to',
        ExpressionAttributeValues: { ':pk': pk, ':from': since + 1, ':to': upTo },
        Limit: PULL_PAGE_SIZE + 1 - rows.length,
        ExclusiveStartKey: startKey,
      }),
    )
    rows.push(...((res.Items ?? []) as Row[]))
    startKey = res.LastEvaluatedKey
  } while (startKey && rows.length <= PULL_PAGE_SIZE)

  let page = rows.slice(0, PULL_PAGE_SIZE)
  const more = rows.length > PULL_PAGE_SIZE
  if (more) {
    // The next page starts after `cursor`, so never split a group of rows that share one
    // syncedAt across pages: if the first row of the next page shares the last row's syncedAt,
    // drop that group here and let the next page return it whole. (A whole page with one
    // syncedAt would need 20+ pushes landing in the same millisecond; then it goes out as is.)
    const next = rows[PULL_PAGE_SIZE].syncedAt
    const trimmed = page.filter((r) => r.syncedAt < next)
    if (trimmed.length > 0) page = trimmed
  }

  const items = page.map(toItem)
  const cursor = page.length ? page[page.length - 1].syncedAt : since
  return { items, cursor, more }
}

function toItem(row: Row): SyncItem {
  const sep = row.SK.indexOf('#')
  const item: SyncItem = {
    table: row.SK.slice(0, sep) as SyncedTable,
    id: row.SK.slice(sep + 1),
    updatedAt: row.updatedAt,
    data: JSON.parse(row.data),
  }
  if (row.deleted) item.deleted = true
  return item
}
