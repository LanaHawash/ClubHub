import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  AttendanceMethod,
  AttendanceStatus,
  EventInvitationKind,
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  lockEventWithClubs,
  getEventTransactionTime,
} from '../../shared/events/event-lock';

import {
  withEventTransactionRetry,
} from '../../shared/events/event-transaction-retry';

import {
  isAttendanceRecordingOpen,
  isAttendanceMethodAllowed,
  isAttendanceParticipantEligible,
} from '../../shared/events/event-attendance-eligibility';

import {
  resolveAttendanceQrDigest,
  resolveAttendanceShortCodeDigests,
} from '../../shared/events/event-attendance-credentials';

import {
  EventAttendanceAccessService,
} from './event-attendance-access.service';

import {
  parseAttendanceFinalizationSnapshot,
} from '../../shared/events/event-attendance-snapshot';

import {
  isAttendanceEnabled,
} from '../../shared/events/event-attendance-eligibility';

import {
  resolveEventExpenseConclusion,
} from '../../shared/events/event-expense-conclusion';

import {
  revealEventInvitationCredentials,
} from '../../shared/events/event-invitation-protection';

import {
  digestEventInvitationToken,
} from '../../shared/events/event-invitation-credentials';

import {
  EventAttendanceAttemptsService,
} from './event-attendance-attempts.service';

import {
  EventRosterService,
} from './event-roster.service';

import {
  getParticipatingEventClubIds,
} from './event-organizer-participation.service';

