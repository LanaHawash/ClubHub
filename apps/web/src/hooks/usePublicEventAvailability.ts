import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import {
  getPublicEventAvailability,
} from '../api/events'

import type {
  PublicEventAvailability,
} from '../api/eventRegistrations.types.ts'

import {
  useRequestState,
} from './useRequestState'

const REFRESH_INTERVAL_MS = 15_000

export function usePublicEventAvailability(
  eventId: string | null,
) {
  const [refreshVersion, setRefreshVersion] =
    useState(0)

  const requestKey = JSON.stringify([
    eventId,
    refreshVersion,
  ])

  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<PublicEventAvailability>(
    requestKey,
  )

  const refresh = useCallback(() => {
    setRefreshVersion(current => current + 1)
  }, [])

  useEffect(() => {
    if (!eventId) return

    const controller = new AbortController()

    let inProgress = false

    async function load(id: string) {
      if (
        inProgress ||
        controller.signal.aborted
      ) {
        return
      }

      inProgress = true

      try {
        const result =
          await getPublicEventAvailability(
            id,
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
              : 'Unable to check event availability.',
          )
        }
      } finally {
        inProgress = false
      }
    }

    void load(eventId)

    const refreshVisible = () => {
      if (
        document.visibilityState === 'visible'
      ) {
        void load(eventId)
      }
    }

    const interval = window.setInterval(
      refreshVisible,
      REFRESH_INTERVAL_MS,
    )

    window.addEventListener(
      'focus',
      refreshVisible,
    )

    document.addEventListener(
      'visibilitychange',
      refreshVisible,
    )

    return () => {
      controller.abort()

      window.clearInterval(interval)

      window.removeEventListener(
        'focus',
        refreshVisible,
      )

      document.removeEventListener(
        'visibilitychange',
        refreshVisible,
      )
    }
  }, [
    eventId,
    succeed,
    fail,
  ])

  return {
    availability: eventId ? data : null,

    loading: Boolean(eventId) && loading,

    error: eventId ? error : null,

    refresh,
  }
}