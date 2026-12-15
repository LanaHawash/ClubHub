import {
  AttendanceMethod,
  EventDeliveryMode,
  EventRegistrationStatus,
  EventStatus,
} from '../../generated/prisma/client';

import {
  resolveEventInvitationKind,
  type EventInvitationEligibilityEvent,
  type EventInvitationEligibilityRegistration,
} from './event-invitation-eligibility';

export interface AttendanceEligibilityEvent
  extends EventInvitationEligibilityEvent {
  startsAt: Date | null;
  attendanceFinalizedAt: Date | null;
  certificatesIssuedAt: Date | null;
}

export function isAttendanceEnabled(
  event: AttendanceEligibilityEvent,
): boolean {
  return (
    event.status === EventStatus.PUBLISHED &&
    !event.cancelledAt &&
    !event.legacyHistorical &&
    event.registrationOpen &&
    event.issuesCertificate &&
    (
      event.deliveryMode === EventDeliveryMode.IN_PERSON ||
      event.deliveryMode === EventDeliveryMode.ONLINE
    )
  );
}

export function isAttendanceRecordingOpen(
  event: AttendanceEligibilityEvent,
  now: Date,
): boolean {
  return (
    isAttendanceEnabled(event) &&
    event.startsAt !== null &&
    event.startsAt <= now &&
    event.attendanceFinalizedAt === null &&
    event.certificatesIssuedAt === null
  );
}

export function isAttendanceMethodAllowed(
  event: AttendanceEligibilityEvent,
  method: AttendanceMethod,
): boolean {
  if (!isAttendanceEnabled(event)) {
    return false;
  }

  if (event.deliveryMode === EventDeliveryMode.IN_PERSON) {
    return (
      method === AttendanceMethod.QR ||
      method === AttendanceMethod.SHORT_CODE
    );
  }

  return (
    event.deliveryMode === EventDeliveryMode.ONLINE &&
    method === AttendanceMethod.MANUAL
  );
}

export function isAttendanceParticipantEligible(
  event: AttendanceEligibilityEvent,
  registration: EventInvitationEligibilityRegistration,
): boolean {
  return (
    isAttendanceEnabled(event) &&
    registration.status === EventRegistrationStatus.CONFIRMED &&
    resolveEventInvitationKind(event, registration) !== null
  );
}