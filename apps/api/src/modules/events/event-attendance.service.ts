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

@Injectable()
export class EventAttendanceService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly attendanceAccess:
      EventAttendanceAccessService,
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
            return {
              eventId,
              attendanceFinalizedAt:
                event.attendanceFinalizedAt,
              attendanceFinalizedByAccountId:
                event.attendanceFinalizedByAccountId,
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

          for (const registration of registrations) {
            const attendance =
              registration.attendanceRecords.find(
                record =>
                  record.generation ===
                  registration.generation,
              );

            if (!attendance) {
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

            if (
              attendance.status ===
              AttendanceStatus.PRESENT
            ) {
              presentCount++;
            }
          }

          const updated = await tx.event.update({
            where: {
              id: eventId,
            },
            data: {
              attendanceFinalizedAt: now,
              attendanceFinalizedByAccountId:
                accountId,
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

          const access =
            await this.attendanceAccess
              .assertCanRecordAttendance(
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