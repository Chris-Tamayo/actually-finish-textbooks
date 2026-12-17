/**
 * A review session works on a snapshot of the queue taken when it starts.
 * Cards graded into a short learning step (Again, or a new card's first Good) come back
 * later in the same session, like Anki's learn-ahead limit, so a session ends with nothing due soon.
 */
export const LEARN_AHEAD_MS = 20 * 60_000


/** True if a card now due at `dueIso` should come back before the session ends. */
export function comesBackThisSession(dueIso: string, now = new Date()) {
  return new Date(dueIso).getTime() - now.getTime() <= LEARN_AHEAD_MS
}

/**
 * Remove the head of the session and, if it comes back this session, put the graded version
 * a few cards later (or at the end), so it isn't shown twice in a row when other cards wait.
 */
export function advance<C>(queue: C[], graded: C, comesBack: boolean, gap = 3): C[] {
  const rest = queue.slice(1)
  if (!comesBack) return rest
  const at = Math.min(gap, rest.length)
  return [...rest.slice(0, at), graded, ...rest.slice(at)]
}

export interface SessionStats {
  reviewed: number
  again: number
}
