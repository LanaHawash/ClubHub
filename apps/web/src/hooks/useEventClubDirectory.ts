import { useEffect } from 'react'

import type {
  EventClubSummary,
} from '../api/events.types'

import { useRequestState } from './useRequestState'

type DirectoryPage = {
  data: EventClubSummary[]
  meta: {
    totalPages: number
  }
}

export function useEventClubDirectory() {
  const {
    data,
    loading,
    error,
    succeed,
    fail,
  } = useRequestState<EventClubSummary[]>(
    'event-club-directory',
  )

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      try {
        const clubs: EventClubSummary[] = []

        let page = 1

        while (!controller.signal.aborted) {
          const response = await fetch(
            `/api/clubs?page=${page}&limit=100`,
            {
              signal: controller.signal,
              cache: 'no-store',
            },
          )

          if (!response.ok) {
            throw new Error(
              'Unable to load club names.',
            )
          }

          const result =
            await response.json() as DirectoryPage

          clubs.push(...result.data)

          if (page >= result.meta.totalPages) {
            break
          }

          page++
        }

        if (!controller.signal.aborted) {
          succeed(
            [...new Map(
              clubs.map(club => [
                club.id,
                club,
              ]),
            ).values()],
          )
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          fail(
            cause instanceof Error
              ? cause.message
              : 'Unable to load club names.',
          )
        }
      }
    }

    void load()

    return () => controller.abort()
  }, [succeed, fail])

  return {
    clubs: data ?? [],
    loading,
    error,
  }
}