import {
  EventInvitationKind,
} from '../../generated/prisma/client';

import type {
  EventInvitation,
  EventRegistration,
  Prisma,
} from '../../generated/prisma/client';

import {
  resolveEventInvitationKind,
} from './event-invitation-eligibility';

import {
  generateEventInvitationCredentials,
} from './event-invitation-credentials';

import {
  eventInvitationShortCodeDigests,
  protectEventInvitationCredentials,
} from './event-invitation-protection';

import {
  notifyEventTransition,
} from './event-transition-notifications';

const MAX_CREDENTIAL_GENERATION_ATTEMPTS = 8;

async function notifyInvitationLifecycle(
  tx: Prisma.TransactionClient,
  input: {
    invitationId: string;
    registrationId: string;
    eventId: string;
    accountId: string;
    kind: 'INVITATION_ISSUED' | 'INVITATION_REVOKED';
    occurredAt: Date;
  },
): Promise<void> {

  const account = await tx.account.findUnique({
  where: {
    id: input.accountId,
  },

  select: {
    role: true,
    status: true,
    universityStudentId: true,
  },
});

if (
  !account ||
  account.role !== 'STUDENT' ||
  account.status !== 'ACTIVE' ||
  !account.universityStudentId
) {
  return;
}

  const issued = input.kind === 'INVITATION_ISSUED';

  await notifyEventTransition(tx, {
    eventId: input.eventId,

    kind: input.kind,

    transitionId: input.invitationId,

    occurredAt: input.occurredAt,

    title: issued
      ? 'Event invitation available'
      : 'Event invitation revoked',

    body: issued
      ? 'Your event invitation is available. Open your registration to review your invitation and event access details.'
      : 'A previously issued event invitation is no longer valid. Open your registration to review your current participation and access details.',

    targetReference: `event-registration:${input.registrationId}`,

    accountIds: [input.accountId],

    includePrimaryAdmins: false,
  });
}

const invitationEventSelect = {
  id: true,

  status: true,

  revision: true,

  deliveryMode: true,

  registrationOpen: true,

  legacyHistorical: true,

  issuesCertificate: true,

  cancelledAt: true,

  endsAt: true,
} satisfies Prisma.EventSelect;

type InvitationEvent =
  Prisma.EventGetPayload<{
    select: typeof invitationEventSelect;
  }>;

type InvitationRegistration = Pick<
  EventRegistration,

  | 'id'
  | 'eventId'
  | 'accountId'
  | 'generation'
  | 'status'
  | 'registeredRevision'
  | 'confirmedAt'
>;

/**
 * Caller must hold the event row lock.
 */
export async function revokeRegistrationInvitations(
  tx: Prisma.TransactionClient,
  registrationId: string,
  now: Date,
  generation?: number,
): Promise<void> {
  const where: Prisma.EventInvitationWhereInput = {
    registrationId,

    revokedAt: null,

    ...(generation !== undefined
      ? { generation }
      : {}),
  };

  const invitations = await tx.eventInvitation.findMany({
    where,

    select: {
      id: true,
      eventId: true,
      registrationId: true,

      registration: {
        select: {
          accountId: true,
        },
      },
    },

    orderBy: {
      id: 'asc',
    },
  });

  for (const invitation of invitations) {
    const result = await tx.eventInvitation.updateMany({
      where: {
        id: invitation.id,
        revokedAt: null,
      },

      data: {
        revokedAt: now,
        updatedAt: now,
      },
    });

    if (result.count !== 1) {
      continue;
    }

    await notifyInvitationLifecycle(tx, {
      invitationId: invitation.id,
      registrationId: invitation.registrationId,
      eventId: invitation.eventId,
      accountId: invitation.registration.accountId,
      kind: 'INVITATION_REVOKED',
      occurredAt: now,
    });
  }
}

async function createInvitation(
  tx: Prisma.TransactionClient,

  event: InvitationEvent,

  registration: InvitationRegistration,

  kind: EventInvitationKind,

  now: Date,
): Promise<EventInvitation> {
  for (
    let attempt = 0;

    attempt < MAX_CREDENTIAL_GENERATION_ATTEMPTS;

    attempt++
  ) {
    const identity = {
      eventId: event.id,

      registrationId:
        registration.id,

      generation:
        registration.generation,
    };

    const credentials =
      kind === EventInvitationKind.QR
        ? generateEventInvitationCredentials()
        : null;

    const digests = credentials
      ? eventInvitationShortCodeDigests(event.id, credentials.shortCode)
      : [];
    // The event lock serializes issuance. The unique index also rejects
    // collisions under the active key without aborting the transaction.
    if (digests.length > 1 && await tx.eventInvitation.findFirst({
      where: { eventId: event.id, shortCode: { in: digests.slice(1) } },
      select: { id: true },
    })) {
      continue;
    }

    const result =
      await tx.eventInvitation.createMany({
        data: [
          {
            ...identity,

            kind,

            revision:
              event.revision,

            opaqueToken:
              credentials
                ? protectEventInvitationCredentials(
                    credentials,

                    identity,
                  )
                : null,

            tokenDigest:
              credentials?.tokenDigest ??
              null,

            shortCode: digests[0] ?? null,

            issuedAt: now,

            createdAt: now,

            updatedAt: now,
          },
        ],

        /*
         * PostgreSQL handles uniqueness conflicts
         * without aborting the surrounding transaction.
         */
        skipDuplicates: true,
      });

    const active =
      await tx.eventInvitation.findFirst({
        where: {
          registrationId:
            registration.id,

          generation:
            registration.generation,

          revokedAt: null,
        },
      });

    if (active) {
      if (
        active.kind !== kind ||

        active.eventId !== event.id
      ) {
        throw new Error(
          'Conflicting active invitation identity.',
        );
      }

     if (
  result.count === 1 &&
  event.endsAt !== null &&
  event.endsAt.getTime() > now.getTime()
) {
  await notifyInvitationLifecycle(tx, {
    invitationId: active.id,
    registrationId: registration.id,
    eventId: event.id,
    accountId: registration.accountId,
    kind: 'INVITATION_ISSUED',
    occurredAt: active.issuedAt,
  });
}

      return active;
    }

    if (result.count !== 0) {
      throw new Error(
        'Created invitation could not be retrieved.',
      );
    }
  }

  throw new Error(
    'Unable to allocate unique invitation credentials.',
  );
}

