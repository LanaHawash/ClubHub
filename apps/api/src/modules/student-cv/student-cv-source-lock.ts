import { Prisma } from '../../generated/prisma/client';

import type {
  StudentCvContent,
} from './student-cv.types';

async function discoverStudentCvDependencies(
  tx: Prisma.TransactionClient,
  accountId: string,
  studentId: string,
  content: StudentCvContent,
) {
  const selections = content.verifiedSelections;

  const registrations =
    await tx.eventRegistration.findMany({
      where: {
        accountId,

        OR: [
          {
            attendanceRecords: {
              some: {
                id: {
                  in: selections.eventAttendances.map(
                    item => item.sourceId,
                  ),
                },
              },
            },
          },
          {
            certificate: {
              is: {
                id: {
                  in: selections.certificates.map(
                    item => item.sourceId,
                  ),
                },
              },
            },
          },
        ],
      },

      select: {
        id: true,
        eventId: true,

        event: {
          select: {
            clubId: true,
          },
        },

        attendanceRecords: {
          where: {
            id: {
              in: selections.eventAttendances.map(
                item => item.sourceId,
              ),
            },
          },

          select: {
            id: true,
          },

          orderBy: {
            id: 'asc',
          },
        },

        certificate: {
          select: {
            id: true,
          },
        },
      },

      orderBy: {
        id: 'asc',
      },
    });

  const memberships =
    await tx.membership.findMany({
      where: {
        studentId,

        id: {
          in: selections.memberships.map(
            item => item.sourceId,
          ),
        },
      },

      select: {
        id: true,
        clubId: true,
      },

      orderBy: {
        id: 'asc',
      },
    });

  const appointments =
    await tx.boardAppointment.findMany({
      where: {
        studentId,

        id: {
          in: selections.boardAppointments.map(
            item => item.sourceId,
          ),
        },
      },

      select: {
        id: true,
        clubId: true,
      },

      orderBy: {
        id: 'asc',
      },
    });

  return {
    registrations,
    memberships,
    appointments,
  };
}

export async function lockStudentCvSources(
  tx: Prisma.TransactionClient,
  accountId: string,
  studentId: string,
  content: StudentCvContent,
): Promise<void> {
  const selections = content.verifiedSelections;

  const membershipIds = selections.memberships.map(
    item => item.sourceId,
  );

  const appointmentIds = selections.boardAppointments.map(
    item => item.sourceId,
  );

 const initialDependencies =
  await discoverStudentCvDependencies(
    tx,
    accountId,
    studentId,
    content,
  );

const {
  registrations,
  memberships,
  appointments,
} = initialDependencies;

  const clubIds = [
    ...new Set([
      ...registrations.map(item => item.event.clubId),
      ...memberships.map(item => item.clubId),
      ...appointments.map(item => item.clubId),
    ]),
  ].sort();

  const eventIds = [
    ...new Set(
      registrations.map(item => item.eventId),
    ),
  ].sort();

  const registrationIds = registrations
    .map(item => item.id)
    .sort();

  // Follow the existing club-before-event lock order.

  for (const id of clubIds) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "Club"
      WHERE "id" = ${id}::uuid
      FOR SHARE
    `;
  }

  for (const id of eventIds) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "Event"
      WHERE "id" = ${id}::uuid
      FOR SHARE
    `;
  }

  for (const id of registrationIds) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "EventRegistration"
      WHERE "id" = ${id}::uuid
        AND "accountId" = ${accountId}::uuid
      FOR SHARE
    `;
  }

  // Protect historical event evidence.

  for (const id of eventIds) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "EventRevision"
      WHERE "eventId" = ${id}::uuid
      ORDER BY "id"
      FOR SHARE
    `;

    await tx.$queryRaw`
      SELECT "id"
      FROM "EventApproval"
      WHERE "eventId" = ${id}::uuid
      ORDER BY "id"
      FOR SHARE
    `;
  }

  for (const id of registrationIds) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "EventRegistrationHistory"
      WHERE "registrationId" = ${id}::uuid
      ORDER BY "id"
      FOR SHARE
    `;

    await tx.$queryRaw`
      SELECT "id"
      FROM "EventWithdrawalRequest"
      WHERE "registrationId" = ${id}::uuid
      ORDER BY "id"
      FOR SHARE
    `;

    await tx.$queryRaw`
      SELECT "id"
      FROM "Attendance"
      WHERE "registrationId" = ${id}::uuid
      ORDER BY "id"
      FOR SHARE
    `;

    await tx.$queryRaw`
      SELECT "id"
      FROM "Certificate"
      WHERE "registrationId" = ${id}::uuid
      ORDER BY "id"
      FOR SHARE
    `;
  }

  for (const id of [...membershipIds].sort()) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "Membership"
      WHERE "id" = ${id}::uuid
        AND "studentId" = ${studentId}::uuid
      FOR SHARE
    `;
  }

  for (const id of [...appointmentIds].sort()) {
    await tx.$queryRaw`
      SELECT "id"
      FROM "BoardAppointment"
      WHERE "id" = ${id}::uuid
        AND "studentId" = ${studentId}::uuid
      FOR SHARE
    `;
  }

  // Authorization must remain valid until commit.

  await tx.$queryRaw`
    SELECT "id"
    FROM "Account"
    WHERE "id" = ${accountId}::uuid
    FOR SHARE
  `;

  await tx.$queryRaw`
    SELECT "id"
    FROM "UniversityStudent"
    WHERE "id" = ${studentId}::uuid
    FOR SHARE
  `;
const currentDependencies =
  await discoverStudentCvDependencies(
    tx,
    accountId,
    studentId,
    content,
  );

if (
  JSON.stringify(initialDependencies) !==
  JSON.stringify(currentDependencies)
) {
  throw new Prisma.PrismaClientKnownRequestError(
    'CV source dependencies changed while acquiring locks.',
    {
      code: 'P2034',
      clientVersion: Prisma.prismaVersion.client,
    },
  );
}

}