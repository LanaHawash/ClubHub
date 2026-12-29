import { useEffect, useRef, useState } from 'react'

import { getEventRoster, exportEventRoster } from '../api/events'
import type { EventRoster, EventRosterQuery } from '../api/eventRoster.types.ts'
import type {
  EventRegistrationStatus,
  EventParticipationType,
} from '../api/eventRegistrations.types.ts'
import { useRequestState } from './useRequestState'

const PAGE_SIZE = 20

/** Saves the matching registrations as a file on this computer. */
export async function saveRosterCsv(
  accessToken: string,
  eventId: string,
  query: EventRosterQuery,
) {
  const blob = await exportEventRoster(accessToken, eventId, query)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'event-roster.csv'
  document.body.appendChild(link)

  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

/** Searching, filtering and downloading the people registered for an event. */
export function useEventRoster({ accessToken, eventId, refreshVersion }: {
  accessToken: string
  eventId: string
  refreshVersion: number
}) {
  const [search, setSearch] = useState('')
  const [status, setStatus] =
    useState<EventRegistrationStatus | ''>('')

  const [participation, setParticipation] =
    useState<EventParticipationType | ''>('')

  const [page, setPage] = useState(1)
  const [retry, setRetry] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const exportLock = useRef(false)

  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<EventRoster>(
    JSON.stringify([
      accessToken,
      eventId,
      search,
      status,
      participation,
      page,
      retry,
      refreshVersion,
    ]),
  )

  useEffect(() => {
    const controller = new AbortController()

    const query: EventRosterQuery = {
      search: search.trim() || undefined,
      status: status || undefined,
      participationType: participation || undefined,
      page,
      limit: PAGE_SIZE,
    }

    let inProgress = false

    async function load() {
      if (inProgress || controller.signal.aborted) return

      inProgress = true

      try {
        const result = await getEventRoster(
          accessToken,
          eventId,
          query,
          controller.signal,
        )

        if (!controller.signal.aborted) {
          succeed(result)
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          fail(
            cause instanceof Error
              ? cause.message
              : 'Unable to load registrations.',
          )
        }
      } finally {
        inProgress = false
      }
    }

    const delay = window.setTimeout(
      () => void load(),
      250,
    )

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load()
      }
    }, 15000)

    return () => {
      controller.abort()
      window.clearTimeout(delay)
      window.clearInterval(interval)
    }
  }, [
    accessToken,
    eventId,
    search,
    status,
    participation,
    page,
    succeed,
    fail,
  ])

  async function downloadCsv() {
    if (exportLock.current || !data || error) return

    exportLock.current = true
    setExporting(true)
    setExportError('')

    try {
      await saveRosterCsv(accessToken, eventId, {
        search: search.trim() || undefined,
        status: status || undefined,
        participationType: participation || undefined,
      })
    } catch (cause) {
      setExportError(
        cause instanceof Error
          ? cause.message
          : 'Unable to export registrations.',
      )
    } finally {
      exportLock.current = false
      setExporting(false)
    }
  }

  const totalPages = Math.max(
    1,
    Math.ceil((data?.total ?? 0) / PAGE_SIZE),
  )

  return {
    data, loading, error, retry: () => setRetry(n => n + 1),
    search, setSearch, status, setStatus, participation, setParticipation,
    page, setPage, totalPages,
    exporting, exportError, downloadCsv,
  }
}
