import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import {
  getClubMembers,
} from '../api/clubMembers'

import type {
  ClubMembersResponse,
} from '../api/clubMembers.types'

export function useClubMembers(
  accessToken: string,

  clubId: string,
) {
  const [data, setData] =
    useState<ClubMembersResponse | null>(null)

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState<string | null>(null)

  const [refreshVersion, setRefreshVersion] =
    useState(0)

  const refresh = useCallback(() => {
    setRefreshVersion(
      previous => previous + 1,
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
          await getClubMembers(
            accessToken,

            clubId,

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
              : 'Unable to load club members.',
          )
        }
      } finally {
        requesting = false

        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    function onFocus() {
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
      onFocus,
    )

    window.addEventListener(
      'online',
      onFocus,
    )

    window.addEventListener(
      'clubhub:board-changed',
      onFocus,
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
        onFocus,
      )

      window.removeEventListener(
        'online',
        onFocus,
      )

      window.removeEventListener(
        'clubhub:board-changed',
        onFocus,
      )

      document.removeEventListener(
        'visibilitychange',
        onVisibilityChange,
      )
    }
  }, [
    accessToken,
    clubId,
    refreshVersion,
  ])

  return {
    data,

    loading,

    error,

    refresh,
  }
}