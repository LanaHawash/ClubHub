import { Injectable } from '@nestjs/common';

import {
  EventRegistrationHistoryKind,
} from '../../generated/prisma/client';

import type {
  EventRegistration,
  Prisma,
} from '../../generated/prisma/client';

import type {
  EventTransaction,
} from '../../shared/events/event-lock';

export interface RegistrationHistoryInput {
  registration: EventRegistration;

  kind: EventRegistrationHistoryKind;

  revision: number;

  occurredAt: Date;

  actorId?: string | null;

  reason?: string | null;
}

/**
 * Builds an immutable snapshot of a registration.
 *
 * Decimal amounts are serialized as strings.
 * Dates are serialized as ISO timestamps.
 */
export function buildRegistrationHistorySnapshot(
  registration: EventRegistration,
): Prisma.InputJsonObject {
  return {
    eventId: registration.eventId,

    accountId: registration.accountId,

    generation: registration.generation,

    participationType:
      registration.participationType,

    status: registration.status,

    paymentStatus: registration.paymentStatus,

    tier: registration.quotedTier,

    amount: registration.amountDue.toFixed(2),

    currency: registration.currency,

    registeredRevision:
      registration.registeredRevision,

    eligibilitySnapshot:
      registration.eligibilitySnapshot,

    organizerClubIds:
      registration.organizerClubIds,

    registeredAt:
      registration.registeredAt.toISOString(),

    paymentDeadlineAt:
      registration.paymentDeadlineAt?.toISOString()
      ?? null,

    confirmedAt:
      registration.confirmedAt?.toISOString()
      ?? null,

    cancelledAt:
      registration.cancelledAt?.toISOString()
      ?? null,

    endReason: registration.endReason,
  };
}

/**
 * Generates a deterministic identity for a lifecycle
 * transition within a registration generation.
 */
export function buildRegistrationTransitionKey(
  registrationId: string,

  generation: number,

  kind: EventRegistrationHistoryKind,
): string {
  return [
    'event-registration',

    registrationId,

    generation,

    kind,
  ].join(':');
}

@Injectable()
export class EventRegistrationLifecycleService {
  /**
   * Appends a registration history record.
   *
   * The caller must hold the event row lock.
   *
   * Repeated transitions preserve the first
   * recorded snapshot, actor and timestamp.
   */
  async appendHistory(
    tx: EventTransaction,

    input: RegistrationHistoryInput,
  ) {
    const {
      registration,
      kind,
      revision,
      occurredAt,
      actorId,
      reason,
    } = input;

    const transitionKey =
      buildRegistrationTransitionKey(
        registration.id,

        registration.generation,

        kind,
      );

    return tx.eventRegistrationHistory.upsert({
      where: {
        transitionKey,
      },

      update: {},

      create: {
        registrationId: registration.id,

        generation: registration.generation,

        kind,

        revision,

        snapshot:
          buildRegistrationHistorySnapshot(
            registration,
          ),

        reason: reason ?? null,

        actorId: actorId ?? null,

        transitionKey,

        occurredAt,
      },
    });
  }
}
