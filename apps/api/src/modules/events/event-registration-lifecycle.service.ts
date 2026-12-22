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

import {
  reconcileRegistrationInvitation,

  revokeRegistrationInvitations,
} from '../../shared/events/event-invitation-lifecycle';

import {
  notifyRegistrationTransition,
} from '../../shared/events/event-registration-notifications';


export interface RegistrationHistoryInput {
  registration: EventRegistration;

  kind: EventRegistrationHistoryKind;

  revision: number;

  occurredAt: Date;

  actorId?: string | null;

  reason?: string | null;

  suppressNotification?: boolean;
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

  const history =
    await tx.eventRegistrationHistory.upsert({
      where: {
        transitionKey,
      },

      update: {},

      create: {
        registrationId:
          registration.id,

        generation:
          registration.generation,

        kind,

        revision,

        snapshot:
          buildRegistrationHistorySnapshot(
            registration,
          ),

        reason:
          reason ?? null,

        actorId:
          actorId ?? null,

        transitionKey,

        occurredAt,
      },
    });

  /*
   * Terminal transitions may revoke only
   * invitations belonging to their own generation.
   */
  if (
    registration.status === 'CANCELLED' ||

    registration.status === 'EXPIRED' ||

    kind === EventRegistrationHistoryKind.CONVERTED ||

    kind === EventRegistrationHistoryKind.REVOKED
  ) {
    await revokeRegistrationInvitations(
      tx,

      registration.id,

      history.occurredAt,

      registration.generation,
    );
  }

  /*
   * Historical transitions must not issue invitations
   * or generate misleading current notifications.
   */
  const currentRegistration =
    await tx.eventRegistration.findUnique({
      where: {
        id:
          registration.id,
      },

      select: {
        generation: true,

        status: true,

        participationType: true,
      },
    });

  if (
    !currentRegistration ||

    currentRegistration.generation !==
      registration.generation ||

    currentRegistration.status !==
      registration.status ||

    currentRegistration.participationType !==
      registration.participationType
  ) {
    return history;
  }

  /*
   * Issue invitations only for an authoritative
   * confirmed registration in the current generation.
   */
  if (
    kind === EventRegistrationHistoryKind.CONFIRMED &&

    currentRegistration.status === 'CONFIRMED'
  ) {
    await reconcileRegistrationInvitation(
      tx,

      registration.id,

      history.occurredAt,
    );
  }

  /*
   * Persist notifications using the durable
   * lifecycle transition identity.
   */
 if (!input.suppressNotification) {
  await notifyRegistrationTransition(
    tx,
    {
      registration,
      kind: history.kind,
      transitionId: history.transitionKey,
      occurredAt: history.occurredAt,
      reason: history.reason,
    },
  );
}

  return history;
}
}
