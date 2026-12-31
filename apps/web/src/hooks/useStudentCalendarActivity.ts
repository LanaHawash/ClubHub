import { useCallback } from 'react'

import {
  getStudentEventActivity,
} from '../api/events.ts'

import type {
  StudentEventActivityQuery,
} from '../api/studentEventActivity.types.ts'

import {
  loadAllStudentActivityPages,
} from '../utils/studentActivityPagination.ts'

import {
  useEventAdminResource,
} from './useEventAdminResource.ts'

type StudentCalendarActivityQuery = Pick<
  StudentEventActivityQuery,
  'category' | 'from' | 'to'
>

const CALENDAR_PAGE_SIZE = 100

export function useStudentCalendarActivity(
  accessToken: string,
  query: StudentCalendarActivityQuery = {},
) {
  const {
    category,
    from,
    to,
  } = query

  const requestKey = JSON.stringify([
    'student-calendar-activity',
    accessToken,
    category,
    from,
    to,
  ])

  const loadActivity = useCallback(
    (signal: AbortSignal) =>
      loadAllStudentActivityPages(
        (page, pageSignal) =>
          getStudentEventActivity(
            accessToken,
            {
              page,
              limit: CALENDAR_PAGE_SIZE,
              category,
              from,
              to,
            },
            pageSignal,
          ),
        signal,
      ),
    [
      accessToken,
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
      silentRefresh: true,
    },
  )
}