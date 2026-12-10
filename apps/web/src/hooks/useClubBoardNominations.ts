import { useRequestState } from './useRequestState'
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
  const [refreshVersion, setRefreshVersion] =
    useState(0)


  const requestKey = JSON.stringify([
    accessToken, clubId, refreshVersion,
  ])

  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<DeanshipBoardNominationsResponse>(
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
          await getClubBoardNominations(
            accessToken,
            clubId,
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
              : 'Unable to load board nominations.',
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