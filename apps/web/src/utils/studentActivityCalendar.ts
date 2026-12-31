import type {
  StudentEventActivityItem,
} from '../api/studentEventActivity.types.ts'

import {
  eventLocalDate,
} from './eventDates.ts'

export type ActivityDayKind =
  | 'earned'
  | 'upcoming'
  | 'payment'
  | 'expected'
  | 'checking'
  | 'past'
  | 'missed'

export type ActivityCalendarEntry = {
  id: string
  title: string
  club: string
  start: string
  end: string
  kind: ActivityDayKind
  past: boolean
  pending: boolean
  inactive: boolean
  certificateEligible: boolean
}

/** Cancelled events and places the student no longer has stay out of the calendar. */
export function isActiveActivity({ event, registration }: StudentEventActivityItem): boolean {
  return event.status !== 'CANCELLED' &&
    registration.status !== 'CANCELLED' &&
    registration.status !== 'EXPIRED'
}

export function hasActivityEnded({ event }: StudentEventActivityItem, now = Date.now()): boolean {
  const effectiveEnd = event.effectiveEndAt ?? event.endsAt
  if (effectiveEnd) return new Date(effectiveEnd).getTime() <= now
  const lastDay = event.endDate ??
    (event.startsAt ? eventLocalDate(new Date(event.startsAt)) : event.startDate)
  return lastDay !== null && lastDay.slice(0, 10) < eventLocalDate(new Date(now))
}

export function activityDayKind(item: StudentEventActivityItem, now = Date.now()): ActivityDayKind {
  const { event, registration, attendance, certificate } = item
  if (certificate) return 'earned'
  if (registration.status === 'PENDING_PAYMENT') return 'payment'
  if (!hasActivityEnded(item, now)) return 'upcoming'
  if (attendance.state === 'ABSENT') return 'missed'
  if (attendance.state === 'NOT_RECORDED') return 'checking'
  if (attendance.state === 'PRESENT') {
    if (!attendance.finalized) return 'checking'
    if (event.issuesCertificate) return 'expected'
  }
  return 'past'
}

export function groupActivityEvents(
  items: StudentEventActivityItem[],
  month: string,
): Map<string, ActivityCalendarEntry[]> {
  const byDay = new Map<string, ActivityCalendarEntry[]>()

  const first = new Date(`${month}-01T00:00:00Z`)

  const last = new Date(
    Date.UTC(
      first.getUTCFullYear(),
      first.getUTCMonth() + 1,
      0,
    ),
  )

  const monthStart = `${month}-01`
  const monthEnd = last.toISOString().slice(0, 10)

  for (const item of items) {
   const { event, registration, attendance } = item

    const start = event.startsAt
      ? eventLocalDate(new Date(event.startsAt))
      : event.startDate

    const end = event.endsAt
      ? eventLocalDate(new Date(event.endsAt))
      : event.endDate ?? start

    if (!start || !end || end < start) {
      continue
    }

    const inactive = !isActiveActivity(item)
    const past = hasActivityEnded(item)

 const entry: ActivityCalendarEntry = {
  id: event.id,
  title: event.title,
  club: event.primaryClub.name,
  start,
  end,
  kind: activityDayKind(item),
  past,
  pending: registration.status === 'PENDING_PAYMENT',
  inactive,

  certificateEligible:
    past &&
    !inactive &&
    event.issuesCertificate &&
    registration.status === 'CONFIRMED' &&
    attendance.finalized &&
    attendance.state === 'PRESENT',
}

    const visibleStart =
      start < monthStart ? monthStart : start

    const visibleEnd =
      end > monthEnd ? monthEnd : end

    if (visibleStart > visibleEnd) {
      continue
    }

    const cursor = new Date(
      `${visibleStart}T00:00:00Z`,
    )

    const finalDay = new Date(
      `${visibleEnd}T00:00:00Z`,
    )

    while (cursor <= finalDay) {
      const key = cursor.toISOString().slice(0, 10)

      const entries = byDay.get(key) ?? []

      if (!entries.some(existing => existing.id === entry.id)) {
        entries.push(entry)
      }

      byDay.set(key, entries)

      cursor.setUTCDate(cursor.getUTCDate() + 1)
    }
  }

  return byDay
}