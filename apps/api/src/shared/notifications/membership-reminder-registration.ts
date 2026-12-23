import type {
  Prisma,
} from '../../generated/prisma/client';

export interface MembershipReminderRegistration {
  registrationAvailable: boolean;

  registrationMode:
    | 'ALWAYS_OPEN'
    | 'WINDOWED'
    | null;

  opening: {
    sourceId: string;
    effectiveAt: Date;
  } | null;

  closingAt: Date | null;
}

/**
 * Resolves registration availability for reminder processing.
 *
 * The caller must hold the relevant membership locks
 * and supply authoritative PostgreSQL time.
 */
export async function resolveMembershipReminderRegistration(
  tx: Prisma.TransactionClient,
  clubId: string,
  now: Date,
): Promise<MembershipReminderRegistration> {
  const unavailable: MembershipReminderRegistration = {
    registrationAvailable: false,
    registrationMode: null,
    opening: null,
    closingAt: null,
  };

  const club = await tx.club.findUnique({
    where: {
      id: clubId,
    },

    select: {
      status: true,

     membershipSettings: {
  select: {
    registrationMode: true,
    registrationModeEffectiveAt: true,
  },
},
    },
  });

  if (
    !club ||
    club.status !== 'ACTIVE' ||
    !club.membershipSettings
  ) {
    return unavailable;
  }

  const registrationMode =
    club.membershipSettings.registrationMode;

  if (registrationMode === 'ALWAYS_OPEN') {
    const effectiveFees =
      await tx.clubMembershipFeeVersion.findFirst({
        where: {
          clubId,
          purpose: 'STANDARD',

          effectiveAt: {
            lte: now,
          },
        },

        select: {
          id: true,
        },

        orderBy: {
          effectiveAt: 'desc',
        },
      });

    return {
  registrationAvailable: Boolean(effectiveFees),

  registrationMode,

  opening: effectiveFees
    ? {
        sourceId: `always-open:${clubId}`,

        effectiveAt:
          club.membershipSettings.registrationModeEffectiveAt,
      }
    : null,

  closingAt: null,
  };
}

  const window =
    await tx.clubRegistrationWindow.findFirst({
      where: {
        clubId,

        opensAt: {
          lte: now,
        },

        closesAt: {
          gt: now,
        },

        closedAt: null,
        canceledAt: null,
      },

      select: {
        id: true,
        opensAt: true,
        closesAt: true,
        effectiveFeeVersionId: true,
      },

      orderBy: {
        opensAt: 'asc',
      },
    });

  if (!window || !window.effectiveFeeVersionId) {
    return {
      ...unavailable,
      registrationMode,
    };
  }

  return {
    registrationAvailable: true,

    registrationMode,

    opening: {
      sourceId: window.id,
      effectiveAt: window.opensAt,
    },

    closingAt: window.closesAt,
  };
}