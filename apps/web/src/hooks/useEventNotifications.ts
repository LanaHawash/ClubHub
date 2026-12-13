import {
  useCallback,
  useState,
} from 'react'

import {
  getMyEventNotifications,
} from '../api/events'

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
) {
  const [page, setPage] = useState(1)

  const [state, setState] =
    useState<NotificationFilter>('ALL')

  const load = useCallback(
    (signal: AbortSignal) =>
      getMyEventNotifications(
        accessToken,
        {
          page,
          limit: PAGE_SIZE,
          state,
        },
        signal,
      ),
    [accessToken, page, state],
  )

  const resource = useEventAdminResource(
    JSON.stringify([
      accessToken,
      page,
      state,
      'event-notifications',
    ]),
    load,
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