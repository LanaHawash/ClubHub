
import { useEffect, useState } from 'react'
import { useRequestState } from './useRequestState'

import {
  getManagedEvents,
  getEventInvitations,
} from '../api/events'

import type {
  ManagementEvent,
  EventInvitation,
} from '../api/events.types'

import {
  hasEventEnded,
  eventSortTime,
} from '../utils/eventDates'

export function useClubOverviewEvents(
  accessToken: string,
  clubId: string,
) {

  const [retry, setRetry] =
    useState(0)

    const requestKey = JSON.stringify([
  accessToken,
  clubId,
  retry,
])

const {
  data,
  loading,
  error,
  succeed,
  fail,
} = useRequestState<{
  events: ManagementEvent[]
  invitations: EventInvitation[]
}>(requestKey)

const events = data?.events ?? []
const invitations = data?.invitations ?? []

  useEffect(() => {
    const controller = new AbortController()

    let inProgress = false



   async function loadEvents() {
  const collected: ManagementEvent[] = []

  let page = 1

  while (!controller.signal.aborted) {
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

    if (
      result.items.length === 0 ||
      collected.length >= result.total
    ) {
      break
    }

    page += 1
  }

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

  while (!controller.signal.aborted) {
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

    if (
      result.items.length === 0 ||
      collected.length >= result.total
    ) {
      break
    }

    page += 1
  }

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
        succeed({
          events: eventResults,
          invitations: invitationResults,
        })
}
    } catch (cause) {
  if (!controller.signal.aborted) {
    fail(
      cause instanceof Error
        ? cause.message
        : 'Unable to load event information.',
    )
  }
    } finally {
      inProgress = false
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
  succeed,
  fail,
])

  const upcoming = events
    .filter(
      event =>
        event.status === 'PUBLISHED' &&
        !hasEventEnded(event),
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
    events,
    upcoming,
    awaitingApproval,
    needsChanges,
    awaitingCollaborators,
    pendingInvitations,

   loading,
error: error ?? '',

    refresh: () =>
      setRetry(value => value + 1),
  }
}