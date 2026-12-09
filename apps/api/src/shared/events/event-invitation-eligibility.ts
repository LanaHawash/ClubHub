import {
  EventDeliveryMode,
  EventInvitationKind,
  EventRegistrationStatus,
  EventStatus,
} from '../../generated/prisma/client';

export interface EventInvitationEligibilityEvent {
  status: EventStatus;

  deliveryMode: EventDeliveryMode | null;

  registrationOpen: boolean;

  legacyHistorical: boolean;

  issuesCertificate: boolean;

  cancelledAt: Date | null;
}

export interface EventInvitationEligibilityRegistration {
  status: EventRegistrationStatus;
}

/**
 * Determines invitation eligibility from the
 * currently approved event and participation.
 *
 * Candidate revisions must not be used here.
 */
export function resolveEventInvitationKind(
  event: EventInvitationEligibilityEvent,

  registration:
    EventInvitationEligibilityRegistration,
): EventInvitationKind | null {
  if (
    event.status !== EventStatus.PUBLISHED ||

    event.cancelledAt ||

    event.legacyHistorical ||

    !event.registrationOpen ||

    registration.status !==
      EventRegistrationStatus.CONFIRMED
  ) {
    return null;
  }

  if (
    event.deliveryMode ===
    EventDeliveryMode.ONLINE
  ) {
    return EventInvitationKind.ONLINE;
  }

  if (
    event.deliveryMode ===
      EventDeliveryMode.IN_PERSON &&

    event.issuesCertificate
  ) {
    return EventInvitationKind.QR;
  }

  return null;
}