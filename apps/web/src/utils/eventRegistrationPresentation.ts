import type {
  StudentEventEligibilityReason,
  OwnRegistrationSummary,
} from '../api/eventRegistrations.types.ts'

import type {
  EventRegistrationState,
} from '../api/events.types.ts'

export function eventEligibilityReasonLabel(
  reason: StudentEventEligibilityReason,
): string | null {
  switch (reason) {
    case 'ACADEMIC_RESTRICTION':
      return 'This event is restricted to specific faculties or majors.'

    case 'MEMBERSHIP_REQUIRED':
      return 'An active membership in a participating club is required.'

    case 'INACTIVE_ACCOUNT':
      return 'An active student account is required.'

    case 'EVENT_CANCELLED':
      return 'This event has been cancelled.'

    case 'EVENT_NOT_OPEN':
      return 'Registration is not currently available.'

    case 'EVENT_REVISION_PENDING':
      return 'Registration is temporarily paused while event changes are reviewed.'

    case 'REGISTRATION_DEADLINE_PASSED':
      return 'The registration deadline has passed.'

    case 'EVENT_FULL':
      return 'All attendee seats have been filled.'

    case 'ORGANIZER_PARTICIPATION':
      return null

    default:
      return 'Registration is currently unavailable.'
  }
}

export function eventRegistrationStateLabel(
  state: EventRegistrationState,
): string {
  switch (state) {
    case 'NOT_REQUIRED':
      return 'No registration required'

    case 'OPEN':
      return 'Registration open'

    case 'CLOSED':
      return 'Registration closed'

    case 'UNAVAILABLE':
      return 'Registration unavailable'

    case 'FROZEN':
      return 'Registration temporarily paused'

    case 'FULL':
      return 'Fully booked'
  }
}

export function ownRegistrationLabel(
  registration: OwnRegistrationSummary,
): string {
  if (
    registration.participationType ===
      'ORGANIZER' &&
    registration.status === 'CONFIRMED'
  ) {
    return 'Registered as an organizer'
  }

  switch (registration.status) {
    case 'CONFIRMED':
      return 'Registration confirmed'

    case 'PENDING_PAYMENT':
      return 'Registration pending payment'

    case 'CANCELLED':
      return 'Registration cancelled'

    case 'EXPIRED':
      return 'Registration expired'
  }
}

export function hasActiveEventRegistration(
  registration: OwnRegistrationSummary | null,
): boolean {
  return (
    registration?.status === 'CONFIRMED' ||
    registration?.status === 'PENDING_PAYMENT'
  )
}