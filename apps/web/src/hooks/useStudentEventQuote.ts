import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import {
  getStudentEventQuote,
} from '../api/events'

import type {
  StudentEventQuote,
} from '../api/events.types'

import {
  useRequestState,
} from './useRequestState'

export function useStudentEventQuote(
  accessToken: string | null,
  eventId: string | null,
  externalRefresh = 0,
  poll = false,
) {
  const [refreshVersion, setRefreshVersion] =
    useState(0)

  const enabled =
    accessToken !== null &&
    eventId !== null

 const requestKey = JSON.stringify([
  accessToken,
  eventId,
  refreshVersion,
  externalRefresh,
])

  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<StudentEventQuote>(
    requestKey,
  )

  const refresh = useCallback(() => {
    setRefreshVersion(current => current + 1)
  }, [])

 useEffect(() => {
  if (!accessToken || !eventId) {
    return
  }

  const controller = new AbortController()

  const token = accessToken
  const id = eventId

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
      const quote = await getStudentEventQuote(
        token,
        id,
        controller.signal,
      )

      if (!controller.signal.aborted) {
        succeed(quote)
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        fail(
          cause instanceof Error
            ? cause.message
            : 'Unable to load your event information.',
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

  const interval = poll
    ? window.setInterval(refreshVisible, 15_000)
    : null

  if (poll) {
    window.addEventListener(
      'focus',
      refreshVisible,
    )

    document.addEventListener(
      'visibilitychange',
      refreshVisible,
    )
  }

  return () => {
    controller.abort()

    if (interval !== null) {
      window.clearInterval(interval)
    }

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
  eventId,
  poll,
  succeed,
  fail,
])
  return {
    quote: enabled ? data : null,

    loading: enabled && loading,

    error: enabled ? error ?? '' : '',

    refresh,
  }
}