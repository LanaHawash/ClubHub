import { getPendingEventRevisionDecisions } from '../api/events'
import type { PendingEventRevisionDecision } from '../api/eventRevisions.types'

function decisionKey(item: PendingEventRevisionDecision) {
  return JSON.stringify([item.kind, item.revisionId, item.clubId])
}

/** Event changes waiting for this club to answer. */
export async function loadClubDecisions(accessToken: string, clubId: string, signal: AbortSignal) {
  const read = (page: number) =>
    getPendingEventRevisionDecisions(accessToken, { page, limit: 100 }, signal)

  // Offset pages have no snapshot token. Check the account-wide collection
  // before filtering and allow one restart if decisions moved between pages.
  for (let attempt = 0; attempt < 2; attempt++) {
    signal.throwIfAborted()
    const first = await read(1)
    const pages = Math.max(1, Math.ceil(first.total / first.limit))
    if (!Number.isSafeInteger(pages)) throw new Error('Invalid decision count.')

    const decisions = new Map<string, PendingEventRevisionDecision>()
    for (let index = 1; index <= pages; index++) {
      signal.throwIfAborted()
      const batch = index === 1 ? first : await read(index)
      if (batch.total !== first.total || batch.limit !== first.limit || batch.page !== index) break
      for (const item of batch.items) decisions.set(decisionKey(item), item)
    }
    if (decisions.size !== first.total) continue

    if (pages > 1) {
      signal.throwIfAborted()
      const check = await read(1)
      if (check.total !== first.total || check.items.length !== first.items.length ||
        check.items.some((item, i) => item.round !== first.items[i].round ||
          decisionKey(item) !== decisionKey(first.items[i]))) {
        continue
      }
    }

    const items = [...decisions.values()].filter(
      item => item.kind === 'COLLABORATION' && item.clubId === clubId,
    )
    return { ...first, items, total: items.length }
  }
  throw new Error('Pending decisions changed while loading. Refresh to try again.')
}
