import {
  useEffect,
  useState,
} from 'react'

import {
  getPublicEvents,
} from '../api/events'

type SupervisorClub = {
  id: string
  name: string
  logoUrl?: string | null
  status: 'ACTIVE' | 'ARCHIVED'
  memberCount: number
}

type OverviewData = {
  /** Every assigned club, archived ones included. */
  clubs: SupervisorClub[]
  activeClubs: SupervisorClub[]
  members: number
  upcomingEvents: number
}

export function useSupervisorOverview(
  accessToken: string,
) {
  const [data, setData] =
    useState<OverviewData | null>(null)

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [retry, setRetry] =
    useState(0)

  useEffect(() => {
    const controller = new AbortController()

    let inProgress = false

    async function loadClubs(): Promise<SupervisorClub[]> {
      const response = await fetch(
        '/api/clubs/my-supervised-clubs',
        {
          signal: controller.signal,
          cache: 'no-store',

          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      )

      if (!response.ok) {
        throw new Error(
          `Unable to load assigned clubs (${response.status}).`,
        )
      }

      return response.json()
    }

    async function load() {
      if (
        controller.signal.aborted ||
        inProgress
      ) {
        return
      }

      inProgress = true

      try {
        const [clubs, upcoming] =
          await Promise.all([
            loadClubs(),

            getPublicEvents(
              { period: 'upcoming' },
              controller.signal,
            ),
          ])

        if (controller.signal.aborted) {
          return
        }

        const assignedIds = new Set(
          clubs.map(club => club.id),
        )

        const activeClubs = clubs.filter(
          club => club.status === 'ACTIVE',
        )

        const members = activeClubs.reduce(
          (total, club) =>
            total + club.memberCount,
          0,
        )

        const upcomingIds = new Set(
          upcoming
            .filter(event =>
              assignedIds.has(event.clubId) ||
              event.collaborators.some(club =>
                assignedIds.has(club.id),
              ),
            )
            .map(event => event.id),
        )

        setData({
          clubs,
          activeClubs,
          members,
          upcomingEvents: upcomingIds.size,
        })

        setError('')
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load supervisor overview.',
          )
        }
      } finally {
        inProgress = false

        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void load()

    const interval = window.setInterval(() => {
      if (
        document.visibilityState === 'visible'
      ) {
        void load()
      }
    }, 15000)

    function onFocus() {
      void load()
    }

    window.addEventListener(
      'focus',
      onFocus,
    )

    return () => {
      controller.abort()

      window.clearInterval(interval)

      window.removeEventListener(
        'focus',
        onFocus,
      )
    }
  }, [accessToken, retry])

  return {
    data,
    loading,
    error,

    refresh: () =>
      setRetry(value => value + 1),
  }
}