import { useEffect, useState } from 'react'

import {
  getManagedEvents,
  getEventInvitations,
} from '../api/events'

import type {
  ManagementEvent,
  EventInvitation,
} from '../api/events.types'

import {
  isPastEvent,
  eventSortTime,
} from '../utils/eventDates'

export function useClubOverviewEvents(
  accessToken: string,
  clubId: string,
) {
  const [events, setEvents] =
    useState<ManagementEvent[]>([])

  const [invitations, setInvitations] =
    useState<EventInvitation[]>([])

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [retry, setRetry] =
    useState(0)

  useEffect(() => {
    const controller = new AbortController()

    let inProgress = false

    setEvents([])
    setInvitations([])
    setLoading(true)
    setError('')

    async function loadEvents() {
      const collected: ManagementEvent[] = []

      let page = 1
      let total = 0

      do {
        const result = await getManagedEvents(
          accessToken,
          clubId,
          {
            page,
            limit: 100,
          },
          controller.signal,
        )

        collected.push(...result.items)
        total = result.total
        page += 1

        if (result.items.length === 0) break
      } while (
        collected.length < total &&
        !controller.signal.aborted
      )

      return Array.from(
        new Map(
          collected.map(item => [
            item.id,
            item,
          ]),
        ).values(),
      )
    }

    async function loadInvitations() {
      const collected: EventInvitation[] = []

      let page = 1
      let total = 0

      do {
        const result = await getEventInvitations(
          accessToken,
          clubId,
          {
            page,
            limit: 100,
            status: 'PENDING',
          },
          controller.signal,
        )

        collected.push(...result.items)
        total = result.total
        page += 1

        if (result.items.length === 0) break
      } while (
        collected.length < total &&
        !controller.signal.aborted
      )

      return Array.from(
        new Map(
          collected.map(item => [
            item.id,
            item,
          ]),
        ).values(),
      )
    }

    async function load() {
      if (
        inProgress ||
        controller.signal.aborted
      ) {
        return
      }

      inProgress = true

      try {
        const [
          eventResults,
          invitationResults,
        ] = await Promise.all([
          loadEvents(),
          loadInvitations(),
        ])

        if (!controller.signal.aborted) {
          setEvents(eventResults)
          setInvitations(invitationResults)
          setError('')
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : 'Unable to load event information.',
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
      if (document.visibilityState === 'visible') {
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
  }, [
    accessToken,
    clubId,
    retry,
  ])

  const upcoming = events
    .filter(
      event =>
        event.status === 'PUBLISHED' &&
        !isPastEvent(event),
    )
    .sort(
      (a, b) =>
        eventSortTime(a) -
        eventSortTime(b),
    )

  const awaitingApproval = events.filter(
    event =>
      event.status === 'PENDING_APPROVAL',
  )

  const needsChanges = events.filter(
    event =>
      event.managementRole === 'ORGANIZER' &&
      event.status === 'REJECTED',
  )

  const awaitingCollaborators = events.filter(
    event =>
      event.managementRole === 'ORGANIZER' &&
      event.status === 'AWAITING_COLLABORATORS',
  )

  const pendingInvitations = invitations.filter(
    invitation =>
      invitation.status === 'PENDING' &&
      invitation.event.permissions.canRespond,
  )

  return {
    upcoming,
    awaitingApproval,
    needsChanges,
    awaitingCollaborators,
    pendingInvitations,

    loading,
    error,

    refresh: () =>
      setRetry(value => value + 1),
  }
}