@Injectable()
export class EventAttendanceService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly attendanceAccess:
      EventAttendanceAccessService,

      private readonly attendanceAttempts:
  EventAttendanceAttemptsService,
  private readonly roster:
  EventRosterService,
  ) {}


  async recordQrAttendance(
    eventId: string,
    accountId: string,
    payload: string,
  ) {
    return this.recordCredentialAttendance(
      eventId,
      accountId,
      AttendanceMethod.QR,
      payload,
    );
  }

 async recordShortCodeAttendance(
  eventId: string,
  accountId: string,
  shortCode: string,
) {
  return this.recordCredentialAttendance(
    eventId,
    accountId,
    AttendanceMethod.SHORT_CODE,
    shortCode,
  );
}

  private async loadEvent(
    tx: Prisma.TransactionClient,
    eventId: string,
  ) {
    const event = await tx.event.findUnique({
      where: {
        id: eventId,
      },

      include: {
        collaborators: {
          select: {
            clubId: true,
            status: true,
            acceptedRevision: true,
          },
        },
      },
    });

    if (!event) {
      throw new NotFoundException(
        'Event not found.',
      );
    }

    return event;
  }

  private invalidCredential(): BadRequestException {
    return new BadRequestException({
      code: 'INVALID_ATTENDANCE_CREDENTIAL',
      message: 'Invalid attendance credential.',
    });
  }

  private isInvalidCredentialError(
  error: unknown,
): boolean {
  if (!(error instanceof BadRequestException)) {
    return false;
  }

  const response = error.getResponse();

  return (
    typeof response === 'object' &&
    response !== null &&
    'code' in response &&
    response.code === 'INVALID_ATTENDANCE_CREDENTIAL'
  );
}

  private async recordCredentialAttendance(
    eventId: string,
    accountId: string,
    method: AttendanceMethod,
    credential: string,
  ) {
    return withEventTransactionRetry(() =>
      this.prisma.$transaction(
        async tx => {
          await lockEventWithClubs(tx, eventId);

          const event =
            await this.loadEvent(tx, eventId);

          await this.attendanceAccess
            .assertCanRecordAttendance(
              tx,
              event,
              accountId,
            );

         const now =
            await getEventTransactionTime(tx);

          if (!isAttendanceRecordingOpen(event, now)) {
            throw new ConflictException({
              code: 'ATTENDANCE_RECORDING_CLOSED',
              message:
                'Attendance recording is not available.',
            });
          }

          if (!isAttendanceMethodAllowed(event, method)) {
            throw new BadRequestException({
              code: 'ATTENDANCE_METHOD_NOT_ALLOWED',
              message:
                'This attendance method is not allowed.',
            });
          }

          this.attendanceAttempts.assertAllowed(
  eventId,
  accountId,
);

try {

          const credentialWhere:
            Prisma.EventInvitationWhereInput =
              method === AttendanceMethod.QR
                ? {
                    tokenDigest:
                      resolveAttendanceQrDigest(
                        credential,
                      ),
                  }
                : {
                    shortCode: {
                      in:
                        resolveAttendanceShortCodeDigests(
                          eventId,
                          credential,
                        ),
                    },
                  };

          const invitations =
            await tx.eventInvitation.findMany({
              where: {
                eventId,

                kind: EventInvitationKind.QR,

                revokedAt: null,

                revision: event.revision,

                ...credentialWhere,
              },

              include: {
                registration: true,
              },

              take: 2,
            });

          if (invitations.length !== 1) {
            throw this.invalidCredential();
          }

          const invitation = invitations[0];

          const registration =
            invitation.registration;

            if (
  !invitation.opaqueToken ||
  !invitation.tokenDigest ||
  !invitation.shortCode
) {
  throw this.invalidCredential();
}

try {
  const credentials =
    revealEventInvitationCredentials(
      invitation.opaqueToken,
      {
        eventId: event.id,
        registrationId: registration.id,
        generation: registration.generation,
      },
    );

  if (
    digestEventInvitationToken(
      credentials.opaqueToken,
    ) !== invitation.tokenDigest ||
    credentials.shortCodeDigest !== invitation.shortCode
  ) {
    throw this.invalidCredential();
  }
} catch {
  throw this.invalidCredential();
}

          if (
            registration.eventId !== eventId ||

            invitation.registrationId !==
              registration.id ||

            invitation.generation !==
              registration.generation ||

            !isAttendanceParticipantEligible(
              event,
              registration,
            )
          ) {
            throw this.invalidCredential();
          }

          const existing =
            await tx.attendance.findUnique({
              where: {
                registrationId_generation: {
                  registrationId: registration.id,
                  generation: registration.generation,
                },
              },
            });

          if (existing) {
            if (
              existing.status !==
                AttendanceStatus.PRESENT ||

              existing.eventRevision !==
                event.revision ||

              existing.participationType !==
                registration.participationType
            ) {
              throw new ConflictException({
                code: 'ATTENDANCE_STATE_CONFLICT',
                message:
                  'The existing attendance record is inconsistent.',
              });
            }

            return {
              ...existing,
              alreadyRecorded: true,
            };
          }

          const attendance =
            await tx.attendance.create({
              data: {
                registrationId:
                  registration.id,

                generation:
                  registration.generation,

                eventRevision:
                  event.revision,

                participationType:
                  registration.participationType,

                status:
                  AttendanceStatus.PRESENT,

                method,

                markedByAccountId:
                  accountId,

                markedAt: now,

                invitationId:
                  invitation.id,
              },
            });

          return {
            ...attendance,
            alreadyRecorded: false,
          };
          } catch (error) {
  if (this.isInvalidCredentialError(error)) {
    this.attendanceAttempts.recordFailure(
      eventId,
      accountId,
    );
  }

  throw error;
}
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.ReadCommitted,
        },
      ),
    );
  }

  async recordManualAttendance(
    eventId: string,
    accountId: string,
    registrationId: string,
    present: boolean,
  ) {
    return withEventTransactionRetry(() =>
      this.prisma.$transaction(
        async tx => {
          await lockEventWithClubs(tx, eventId);

          const event =
            await this.loadEvent(tx, eventId);

          await this.attendanceAccess
            .assertCanRecordAttendance(
              tx,
              event,
              accountId,
            );

          const now =
            await getEventTransactionTime(tx);

          if (!isAttendanceRecordingOpen(event, now)) {
            throw new ConflictException({
              code: 'ATTENDANCE_RECORDING_CLOSED',
              message:
                'Attendance recording is not available.',
            });
          }

          if (
            !isAttendanceMethodAllowed(
              event,
              AttendanceMethod.MANUAL,
            )
          ) {
            throw new BadRequestException({
              code: 'ATTENDANCE_METHOD_NOT_ALLOWED',
              message:
                'Manual attendance is only allowed for online certificate events.',
            });
          }

          const registration =
            await tx.eventRegistration.findFirst({
              where: {
                id: registrationId,
                eventId,
              },
            });

          if (!registration) {
            throw new NotFoundException(
              'Registration not found.',
            );
          }

          if (
            !isAttendanceParticipantEligible(
              event,
              registration,
            )
          ) {
            throw new ConflictException({
              code: 'ATTENDANCE_PARTICIPANT_INELIGIBLE',
              message:
                'This participant is not eligible for attendance.',
            });
          }

          const identity = {
            registrationId: registration.id,
            generation: registration.generation,
          };

          const existing =
            await tx.attendance.findUnique({
              where: {
                registrationId_generation:
                  identity,
              },
            });

          const status = present
            ? AttendanceStatus.PRESENT
            : AttendanceStatus.NOT_RECORDED;

          if (existing) {
            if (
              existing.method !==
                AttendanceMethod.MANUAL ||

              existing.eventRevision !==
                event.revision ||

              existing.participationType !==
                registration.participationType
            ) {
              throw new ConflictException({
                code: 'ATTENDANCE_STATE_CONFLICT',
                message:
                  'The existing attendance record is inconsistent.',
              });
            }

            if (existing.status === status) {
              return {
                ...existing,
                alreadyRecorded: true,
              };
            }

            const updated =
              await tx.attendance.update({
                where: {
                  id: existing.id,
                },

                data: {
                  status,

                  markedByAccountId:
                    accountId,

                  markedAt: now,
                },
              });

            return {
              ...updated,
              alreadyRecorded: false,
            };
          }

          if (!present) {
            return {
              ...identity,

              status:
                AttendanceStatus.NOT_RECORDED,

              alreadyRecorded: true,
            };
          }

          const attendance =
            await tx.attendance.create({
              data: {
                ...identity,

                eventRevision:
                  event.revision,

                participationType:
                  registration.participationType,

                method:
                  AttendanceMethod.MANUAL,

                status,

                markedByAccountId:
                  accountId,

                markedAt: now,

                invitationId: null,
              },
            });

          return {
            ...attendance,
            alreadyRecorded: false,
          };
        },

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.ReadCommitted,
        },
      ),
    );
  }
  async finalizeAttendance(
    eventId: string,
    accountId: string,
  ) {
    return withEventTransactionRetry(() =>
      this.prisma.$transaction(
        async tx => {
          await lockEventWithClubs(tx, eventId);

          const event =
            await this.loadEvent(tx, eventId);

          await this.attendanceAccess
            .assertCanFinalizeAttendance(
              tx,
              event,
              accountId,
            );

          if (!isAttendanceEnabled(event)) {
            throw new ConflictException({
              code: 'ATTENDANCE_NOT_AVAILABLE',
              message:
                'Attendance is not available for this event.',
            });
          }

         if (event.attendanceFinalizedAt) {
  const snapshot =
    parseAttendanceFinalizationSnapshot(
      event.attendanceFinalizationSnapshot,
      event.revision,
      event.attendanceFinalizedAt,
    );

  const presentCount =
    snapshot.participants.filter(
      participant => participant.status === 'PRESENT',
    ).length;

  return {
    eventId,

    attendanceFinalizedAt:
      event.attendanceFinalizedAt,

    attendanceFinalizedByAccountId:
      event.attendanceFinalizedByAccountId,

    totalConfirmed:
      snapshot.participants.length,

    presentCount,

    absentCount:
      snapshot.participants.length - presentCount,

    alreadyFinalized: true,
  };
}

          const now =
            await getEventTransactionTime(tx);

          const conclusion =
            await resolveEventExpenseConclusion(
              tx,
              event,
            );

          if (
            !event.startsAt ||
            !conclusion ||
            conclusion < event.startsAt ||
            now < conclusion
          ) {
            throw new ConflictException({
              code: 'EVENT_NOT_CONCLUDED',
              message:
                'Attendance can only be finalized after the event concludes.',
            });
          }

          const registrations =
            await tx.eventRegistration.findMany({
              where: {
                eventId,
                status: 'CONFIRMED',
              },
              include: {
                attendanceRecords: true,
              },
            });

          let presentCount = 0;

          const finalizedParticipants: Prisma.InputJsonObject[] = [];

          for (const registration of registrations) {
            const attendance =
              registration.attendanceRecords.find(
                record =>
                  record.generation ===
                  registration.generation,
              );

           if (!attendance) {
  finalizedParticipants.push({
    registrationId: registration.id,
    generation: registration.generation,
    eventRevision: event.revision,
    participationType: registration.participationType,
    attendanceId: null,
    status: 'ABSENT',
  });

  continue;
}

            if (
              attendance.eventRevision !==
                event.revision ||
              attendance.participationType !==
                registration.participationType ||
              !isAttendanceMethodAllowed(
                event,
                attendance.method,
              )
            ) {
              throw new ConflictException({
                code: 'ATTENDANCE_STATE_CONFLICT',
                message:
                  'An attendance record is inconsistent with the current event.',
              });
            }

           const present =
  attendance.status === AttendanceStatus.PRESENT;

if (present) {
  presentCount++;
}

finalizedParticipants.push({
  registrationId: registration.id,
  generation: registration.generation,
  eventRevision: event.revision,
  participationType: registration.participationType,
  attendanceId: attendance.id,
  status: present ? 'PRESENT' : 'ABSENT',
});
          }

          const updated = await tx.event.update({
            where: {
              id: eventId,
            },
           data: {
  attendanceFinalizedAt: now,
  attendanceFinalizedByAccountId: accountId,

  attendanceFinalizationSnapshot: {
    version: 1,
    eventRevision: event.revision,
    finalizedAt: now.toISOString(),
    participants: finalizedParticipants,
  },
},
            select: {
              attendanceFinalizedAt: true,
              attendanceFinalizedByAccountId: true,
            },
          });

          return {
            eventId,
            ...updated,
            totalConfirmed:
              registrations.length,
            presentCount,
            absentCount:
              registrations.length - presentCount,
            alreadyFinalized: false,
          };
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.ReadCommitted,
        },
      ),
    );
  }

  private async getFinalizedRoster(
  tx: Prisma.TransactionClient,
  event: Awaited<
    ReturnType<EventAttendanceService['loadEvent']>
  >,
 access:
  | 'PRIMARY_ADMIN'
  | 'COLLABORATOR_ADMIN'
  | 'SUPERVISOR'
  | 'DEANSHIP',
) {
  if (!event.attendanceFinalizedAt) {
    throw new ConflictException(
      'Attendance has not been finalized.',
    );
  }

  const snapshot =
    parseAttendanceFinalizationSnapshot(
      event.attendanceFinalizationSnapshot,
      event.revision,
      event.attendanceFinalizedAt,
    );

  const registrations =
    await tx.eventRegistration.findMany({
      where: {
        eventId: event.id,

        id: {
          in: snapshot.participants.map(
            participant =>
              participant.registrationId,
          ),
        },
      },

      select: {
        id: true,

        account: {
          select: {
            universityStudent: {
              select: {
                fullName: true,
                universityId: true,
              },
            },
          },
        },

        attendanceRecords: {
          select: {
            id: true,
            generation: true,
            eventRevision: true,
            participationType: true,
            status: true,
            method: true,
            markedAt: true,
          },
        },
      },
    });

  const registrationMap = new Map(
    registrations.map(
      registration => [
        registration.id,
        registration,
      ],
    ),
  );

  const items =
    snapshot.participants.map(participant => {
      const registration =
        registrationMap.get(
          participant.registrationId,
        );

      if (!registration) {
        throw new ConflictException({
          code: 'ATTENDANCE_SNAPSHOT_INVALID',
          message:
            'A finalized registration is unavailable.',
        });
      }

      const attendance =
        participant.attendanceId === null
          ? null
          : registration.attendanceRecords.find(
              record =>
                record.id ===
                participant.attendanceId,
            );

      if (
        participant.attendanceId !== null &&
        (
          !attendance ||
          attendance.generation !==
            participant.generation ||
          attendance.eventRevision !==
            participant.eventRevision ||
          attendance.participationType !==
            participant.participationType ||
          (
            attendance.status ===
              AttendanceStatus.PRESENT
          ) !== (
            participant.status === 'PRESENT'
          ) ||
          !isAttendanceMethodAllowed(
            event,
            attendance.method,
          )
        )
      ) {
        throw new ConflictException({
          code: 'ATTENDANCE_SNAPSHOT_INVALID',
          message:
            'A finalized attendance record is inconsistent.',
        });
      }

      return {
        registrationId:
          participant.registrationId,

        generation:
          participant.generation,

        participationType:
          participant.participationType,

        student:
          registration.account.universityStudent,

        attendanceStatus:
          participant.status,

        method:
          attendance?.method ?? null,

        markedAt:
          attendance?.markedAt ?? null,
      };
    });

  const presentCount = items.filter(
    item => item.attendanceStatus === 'PRESENT',
  ).length;

  return {
    eventId: event.id,
    title: event.title,
    deliveryMode: event.deliveryMode,
    access,

    recordingOpen: false,
    canFinalize: false,

    attendanceFinalizedAt:
      event.attendanceFinalizedAt,

    certificatesIssuedAt:
      event.certificatesIssuedAt,

    summary: {
      totalConfirmed: items.length,
      presentCount,
      notRecordedCount: 0,
      absentCount: items.length - presentCount,
    },

    items,
  };
}

  async getAttendanceRoster(
    eventId: string,
    accountId: string,
  ) {
    return withEventTransactionRetry(() =>
      this.prisma.$transaction(
        async tx => {
          await lockEventWithClubs(tx, eventId);

          const event =
            await this.loadEvent(tx, eventId);

          if (
  event.status !== 'PUBLISHED' &&
  event.status !== 'CANCELLED'
) {
  throw new NotFoundException(
    'Published event not found.',
  );
}

const access =
  await this.roster.resolveAccess(
    tx,
    accountId,
    event.clubId,
    getParticipatingEventClubIds(event),
  );

          if (!isAttendanceEnabled(event)) {
            throw new ConflictException({
              code: 'ATTENDANCE_NOT_AVAILABLE',
              message:
                'Attendance is not available for this event.',
            });
          }

          if (event.attendanceFinalizedAt) {
  return this.getFinalizedRoster(
    tx,
    event,
    access,
  );
}
          const now =
            await getEventTransactionTime(tx);

          const conclusion =
            await resolveEventExpenseConclusion(
              tx,
              event,
            );

          const registrations =
            await tx.eventRegistration.findMany({
              where: {
                eventId,
                status: 'CONFIRMED',
              },

              select: {
                id: true,
                generation: true,
                participationType: true,

                account: {
                  select: {
                    universityStudent: {
                      select: {
                        fullName: true,
                        universityId: true,
                      },
                    },
                  },
                },

                attendanceRecords: {
                  select: {
                    id: true,
                    generation: true,
                    eventRevision: true,
                    participationType: true,
                    status: true,
                    method: true,
                    markedAt: true,
                  },
                },
              },

              orderBy: [
                { registeredAt: 'asc' },
                { id: 'asc' },
              ],
            });

          const items = registrations.map(row => {
            const attendance =
              row.attendanceRecords.find(
                record =>
                  record.generation === row.generation &&
                  record.eventRevision === event.revision &&
                  record.participationType === row.participationType,
              );

            const present =
              attendance?.status ===
              AttendanceStatus.PRESENT;

            return {
              registrationId: row.id,
              generation: row.generation,
              participationType:
                row.participationType,

              student:
                row.account.universityStudent,

              attendanceStatus: present
                ? 'PRESENT'
                : event.attendanceFinalizedAt
                  ? 'ABSENT'
                  : 'NOT_RECORDED',

              method:
                attendance?.method ?? null,

              markedAt:
                attendance?.markedAt ?? null,
            };
          });

          const presentCount = items.filter(
            item => item.attendanceStatus === 'PRESENT',
          ).length;

          return {
            eventId,
            title: event.title,
            deliveryMode: event.deliveryMode,
            access,

           recordingOpen:
  (
    access === 'PRIMARY_ADMIN' ||
    access === 'COLLABORATOR_ADMIN'
  ) &&
  isAttendanceRecordingOpen(event, now),

            canFinalize:
              access === 'PRIMARY_ADMIN' &&
              !event.attendanceFinalizedAt &&
              !event.certificatesIssuedAt &&
              event.startsAt !== null &&
              conclusion !== null &&
              conclusion >= event.startsAt &&
              now >= conclusion,

            attendanceFinalizedAt:
              event.attendanceFinalizedAt,

            certificatesIssuedAt:
              event.certificatesIssuedAt,

            summary: {
              totalConfirmed: items.length,
              presentCount,

              notRecordedCount:
                event.attendanceFinalizedAt
                  ? 0
                  : items.length - presentCount,

              absentCount:
                event.attendanceFinalizedAt
                  ? items.length - presentCount
                  : 0,
            },

            items,
          };
        },
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.ReadCommitted,
        },
      ),
    );
  }



}