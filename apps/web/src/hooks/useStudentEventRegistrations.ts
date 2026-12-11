import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import {
  getMyEventRegistrations,
} from '../api/events'

import type {
  EventRegistration,
} from '../api/eventRegistrations.types.ts'

import {
  useRequestState,
} from './useRequestState'

export function useStudentEventRegistrations(
  accessToken: string,
) {
  const [refreshVersion, setRefreshVersion] =
    useState(0)

  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<EventRegistration[]>(
    JSON.stringify([accessToken]),
    true,
  )

  const refresh = useCallback(() => {
    setRefreshVersion(current => current + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    let inProgress = false

    async function load() {
      if (
        inProgress ||
        controller.signal.aborted
      ) {
        return
      }

      inProgress = true

      try {
        const registrations =
          await getMyEventRegistrations(
            accessToken,
            { period: 'all' },
            controller.signal,
          )

        if (!controller.signal.aborted) {
          succeed(registrations)
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          fail(
            cause instanceof Error
              ? cause.message
              : 'Unable to load your events.',
          )
        }
      } finally {
        inProgress = false
      }
    }

    void load()

    function refreshVisible() {
      if (
        document.visibilityState === 'visible'
      ) {
        void load()
      }
    }

    const timer = window.setInterval(
      refreshVisible,
      30_000,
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

      window.clearInterval(timer)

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
    accessToken,
    refreshVersion,
    succeed,
    fail,
  ])

  return {
    data,
    loading,
    error,
    refresh,
  }
}