import type {
  StudentEventActivityItem,
} from '../api/studentEventActivity.types.ts'

import {
  eventLocalDate,
} from './eventDates.ts'

export type ActivityCalendarEntry = {
  id: string
  title: string
  club: string
  past: boolean
  pending: boolean
  inactive: boolean
  certificateEligible: boolean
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

  const now = Date.now()
  const today = eventLocalDate()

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

    const inactive =
      event.status === 'CANCELLED' ||
      registration.status === 'CANCELLED' ||
      registration.status === 'EXPIRED'

    const effectiveEnd =
      event.effectiveEndAt ?? event.endsAt

    const past = effectiveEnd
      ? new Date(effectiveEnd).getTime() <= now
      : end < today

 const entry: ActivityCalendarEntry = {
  id: event.id,
  title: event.title,
  club: event.primaryClub.name,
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