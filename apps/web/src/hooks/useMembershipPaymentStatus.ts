import {
  useEffect,
  useState,
} from 'react'

import {
  getMembershipApplicationStatus,
} from '../api/membership'

import type {
  ApplicationStatusResponse,
} from '../api/membership.types'

const POLLING_INTERVAL_MS = 3000

export function useMembershipPaymentStatus(
  accessToken: string,

  applicationId: string,
) {
  const [status, setStatus] =
    useState<ApplicationStatusResponse | null>(null)

  const [error, setError] =
    useState<string | null>(null)

  const [refreshVersion, setRefreshVersion] =
    useState(0)

  useEffect(() => {
    const controller =
      new AbortController()

    let timer: number | undefined

    let stopped = false

    async function poll() {
      try {
        const result =
          await getMembershipApplicationStatus(
            accessToken,

            applicationId,

            controller.signal,
          )

        if (stopped) return

        setStatus(result)

        setError(null)

        const terminal =
          result.application.status === 'PAID' ||
          result.application.status === 'EXPIRED' ||
          result.application.status === 'CANCELED'

        const waiting =
          result.application.status === 'PAYMENT_PROCESSING' ||
          result.payment?.status === 'AWAITING_CASH'

        if (
          !terminal &&
          waiting
        ) {
          timer = window.setTimeout(
            poll,

            POLLING_INTERVAL_MS,
          )
        }
      } catch (error) {
        if (stopped) return

        setError(
          error instanceof Error
            ? error.message
            : 'Unable to retrieve payment status.',
        )
      }
    }

    void poll()

    return () => {
      stopped = true

      controller.abort()

      if (timer !== undefined) {
        window.clearTimeout(timer)
      }
    }
  }, [
    accessToken,

    applicationId,

    refreshVersion,
  ])

  function refresh() {
    setRefreshVersion(
      current => current + 1,
    )
  }

  return {
    status,

    error,

    refresh,
  }
}