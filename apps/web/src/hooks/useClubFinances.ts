import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import {
  getClubFinances,
} from '../api/clubFinances'

import type {
  ClubFinancesResponse,
} from '../api/clubFinances.types'

export function useClubFinances(
  accessToken: string,
  clubId: string,
  year?: number,
) {
  const [data, setData] =
    useState<ClubFinancesResponse | null>(null)

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState<string | null>(null)

  const [refreshVersion, setRefreshVersion] =
    useState(0)

  const refresh = useCallback(() => {
    setRefreshVersion(
      current => current + 1,
    )
  }, [])

  useEffect(() => {
    const controller =
      new AbortController()

    let requesting = false

    setData(null)
    setLoading(true)
    setError(null)

    async function load() {
      if (
        requesting ||
        controller.signal.aborted
      ) {
        return
      }

      requesting = true

      try {
        const result =
          await getClubFinances(
            accessToken,
            clubId,
            year,
            controller.signal,
          )

        if (!controller.signal.aborted) {
          setData(result)
          setError(null)
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setData(null)

          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load club finances.',
          )
        }
      } finally {
        requesting = false

        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    function onRefreshEvent() {
      void load()
    }

    function onVisibilityChange() {
      if (
        document.visibilityState === 'visible'
      ) {
        void load()
      }
    }

    void load()

    const timer = window.setInterval(() => {
      if (
        document.visibilityState === 'visible'
      ) {
        void load()
      }
    }, 15_000)

    window.addEventListener(
      'focus',
      onRefreshEvent,
    )

    window.addEventListener(
      'online',
      onRefreshEvent,
    )

    document.addEventListener(
      'visibilitychange',
      onVisibilityChange,
    )

    return () => {
      controller.abort()

      window.clearInterval(timer)

      window.removeEventListener(
        'focus',
        onRefreshEvent,
      )

      window.removeEventListener(
        'online',
        onRefreshEvent,
      )

      document.removeEventListener(
        'visibilitychange',
        onVisibilityChange,
      )
    }
  }, [
    accessToken,
    clubId,
    year,
    refreshVersion,
  ])

  return {
    data,
    loading,
    error,
    refresh,
  }
}