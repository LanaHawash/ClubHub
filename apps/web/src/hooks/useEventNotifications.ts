import {
  useCallback,
  useState,
} from 'react'

import {
  getMyEventNotifications,
  getMyPersonalNotifications,
} from '../api/events'

import type {
  NotificationScope,
} from '../api/eventParticipation.types'

import {
  useEventAdminResource,
} from './useEventAdminResource'

export type NotificationFilter =
  | 'ALL'
  | 'READ'
  | 'UNREAD'

const PAGE_SIZE = 10

export function useEventNotifications(
  accessToken: string,
  scope: NotificationScope = {},
  enabled = true,
) {
  const { context, contextClubId } = scope

  const [page, setPage] = useState(1)

  const [state, setState] =
    useState<NotificationFilter>('ALL')

  const load = useCallback(
    (signal: AbortSignal) => {
      const getNotifications =
        context === 'PERSONAL'
          ? getMyPersonalNotifications
          : getMyEventNotifications

      return getNotifications(
        accessToken,
        {
          page,
          limit: PAGE_SIZE,
          state,
          ...(context ? { context } : {}),
          ...(contextClubId ? { contextClubId } : {}),
        },
        signal,
      )
    },
    [accessToken, page, state, context, contextClubId],
  )

  const resource = useEventAdminResource(
  JSON.stringify([
    accessToken,
    page,
    state,
    context ?? null,
    contextClubId ?? null,
    'event-notifications',
  ]),
  load,
  {
    silentRefresh: true,
    enabled,
  },
)

  const pageCount = Math.max(
    1,
    Math.ceil(
      (resource.data?.total ?? 0) /
        PAGE_SIZE,
    ),
  )

  function changeFilter(
    next: NotificationFilter,
  ) {
    setState(next)
    setPage(1)
  }

  function refreshAfterAction() {
    setPage(1)
    resource.refresh()
  }

  return {
    ...resource,

    scope,

    page,
    setPage,

    state,
    changeFilter,

    pageCount,

    unreadCount:
      resource.error
        ? null
        : resource.data?.unreadCount ?? null,

    refreshAfterAction,
  }
}