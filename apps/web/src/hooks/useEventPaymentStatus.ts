import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import {
  getOwnEventRegistration,
  getEventPaymentHistory,
} from '../api/events'

import type {
  EventRegistration,
} from '../api/eventRegistrations.types.ts'

import type {
  EventPaymentHistory,
} from '../api/eventPayments.types.ts'

import {
  useRequestState,
} from './useRequestState'

type EventPaymentSnapshot = {
  registration: EventRegistration
  history: EventPaymentHistory
}

const POLL_INTERVAL_MS = 5_000

export function useEventPaymentStatus(
  accessToken: string,
  registrationId: string,
  enabled = true,
) {
  const [
    refreshVersion,
    setRefreshVersion,
  ] = useState(0)

  const requestKey = JSON.stringify([
    accessToken,
    registrationId,
  ])

  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<EventPaymentSnapshot>(
    requestKey,
  )

  const refresh = useCallback(() => {
    setRefreshVersion(
      current => current + 1,
    )
  }, [])

 useEffect(() => {
  if (!enabled) return

  const controller =
    new AbortController()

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
        const registration =
          await getOwnEventRegistration(
            accessToken,
            registrationId,
            controller.signal,
          )

        const history =
          await getEventPaymentHistory(
            accessToken,
            registrationId,
            controller.signal,
          )

        if (controller.signal.aborted) {
          return
        }

        if (
          registration.id !==
            registrationId ||
          history.registrationId !==
            registrationId ||
          registration.generation !==
            history.generation ||
          registration.status !==
            history.registrationStatus ||
          registration.paymentStatus !==
            history.paymentStatus
        ) {
          fail(
            'Your payment status changed during the request. Checking again is required.',
          )

          return
        }

        succeed({
          registration,
          history,
        })
      } catch (cause) {
        if (!controller.signal.aborted) {
          fail(
            cause instanceof Error
              ? cause.message
              : 'Unable to load payment status.',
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

    const interval =
      window.setInterval(
        refreshVisible,
        POLL_INTERVAL_MS,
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
  accessToken,
  registrationId,
  enabled,
  refreshVersion,
  succeed,
  fail,
])

  return {
    registration:
      data?.registration ?? null,

    history:
      data?.history ?? null,

    loading,

    error,

    refresh,
  }
}