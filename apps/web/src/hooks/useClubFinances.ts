import { useRequestState } from './useRequestState'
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
  const [refreshVersion, setRefreshVersion] =
    useState(0)


  const requestKey = JSON.stringify([
    accessToken, clubId, year, refreshVersion,
  ])

  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<ClubFinancesResponse>(
    requestKey,
  )
  const refresh = useCallback(() => {
    setRefreshVersion(
      current => current + 1,
    )
  }, [])

  useEffect(() => {
    const controller =
      new AbortController()

    let requesting = false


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
          succeed(result)
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          fail(
            cause instanceof Error
              ? cause.message
              : 'Unable to load club finances.',
          )
        }
      } finally {
        requesting = false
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