async function reconcileInvitation(
  tx: Prisma.TransactionClient,

  event: InvitationEvent,

  registration: InvitationRegistration,

  now: Date,
): Promise<EventInvitation | null> {
  if (registration.eventId !== event.id) {
    throw new Error(
      'Invitation registration belongs to another event.',
    );
  }

  /*
   * Previous registration generations must
   * never retain active invitation credentials.
   */
   const previousInvitations = await tx.eventInvitation.findMany({
    where: {
      registrationId: registration.id,

      generation: {
        not: registration.generation,
      },

      revokedAt: null,
    },

    select: {
      generation: true,
    },

    distinct: ['generation'],

    orderBy: {
      generation: 'asc',
    },
  });

  for (const invitation of previousInvitations) {
    await revokeRegistrationInvitations(
      tx,
      registration.id,
      now,
      invitation.generation,
    );
  }

  /*
   * Do not invent invitations for registrations
   * missing trustworthy Sprint 9 confirmation evidence.
   */
  const kind =
    registration.registeredRevision !== null &&

    registration.confirmedAt !== null

      ? resolveEventInvitationKind(
          event,

          registration,
        )

      : null;

  if (!kind) {
    await revokeRegistrationInvitations(
      tx,

      registration.id,

      now,
    );

    return null;
  }

  const active =
    await tx.eventInvitation.findFirst({
      where: {
        registrationId:
          registration.id,

        generation:
          registration.generation,

        revokedAt: null,
      },
    });

  if (active) {
    const credentialsValid =
      active.kind === EventInvitationKind.QR
        ? Boolean(
            active.opaqueToken &&

            active.tokenDigest &&

            active.shortCode,
          )
        : (
            active.opaqueToken === null &&

            active.tokenDigest === null &&

            active.shortCode === null
          );

    if (
      active.eventId === event.id &&

      active.kind === kind &&

      credentialsValid
    ) {
      /*
       * An approved revision that preserves the
       * invitation kind does not need new credentials.
       */
      if (
        active.revision !== event.revision
      ) {
        return tx.eventInvitation.update({
          where: {
            id: active.id,
          },

          data: {
            revision:
              event.revision,

            updatedAt:
              now,
          },
        });
      }

      return active;
    }

    /*
     * Invitation eligibility or kind changed.
     * Keep the historical invitation revoked.
     */
       await revokeRegistrationInvitations(
      tx,
      registration.id,
      now,
      registration.generation,
    );
  }

  return createInvitation(
    tx,

    event,

    registration,

    kind,

    now,
  );
}

/**
 * Reconcile the invitation belonging to one
 * current registration.
 *
 * Caller must hold the event lock.
 */
export async function reconcileRegistrationInvitation(
  tx: Prisma.TransactionClient,

  registrationId: string,

  now: Date,
): Promise<EventInvitation | null> {
  const registration =
    await tx.eventRegistration.findUniqueOrThrow({
      where: {
        id: registrationId,
      },

      select: {
        id: true,

        eventId: true,

        accountId: true,

        generation: true,

        status: true,

        registeredRevision: true,

        confirmedAt: true,
      },
    });

  const event =
    await tx.event.findUniqueOrThrow({
      where: {
        id: registration.eventId,
      },

      select:
        invitationEventSelect,
    });

  return reconcileInvitation(
    tx,

    event,

    registration,

    now,
  );
}

/**
 * Reconcile all currently confirmed participants
 * after an approved material event revision.
 *
 * Caller must hold the event lock.
 */
export async function reconcileEventInvitations(
  tx: Prisma.TransactionClient,

  eventId: string,

  now: Date,
): Promise<void> {
  const event =
    await tx.event.findUniqueOrThrow({
      where: {
        id: eventId,
      },

      select:
        invitationEventSelect,
    });

  const registrations =
    await tx.eventRegistration.findMany({
      where: {
        eventId,

        status: 'CONFIRMED',
      },

      select: {
        id: true,

        eventId: true,

        accountId: true,

        generation: true,

        status: true,

        registeredRevision: true,

        confirmedAt: true,
      },

      orderBy: {
        id: 'asc',
      },
    });

  /*
   * Revoke invitations belonging to registrations
   * that are no longer confirmed.
   */
    const invalidInvitations = await tx.eventInvitation.findMany({
    where: {
      eventId,

      revokedAt: null,

      registration: {
        status: {
          not: 'CONFIRMED',
        },
      },
    },

    select: {
      registrationId: true,
    },

    distinct: ['registrationId'],

    orderBy: {
      registrationId: 'asc',
    },
  });

  for (const invitation of invalidInvitations) {
    await revokeRegistrationInvitations(
      tx,
      invitation.registrationId,
      now,
    );
  }

  for (const registration of registrations) {
    await reconcileInvitation(
      tx,

      event,

      registration,

      now,
    );
  }
}
