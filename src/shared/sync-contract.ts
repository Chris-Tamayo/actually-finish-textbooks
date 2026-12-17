/**
 * Sync API contract between the app (src/sync.ts) and the backend (infra/lambda).
 * Both sides import this file. Change it only with both sides in the same PR.
 *
 * Auth: every request sends `Authorization: Bearer <Cognito ID token>`. The API Gateway JWT
 * authorizer validates it (issuer = user pool, audience = app client id); the Lambda reads `sub`.
 *
 * POST /sync   body: PushRequest   -> PushResponse
 *   Upsert each item for the caller. Server keeps an item only if its updatedAt is newer than the
 *   stored one (last write wins). Server stamps every accepted item with syncedAt = server time (ms).
 *
 * GET /sync?since=<cursor>   -> PullResponse
 *   Items whose syncedAt > cursor, oldest first, at most PULL_PAGE_SIZE. `cursor` in the response is
 *   the largest syncedAt returned (or the request cursor if none). `more` = another page exists.
 *
 * DynamoDB layout (one table):
 *   PK = "USER#<sub>", SK = "<table>#<id>", attributes: updatedAt, syncedAt, deleted, data (JSON string)
 *   GSI "bySyncedAt": PK, syncedAt (number)
 */
export const SYNCED_TABLES = ['enrollments', 'progress', 'cardStates', 'ownCards', 'notes', 'plans', 'attempts', 'reviewLogs'] as const
export type SyncedTable = (typeof SYNCED_TABLES)[number]

export const PUSH_BATCH_SIZE = 25
export const PULL_PAGE_SIZE = 500

export interface SyncItem {
  table: SyncedTable
  id: string
  /** Client clock, ms. Used for last-write-wins. */
  updatedAt: number
  deleted?: boolean
  /** The full record as stored in IndexedDB, minus the local `dirty` flag. */
  data: Record<string, unknown>
}

export interface PushRequest {
  items: SyncItem[]
}
export interface PushResponse {
  accepted: number
  /** Items the server already had a newer version of. The client will receive those on pull. */
  stale: number
}

export interface PullResponse {
  items: SyncItem[]
  cursor: number
  more: boolean
}
