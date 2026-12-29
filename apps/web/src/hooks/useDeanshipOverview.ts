
import {
  useEffect,
  useState,
} from 'react'

import {
  getPublicEvents,
} from '../api/events'

export type DirectoryClub = {
  id: string
  name: string
  logoUrl?: string | null
  status: 'ACTIVE' | 'ARCHIVED'

  supervisorId: string | null
}

type ActiveClub = {
  id: string
  memberCount: number
}

type Supervisor = {
  id: string
  fullName: string

  account: {
    status: 'ACTIVE' | 'DISABLED'
  }
}

type ClubPage<T> = {
  data: T[]

  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

type OverviewData = {
  /** Every club, archived ones included. */
  clubs: DirectoryClub[]
  activeClubs: number
  archivedClubs: number
  members: number
  upcomingEvents: number

  clubsWithoutSupervisor: number

  supervisors: {
    id: string
    name: string
    active: boolean
    clubCount: number
  }[]
}

async function request<T>(
  path: string,
  accessToken: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    signal,
    cache: 'no-store',

    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  })

  if (!response.ok) {
    throw new Error(
      `Unable to load overview data (${response.status}).`,
    )
  }

  return response.json() as Promise<T>
}

export async function loadClubs<T extends { id: string }>(
  path: string,
  accessToken: string,
  signal: AbortSignal,
): Promise<T[]> {
  const collected = new Map<string, T>()

  let page = 1

  while (!signal.aborted) {
    const result = await request<ClubPage<T>>(
      `${path}?page=${page}&limit=100`,
      accessToken,
      signal,
    )

    for (const club of result.data) {
      collected.set(club.id, club)
    }

    if (page >= result.meta.totalPages) {
      break
    }

    page += 1
  }

  return Array.from(collected.values())
}

export function useDeanshipOverview(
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

    async function load() {
      if (
        controller.signal.aborted ||
        inProgress
      ) {
        return
      }

      inProgress = true

      try {
        const [
          clubs,
          activeDirectory,
          supervisors,
          upcoming,
        ] = await Promise.all([
          loadClubs<DirectoryClub>(
            '/api/clubs/admin/all',
            accessToken,
            controller.signal,
          ),

          loadClubs<ActiveClub>(
            '/api/clubs',
            accessToken,
            controller.signal,
          ),

          request<Supervisor[]>(
            '/api/supervisors',
            accessToken,
            controller.signal,
          ),

          getPublicEvents(
            { period: 'upcoming' },
            controller.signal,
          ),
        ])

        if (controller.signal.aborted) {
          return
        }

        const active = clubs.filter(
          club => club.status === 'ACTIVE',
        )

        const activeIds = new Set(
          active.map(club => club.id),
        )

        const membersByClub = new Map(
          activeDirectory.map(club => [
            club.id,
            club.memberCount,
          ]),
        )

        // Do not silently report missing counts as zero.

        if (
          active.some(
            club => !membersByClub.has(club.id),
          )
        ) {
          throw new Error(
            'Club membership statistics changed during loading. Please refresh.',
          )
        }

        const members = active.reduce(
          (total, club) =>
            total + membersByClub.get(club.id)!,
          0,
        )

        const upcomingIds = new Set(
          upcoming
            .filter(event =>
              activeIds.has(event.clubId) ||
              event.collaborators.some(club =>
                activeIds.has(club.id),
              ),
            )
            .map(event => event.id),
        )

        setData({
          clubs,
          activeClubs: active.length,

          archivedClubs: clubs.filter(
            club => club.status === 'ARCHIVED',
          ).length,

          members,

          upcomingEvents: upcomingIds.size,

          clubsWithoutSupervisor: active.filter(
            club => !club.supervisorId,
          ).length,

          supervisors: supervisors.map(
            supervisor => ({
              id: supervisor.id,

              name: supervisor.fullName,

              active:
                supervisor.account.status ===
                'ACTIVE',

              clubCount: clubs.filter(
                club =>
                  club.supervisorId ===
                  supervisor.id,
              ).length,
            }),
          ),
        })

        setError('')
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load Deanship overview.',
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

    window.addEventListener('focus', onFocus)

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