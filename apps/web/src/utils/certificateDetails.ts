type Snapshot<T> = { detail?: T; error?: string }
type Entry<T> = {
  listeners: Set<() => void>
  controller: AbortController
  snapshot: Snapshot<T>
}
const loading = {}

// Each profile session owns its own queue. Cards and dialogs share a subscription
// until the last consumer leaves the page or closes the dialog.
export function createCertificateDetails<T extends { id: string }>(
  load: (id: string, signal: AbortSignal) => Promise<T>,
) {
  const entries = new Map<string, Entry<T>>()
  const queue = new Set<string>()
  let active = 0

  function publish(entry: Entry<T>, snapshot: Snapshot<T>) {
    if (entry.controller.signal.aborted) return
    entry.snapshot = snapshot
    entry.listeners.forEach(notify => notify())
  }

  async function run(id: string, entry: Entry<T>) {
    active++
    try {
      const detail = await load(id, entry.controller.signal)
      if (detail.id !== id) throw new Error('Unexpected certificate response.')
      publish(entry, { detail })
    } catch (cause) {
      publish(entry, { error: cause instanceof Error && cause.message || 'Unable to load certificate details.' })
    } finally {
      active--
      drain()
    }
  }

  function drain() {
    for (const id of queue) {
      if (active >= 4) break
      queue.delete(id)
      void run(id, entries.get(id)!)
    }
  }

  return {
    snapshot: (id: string): Snapshot<T> => entries.get(id)?.snapshot ?? loading,
    subscribe(id: string, notify: () => void) {
      let entry = entries.get(id)
      if (!entry) {
        entry = { listeners: new Set(), controller: new AbortController(), snapshot: loading }
        entries.set(id, entry)
        queue.add(id)
        queueMicrotask(drain)
      }
      entry.listeners.add(notify)
      return () => {
        entry.listeners.delete(notify)
        if (!entry.listeners.size) {
          entry.controller.abort()
          queue.delete(id)
          entries.delete(id)
        }
      }
    },
    retry(id: string) {
      const entry = entries.get(id)
      if (!entry?.snapshot.error) return
      publish(entry, loading)
      queue.add(id)
      drain()
    },
  }
}
