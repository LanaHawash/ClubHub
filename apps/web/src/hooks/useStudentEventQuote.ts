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

    async function load(
      token: string,
      id: string,
    ) {
      try {
        const quote =
          await getStudentEventQuote(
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
      }
    }

    void load(accessToken, eventId)

    return () => controller.abort()
  }, [
    accessToken,
    eventId,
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