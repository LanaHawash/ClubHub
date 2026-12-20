import type { ManagementEvent } from '../api/events.types.ts'
import type { EventAttendanceRoster } from '../api/eventAttendance.types.ts'
import { formatShortEventDeadline } from './eventDates.ts'

export function canShowAttendance(event: ManagementEvent | null) {
  return event?.status === 'PUBLISHED' &&
    !event.cancelledAt &&
    !event.legacyHistorical &&
    event.registrationOpen &&
    event.issuesCertificate &&
    (event.deliveryMode === 'IN_PERSON' || event.deliveryMode === 'ONLINE') &&
    (event.managementRole === 'ORGANIZER' ||
      (event.managementRole === 'COLLABORATOR' && event.invitationStatus === 'ACCEPTED'))
}

export function attendanceStat(
  event: Pick<ManagementEvent, 'id' | 'status' | 'registrationDeadlineAt'>,
  started: boolean,
  enabled: boolean,
  resource: {
    data: Pick<EventAttendanceRoster, 'eventId' | 'summary'> | null
    loading: boolean
    error: string | null
  },
) {
  if (event.status === 'CANCELLED') {
    return { label: 'Registration', value: 'Closed', hint: 'Event cancelled' }
  }
  if (!started) {
    return {
      label: 'Deadline',
      value: formatShortEventDeadline(event.registrationDeadlineAt),
      hint: 'Registration closes',
    }
  }

  const label = 'Attended'
  if (!enabled) return { label, value: '—', hint: 'Not applicable' }
  if (resource.loading) return { label, value: '—', hint: 'Loading attendance…' }
  if (resource.error || !resource.data || resource.data.eventId !== event.id) {
    return { label, value: '—', hint: 'Attendance unavailable' }
  }

  const { presentCount, totalConfirmed } = resource.data.summary
  return { label, value: presentCount, hint: `of ${totalConfirmed} listed` }
}
