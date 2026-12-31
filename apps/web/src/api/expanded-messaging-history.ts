type SequencedMessage = {
  id: string
  sequence: string
}

export function compareMessageSequences(
  first: string,
  second: string,
): number {
  const a = BigInt(first)
  const b = BigInt(second)

  if (a < b) return -1
  if (a > b) return 1

  return 0
}

export function mergeExpandedMessages<
  T extends SequencedMessage,
>(
  existing: readonly T[],
  incoming: readonly T[],
): T[] {
  const messages = new Map<string, T>()

  for (const message of existing) {
    messages.set(message.id, message)
  }

  for (const message of incoming) {
    messages.set(message.id, message)
  }

  return [...messages.values()].sort(
    (a, b) =>
      compareMessageSequences(
        a.sequence,
        b.sequence,
      ),
  )
}

export function latestVisibleSequence(
  messages: readonly SequencedMessage[],
): string {
  let latest = '0'

  for (const message of messages) {
    if (
      compareMessageSequences(
        message.sequence,
        latest,
      ) > 0
    ) {
      latest = message.sequence
    }
  }

  return latest
}

export function shouldAdvanceReadSequence(
  current: string,
  requested: string,
): boolean {
  return compareMessageSequences(
    requested,
    current,
  ) > 0
}

export function combineMessagingUnreadCounts(
  ...counts: Array<number | null>
): number | null {
  let total = 0

  for (const count of counts) {
    if (
      count === null ||
      !Number.isSafeInteger(count) ||
      count < 0
    ) {
      return null
    }

    total += count

    if (!Number.isSafeInteger(total)) {
      return null
    }
  }

  return total
}
export function hasExpandedHistoryOverlap(
  existing: readonly SequencedMessage[],
  incoming: readonly SequencedMessage[],
): boolean {
  const existingIds = new Set(
    existing.map(message => message.id),
  )

  return incoming.some(message =>
    existingIds.has(message.id),
  )
}