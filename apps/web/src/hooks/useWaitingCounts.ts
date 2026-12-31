import { useCallback } from 'react'

import { combineMessagingUnreadCounts } from '../api/expanded-messaging-history'
import { useEventNotifications } from './useEventNotifications'
import { useClubGroups, useStaffUnreadCount } from './useExpandedMessagingResources'
import { useMessagingUnreadCount } from './useMessagingResources'

/** The numbers beside the bell and the letter in the nav bar. */
export function useWaitingCounts(accessToken: string | null, role: string | undefined, active: boolean) {
  const token = accessToken ?? ''
  const student = role === 'STUDENT'
  const staff = role === 'DEANSHIP' || role === 'SUPERVISOR'
  const enabled = active && Boolean(token)

  const notifications = useEventNotifications(
    token,
    student ? { context: 'PERSONAL' } : {},
    enabled && (student || staff),
  )
  const clubs = useMessagingUnreadCount(token, { side: 'STUDENT' }, enabled && student)
  const people = useStaffUnreadCount(
    token,
    { context: role === 'DEANSHIP' ? 'DEANSHIP' : role === 'SUPERVISOR' ? 'SUPERVISOR' : 'STUDENT' },
    enabled && (student || staff),
  )
  const groups = useClubGroups(token, 'STUDENT', enabled && student)

  const refreshNotifications = notifications.refresh
  const refreshClubs = clubs.refresh
  const refreshPeople = people.refresh
  const refreshGroups = groups.refresh
  const refresh = useCallback(() => {
    refreshNotifications()
    refreshClubs()
    refreshPeople()
    refreshGroups()
  }, [refreshNotifications, refreshClubs, refreshPeople, refreshGroups])

  return {
    notifications: notifications.unreadCount,
    messages: student
      ? combineMessagingUnreadCounts(clubs.unreadCount, people.unreadCount, groups.unreadCount)
      : people.unreadCount,
    refresh,
  }
}
