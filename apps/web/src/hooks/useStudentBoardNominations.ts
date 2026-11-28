import { useEffect, useState } from 'react'

import {
  getStudentBoardNominations,
} from '../api/membership'

import type {
  StudentBoardNominationsResponse,
} from '../api/membership.types'

type NominationResult = {
  accessToken: string
  data: StudentBoardNominationsResponse | null
  error: string | null
}

export function useStudentBoardNominations(
  accessToken: string,
) {
  const [result, setResult] =
    useState<NominationResult | null>(null)

  const [refreshVersion, setRefreshVersion] =
    useState(0)

  useEffect(() => {
    let disposed = false

    let timeout: ReturnType<typeof setTimeout> | null =
      null

    let activeRequest: AbortController | null =
      null

    let latestData:
      StudentBoardNominationsResponse | null = null

    function clearScheduledRefresh() {
      if (timeout !== null) {
        clearTimeout(timeout)
        timeout = null
      }
    }

    function scheduleRefresh() {
      clearScheduledRefresh()

      if (
        disposed ||
        document.visibilityState !== 'visible'
      ) {
        return
      }

      const hasPendingNominations =
        latestData?.nominations.some(
          nomination =>
            nomination.status === 'PENDING_PAYMENT' ||
            nomination.status === 'PAYMENT_PROCESSING',
        ) ?? false

      timeout = setTimeout(
        () => {
          void load()
        },
        hasPendingNominations ? 10_000 : 60_000,
      )
    }

    async function load() {
      if (disposed || activeRequest) {
        return
      }

      clearScheduledRefresh()

      const controller = new AbortController()

      activeRequest = controller

      try {
        const data =
          await getStudentBoardNominations(
            accessToken,
            controller.signal,
          )

        if (disposed || controller.signal.aborted) {
          return
        }

        latestData = data

        setResult({
          accessToken,
          data,
          error: null,
        })
      } catch (error) {
        if (disposed || controller.signal.aborted) {
          return
        }

        const message =
          error instanceof Error
            ? error.message
            : 'Unable to load board nominations.'

        setResult(previous => ({
          accessToken,

          data:
            previous?.accessToken === accessToken
              ? previous.data
              : null,

          error: message,
        }))
      } finally {
        if (activeRequest === controller) {
          activeRequest = null
        }

        if (!disposed) {
          scheduleRefresh()
        }
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        void load()
      } else {
        clearScheduledRefresh()
      }
    }

    function handleOnline() {
      if (document.visibilityState === 'visible') {
        void load()
      }
    }

    document.addEventListener(
      'visibilitychange',
      handleVisibilityChange,
    )

    window.addEventListener(
      'online',
      handleOnline,
    )

    void load()

    return () => {
      disposed = true

      clearScheduledRefresh()

      activeRequest?.abort()

      document.removeEventListener(
        'visibilitychange',
        handleVisibilityChange,
      )

      window.removeEventListener(
        'online',
        handleOnline,
      )
    }
  }, [accessToken, refreshVersion])

  const currentResult =
    result?.accessToken === accessToken
      ? result
      : null

  function refresh() {
    setRefreshVersion(current => current + 1)
  }

  return {
    data: currentResult?.data ?? null,
    error: currentResult?.error ?? null,
    loading: currentResult === null,
    refresh,
  }
}