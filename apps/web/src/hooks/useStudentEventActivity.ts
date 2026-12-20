import { useCallback } from 'react'

import { getStudentEventActivity } from '../api/events.ts'

import type {
  StudentEventActivityQuery,
} from '../api/studentEventActivity.types.ts'

import {
  useEventAdminResource,
} from './useEventAdminResource.ts'

export function useStudentEventActivity(
  accessToken: string,
  query: StudentEventActivityQuery = {},
) {
  const {
    page = 1,
    limit = 20,
    category,
    from,
    to,
  } = query

  const requestKey = JSON.stringify([
    'student-event-activity',
    accessToken,
    page,
    limit,
    category,
    from,
    to,
  ])

  const loadActivity = useCallback(
    (signal: AbortSignal) =>
      getStudentEventActivity(
        accessToken,
        {
          page,
          limit,
          category,
          from,
          to,
        },
        signal,
      ),
    [
      accessToken,
      page,
      limit,
      category,
      from,
      to,
    ],
  )

  return useEventAdminResource(
    requestKey,
    loadActivity,
    {
      enabled: Boolean(accessToken),
      pollIntervalMs: false,
    },
  )
}