import {
  useEffect,
  useState,
} from 'react'

import {
  getStudentMemberships,
} from '../api/membership'

import type {
  StudentMembershipsResponse,
} from '../api/membership.types'

const PENDING_REFRESH_INTERVAL = 10_000

const NORMAL_REFRESH_INTERVAL = 60_000

type MembershipLoadResult = {
  accessToken: string

  data: StudentMembershipsResponse | null

  error: string | null
}

export function useStudentMemberships(
  accessToken: string,
) {
  const [result, setResult] =
    useState<MembershipLoadResult | null>(null)

  const [refreshVersion, setRefreshVersion] =
    useState(0)

  useEffect(() => {
    let disposed = false

    let timeout:
      ReturnType<typeof setTimeout> | null = null

    let activeRequest:
      AbortController | null = null

    let latestData:
      StudentMembershipsResponse | null = null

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

      const hasPendingApplications =
        (latestData?.stats.pendingApplications ?? 0) > 0

      const interval = hasPendingApplications
        ? PENDING_REFRESH_INTERVAL
        : NORMAL_REFRESH_INTERVAL

      timeout = setTimeout(() => {
        void load()
      }, interval)
    }

    async function load() {
      if (
        disposed ||
        activeRequest !== null
      ) {
        return
      }

      clearScheduledRefresh()

      const controller =
        new AbortController()

      activeRequest = controller

      try {
        const data =
          await getStudentMemberships(
            accessToken,
            controller.signal,
          )

        if (
          disposed ||
          controller.signal.aborted
        ) {
          return
        }

        latestData = data

        setResult({
          accessToken,

          data,

          error: null,
        })
      } catch (error) {
        if (
          disposed ||
          controller.signal.aborted
        ) {
          return
        }

        /*
         * Preserve the last successfully loaded
         * dashboard during temporary network errors.
         */
        if (!latestData) {
          setResult(previous => {
            if (
              previous?.accessToken === accessToken &&
              previous.data
            ) {
              latestData = previous.data

              return previous
            }

            return {
              accessToken,

              data: null,

              error:
                error instanceof Error
                  ? error.message
                  : 'Unable to load memberships.',
            }
          })
        }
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
      if (
        document.visibilityState === 'visible'
      ) {
        void load()
      } else {
        clearScheduledRefresh()
      }
    }

    function handleOnline() {
      if (
        document.visibilityState === 'visible'
      ) {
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
  }, [
    accessToken,

    refreshVersion,
  ])

  const currentResult =
    result?.accessToken === accessToken
      ? result
      : null

  function refresh() {
    setRefreshVersion(
      current => current + 1,
    )
  }

  return {
    data: currentResult?.data ?? null,

    error: currentResult?.error ?? null,

    loading: currentResult === null,

    refresh,
  }
}