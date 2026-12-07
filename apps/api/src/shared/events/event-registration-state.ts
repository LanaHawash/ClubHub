import {
  EventStatus,
} from '../../generated/prisma/client';

export interface RegistrationAvailabilityInput {
  status: EventStatus;
  legacyHistorical: boolean;
  registrationOpen: boolean;
  registrationFrozenAt: Date | null;
  cancelledAt: Date | null;
  startsAt: Date | null;
  registrationDeadlineAt: Date | null;
}

export type RegistrationBlockReason =
  | 'EVENT_CANCELLED'
  | 'EVENT_NOT_OPEN'
  | 'EVENT_REVISION_PENDING'
  | 'REGISTRATION_DEADLINE_PASSED'
  | 'EVENT_FULL';

export interface RegistrationAvailability {
  allowed: boolean;
  reason: RegistrationBlockReason | null;
}

/**
 * Checks whether new ordinary registration is permitted.
 *
 * Callers performing writes must first lock the event
 * and obtain the authoritative transaction time.
 *
 * Eligibility and existing participation are checked
 * separately by the registration service.
 */
export function evaluateRegistrationAvailability(
  event: RegistrationAvailabilityInput,
  now: Date,
  isFull: boolean,
): RegistrationAvailability {
  if (
    event.status === EventStatus.CANCELLED ||
    event.cancelledAt !== null
  ) {
    return {
      allowed: false,
      reason: 'EVENT_CANCELLED',
    };
  }

  if (
    event.status !== EventStatus.PUBLISHED ||
    event.legacyHistorical ||
    !event.registrationOpen ||
    !event.startsAt ||
    !event.registrationDeadlineAt
  ) {
    return {
      allowed: false,
      reason: 'EVENT_NOT_OPEN',
    };
  }

  if (
    now.getTime() >= event.startsAt.getTime()
  ) {
    return {
      allowed: false,
      reason: 'EVENT_NOT_OPEN',
    };
  }

  if (
    now.getTime() >=
    event.registrationDeadlineAt.getTime()
  ) {
    return {
      allowed: false,
      reason: 'REGISTRATION_DEADLINE_PASSED',
    };
  }

  if (event.registrationFrozenAt !== null) {
    return {
      allowed: false,
      reason: 'EVENT_REVISION_PENDING',
    };
  }

  if (isFull) {
    return {
      allowed: false,
      reason: 'EVENT_FULL',
    };
  }

  return {
    allowed: true,
    reason: null,
  };
}