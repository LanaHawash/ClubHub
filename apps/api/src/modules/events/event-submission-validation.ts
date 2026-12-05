import {
  BadRequestException,
} from '@nestjs/common';

import {
  EventDeliveryMode,
  EventEligibility,
  Prisma,
} from '../../generated/prisma/client';

export type EventSubmissionContent = {
  title: string;

  description: string;

  startsAt: Date | null;

  endsAt: Date | null;

  startDate: Date | null;

  endDate: Date | null;

  deliveryMode: EventDeliveryMode | null;

  location: string | null;

  meetingLink: string | null;

  registrationOpen: boolean;

  registrationDeadlineAt: Date | null;

  capacity: number | null;

  eligibility: EventEligibility;

  eligibleFacultyIds: string[];

  eligibleMajorIds: string[];

  isFree: boolean;

  memberFee: Prisma.Decimal;

  nonMemberFee: Prisma.Decimal;

  currency: string;

  issuesCertificate: boolean;
};

export function getEventSubmissionErrors(
  event: EventSubmissionContent,

  now: Date = new Date(),
): string[] {
  const errors: string[] = [];

  // Basic event information

  const title = event.title.trim();

  if (
    title.length < 3 ||
    title.length > 70
  ) {
    errors.push(
      'Event title must contain between 3 and 70 characters.',
    );
  }

  if (
    event.description.trim().length < 20
  ) {
    errors.push(
      'Event description must contain at least 20 characters.',
    );
  }

  // Scheduling

  if (!event.startsAt) {
    errors.push(
      'Event start date and time are required.',
    );
  } else if (event.startsAt <= now) {
    errors.push(
      'The event must start in the future.',
    );
  }

  if (
    event.startsAt &&
    event.endsAt &&
    event.endsAt <= event.startsAt
  ) {
    errors.push(
      'The event end must be after its start.',
    );
  }

  if (
    event.startDate &&
    event.endDate &&
    event.endDate < event.startDate
  ) {
    errors.push(
      'The event end date cannot precede its start date.',
    );
  }

  // Delivery configuration

  if (!event.deliveryMode) {
    errors.push(
      'Event delivery mode is required.',
    );
  }

  if (
    event.deliveryMode ===
    EventDeliveryMode.IN_PERSON
  ) {
    if (!event.location?.trim()) {
      errors.push(
        'A physical location is required for in-person events.',
      );
    }

    if (event.meetingLink) {
      errors.push(
        'In-person events cannot have an online meeting link.',
      );
    }
  }

  if (
    event.deliveryMode ===
    EventDeliveryMode.ONLINE
  ) {
    if (!event.location?.trim()) {
      errors.push(
        'An online platform name is required.',
      );
    }

    if (!event.registrationOpen) {
      errors.push(
        'Online events must require registration.',
      );
    }
  }

  // Registration configuration

  if (event.registrationOpen) {
    if (!event.registrationDeadlineAt) {
      errors.push(
        'A registration deadline is required.',
      );
    } else {
      if (
        event.registrationDeadlineAt <= now
      ) {
        errors.push(
          'The registration deadline must be in the future.',
        );
      }

      if (
        event.startsAt &&
        event.registrationDeadlineAt >= event.startsAt
      ) {
        errors.push(
          'Registration must close before the event starts.',
        );
      }
    }

    if (
      event.capacity !== null &&
      (
        !Number.isInteger(event.capacity) ||
        event.capacity < 1 ||
        event.capacity > 2147483647
      )
    ) {
      errors.push(
        'Capacity must be a positive integer or unlimited.',
      );
    }
  } else {
    if (event.registrationDeadlineAt !== null) {
      errors.push(
        'Events without registration cannot have a registration deadline.',
      );
    }

    if (event.capacity !== null) {
      errors.push(
        'Events without registration cannot have a registration capacity.',
      );
    }

    if (
      event.eligibility !==
      EventEligibility.ALL_STUDENTS
    ) {
      errors.push(
        'Events without registration cannot be restricted to club members.',
      );
    }

    if (
      event.eligibleFacultyIds.length > 0 ||
      event.eligibleMajorIds.length > 0
    ) {
      errors.push(
        'Events without registration cannot have academic eligibility restrictions.',
      );
    }

    if (!event.isFree) {
      errors.push(
        'Events without registration must be free.',
      );
    }

    if (event.issuesCertificate) {
      errors.push(
        'Certificate events must require registration.',
      );
    }
  }

  // Pricing

  const memberFee =
    event.memberFee;

  const nonMemberFee =
    event.nonMemberFee;

  if (
    memberFee.isNegative() ||
    nonMemberFee.isNegative()
  ) {
    errors.push(
      'Event fees cannot be negative.',
    );
  }

  if (event.currency !== 'ILS') {
    errors.push(
      'Event fees must use ILS.',
    );
  }

  if (event.isFree) {
    if (
      !memberFee.isZero() ||
      !nonMemberFee.isZero()
    ) {
      errors.push(
        'Free events must have zero fees.',
      );
    }
  } else {
    if (
      event.eligibility ===
      EventEligibility.CLUB_MEMBERS
    ) {
      if (!memberFee.greaterThan(0)) {
        errors.push(
          'Paid members-only events require a positive member fee.',
        );
      }

      if (!nonMemberFee.isZero()) {
        errors.push(
          'Members-only events cannot charge a nonmember fee.',
        );
      }
    }

    if (
      event.eligibility ===
      EventEligibility.ALL_STUDENTS
    ) {
      if (
        !memberFee.greaterThan(0) &&
        !nonMemberFee.greaterThan(0)
      ) {
        errors.push(
          'Paid events must have at least one positive fee.',
        );
      }

      if (
        memberFee.greaterThan(nonMemberFee)
      ) {
        errors.push(
          'The member fee cannot exceed the nonmember fee.',
        );
      }
    }
  }

  return errors;
}

export function assertEventReadyForSubmission(
  event: EventSubmissionContent,

  now: Date = new Date(),
): void {
  const errors = getEventSubmissionErrors(
    event,
    now,
  );

  if (errors.length > 0) {
    throw new BadRequestException({
      code: 'EVENT_VALIDATION_FAILED',

      message: errors,
    });
  }
}