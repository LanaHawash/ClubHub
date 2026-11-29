import {
  useCallback,
  useEffect,
  useState,
} from 'react'

import {
  getClubBoardNominations,
} from '../api/boardNominations'

import type {
  DeanshipBoardNominationsResponse,
} from '../api/boardNominations.types'

export function useClubBoardNominations(
  accessToken: string,
  clubId: string,
) {
  const [data, setData] =
    useState<DeanshipBoardNominationsResponse | null>(null)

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
          await getClubBoardNominations(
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
              : 'Unable to load board nominations.',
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
    }, 10_000)

    window.addEventListener(
      'focus',
      onRefreshEvent,
    )

    window.addEventListener(
      'online',
      onRefreshEvent,
    )

    window.addEventListener(
      'clubhub:board-changed',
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

      window.removeEventListener(
        'clubhub:board-changed',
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
    refreshVersion,
  ])

  return {
    data,
    loading,
    error,
    refresh,
  }
}