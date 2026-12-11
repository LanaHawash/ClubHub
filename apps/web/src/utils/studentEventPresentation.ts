import type {
  EventRegistration,
  EventRegistrationEndReason,
  EventWithdrawalStatus,
} from '../api/eventRegistrations.types.ts'

export type StudentEventFilter =
  | 'UPCOMING'
  | 'PAST'
  | 'INACTIVE'
  | 'ALL'

export function studentEventStatusLabel(
  registration: EventRegistration,
): string {
  switch (registration.status) {
    case 'CONFIRMED':
      return registration.participationType ===
        'ORGANIZER'
        ? 'Organizer confirmed'
        : 'Attendee confirmed'

    case 'PENDING_PAYMENT':
      return 'Pending payment'

    case 'CANCELLED':
      return 'Cancelled'

    case 'EXPIRED':
      return 'Expired'
  }
}

export function studentEventStatusTone(
  registration: EventRegistration,
): string {
  switch (registration.status) {
    case 'CONFIRMED':
      return 'bg-mint text-ink'

    case 'PENDING_PAYMENT':
      return 'bg-butter text-ink'

    case 'CANCELLED':
      return 'bg-rose-soft text-ink'

    case 'EXPIRED':
      return 'bg-paper-2 text-ink-2'
  }
}

export function eventWithdrawalLabel(
  status: EventWithdrawalStatus,
): string {
  switch (status) {
    case 'REQUESTED':
      return 'Awaiting organizer decision'

    case 'APPROVED':
      return 'Approved — awaiting refund'

    case 'DECLINED':
      return 'Withdrawal declined'

    case 'EXPIRED':
      return 'Withdrawal expired'

    case 'COMPLETED':
      return 'Withdrawal completed'

    case 'SUPERSEDED':
      return 'Replaced by another withdrawal'
  }
}

export function eventEndReasonLabel(
  reason: EventRegistrationEndReason | null,
): string | null {
  switch (reason) {
    case 'PAYMENT_DEADLINE_EXPIRED':
      return 'Payment deadline expired.'

    case 'STUDENT_CANCELLED':
      return 'You cancelled this registration.'

    case 'CAPACITY_FILLED':
      return 'All attendee seats were filled.'

    case 'EVENT_CANCELLED':
      return 'The event was cancelled.'

    case 'ORGANIZER_REVOKED':
      return 'Organizer participation was revoked.'

    case 'VOLUNTARY_WITHDRAWAL':
      return 'Your withdrawal was completed.'

    case 'MATERIAL_CHANGE_WITHDRAWAL':
      return 'Withdrawal following an approved event change.'

    default:
      return null
  }
}

export function studentEventPeriod(
  registration: EventRegistration,
  now = Date.now(),
): Exclude<StudentEventFilter, 'ALL'> {
  if (
    registration.status === 'CANCELLED' ||
    registration.status === 'EXPIRED' ||
    registration.event.status === 'CANCELLED'
  ) {
    return 'INACTIVE'
  }

  const end =
    registration.event.endsAt ??
    registration.event.startsAt

  const endTime = end
    ? Date.parse(end)
    : Number.NaN

  return Number.isFinite(endTime) &&
    endTime <= now
    ? 'PAST'
    : 'UPCOMING'
}

export function filterStudentEvents(
  registrations: EventRegistration[],
  filter: StudentEventFilter,
  now = Date.now(),
): EventRegistration[] {
  return registrations
    .filter(registration =>
      filter === 'ALL' ||
      studentEventPeriod(
        registration,
        now,
      ) === filter,
    )
    .sort((a, b) => {
      const aTime = Date.parse(
        a.event.startsAt ?? '',
      )

      const bTime = Date.parse(
        b.event.startsAt ?? '',
      )

      const first = Number.isFinite(aTime)
        ? aTime
        : Number.MAX_SAFE_INTEGER

      const second = Number.isFinite(bTime)
        ? bTime
        : Number.MAX_SAFE_INTEGER

      return filter === 'UPCOMING'
        ? first - second
        : second - first
    })
}

export function getStudentEventStats(
  registrations: EventRegistration[],
  now = Date.now(),
) {
  return {
    upcoming: registrations.filter(
      registration =>
        registration.status === 'CONFIRMED' &&
        studentEventPeriod(
          registration,
          now,
        ) === 'UPCOMING',
    ).length,

    pending: registrations.filter(
      registration =>
        registration.status ===
        'PENDING_PAYMENT',
    ).length,

    organizers: registrations.filter(
      registration =>
        registration.participationType ===
          'ORGANIZER' &&
        registration.status === 'CONFIRMED',
    ).length,
  }
}

export function formatStudentEventDate(
  value: string | null,
): string {
  if (!value) return 'To be announced'

  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return 'Date unavailable'
  }

  return new Intl.DateTimeFormat(
    'en-GB',
    {
      timeZone: 'Asia/Hebron',
      dateStyle: 'medium',
      timeStyle: 'short',
    },
  ).format(date)
}