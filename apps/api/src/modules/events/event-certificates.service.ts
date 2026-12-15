import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import {
  AttendanceStatus,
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
  resolveEventExpenseConclusion,
} from '../../shared/events/event-expense-conclusion';

import {
  isAttendanceEnabled,
  isAttendanceMethodAllowed,
} from '../../shared/events/event-attendance-eligibility';

import {
  parseAttendanceFinalizationSnapshot,
} from '../../shared/events/event-attendance-snapshot';

import {
  buildCertificateSnapshot,
} from '../../shared/events/event-certificate-snapshot';

import {
  EventAttendanceAccessService,
} from './event-attendance-access.service';

import {
  EventRosterService,
} from './event-roster.service';

import {
  getParticipatingEventClubIds,
} from './event-organizer-participation.service';

import {
  StudentCertificatesQueryDto,
} from './dto/student-certificates-query.dto';

import {
  BadRequestException,
} from '@nestjs/common';


@Injectable()
export class EventCertificatesService {
  private readonly templateVersion =
    'clubhub-certificate-v1';

 constructor(
  private readonly prisma: PrismaService,

  private readonly attendanceAccess:
    EventAttendanceAccessService,

  private readonly roster:
    EventRosterService,
) {}

  private inconsistentAttendance(): never {
    throw new ConflictException({
      code: 'CERTIFICATE_ATTENDANCE_INCONSISTENT',

      message:
        'The finalized attendance records are inconsistent.',
    });
  }

  async getCertificateOverview(
  eventId: string,
  accountId: string,
  query: StudentCertificatesQueryDto,
) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;

  const skip = (page - 1) * limit;

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isSafeInteger(skip) ||
    skip > 2_147_483_647
  ) {
    throw new BadRequestException({
      code: 'INVALID_CERTIFICATE_PAGINATION',

      message:
        'The pagination parameters are invalid.',
    });
  }

  return withEventTransactionRetry(() =>
    this.prisma.$transaction(
      async tx => {
        await lockEventWithClubs(
          tx,
          eventId,
        );

        const event =
          await tx.event.findUnique({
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

        if (
          !event ||
          (
            event.status !== 'PUBLISHED' &&
            event.status !== 'CANCELLED'
          )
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

            getParticipatingEventClubIds(
              event,
            ),
          );

        const now =
          await getEventTransactionTime(tx);

        const conclusion =
          await resolveEventExpenseConclusion(
            tx,
            event,
          );

        const concluded = Boolean(
          event.startsAt &&
          conclusion &&
          conclusion >= event.startsAt &&
          now >= conclusion,
        );

        const attendanceEnabled =
          isAttendanceEnabled(event);

        let eligibleCount: number | null =
          null;

        if (event.attendanceFinalizedAt) {
          const snapshot =
            parseAttendanceFinalizationSnapshot(
              event.attendanceFinalizationSnapshot,

              event.revision,

              event.attendanceFinalizedAt,
            );

          eligibleCount =
            snapshot.participants.filter(
              participant =>
                participant.status === 'PRESENT',
            ).length;
        }

        const where:
          Prisma.CertificateWhereInput = {
            registration: {
              eventId,
            },
          };

        const issuedCount =
          await tx.certificate.count({
            where,
          });

        const certificates =
          await tx.certificate.findMany({
            where,

            select: {
              id: true,

              certificateNumber: true,

              issuedAt: true,

              templateVersion: true,

              snapshot: true,

              registrationId: true,

              generation: true,

              attendanceId: true,

              registration: {
                select: {
                  accountId: true,

                  account: {
                    select: {
                      universityStudent: {
                        select: {
                          id: true,
                        },
                      },
                    },
                  },
                },
              },
            },

            orderBy: [
              { issuedAt: 'desc' },
              { id: 'desc' },
            ],

            skip,

            take: limit,
          });

        const items = certificates.map(
          certificate => {
            const snapshot =
              certificate.snapshot as {
                version?: number;

                certificateNumber?: string;

                issuedAt?: string;

                templateVersion?: string;

                recipient?: {
                  accountId?: string;
                  studentId?: string;
                  name?: string;
                };

                event?: {
                  id?: string;
                };

                participation?: {
                  type?: string;
                  registrationId?: string;
                  generation?: number;
                };

                attendance?: {
                  id?: string;
                };
              } | null;

            const recipient =
              snapshot?.recipient;

            const participation =
              snapshot?.participation;

            const student =
              certificate.registration
                .account.universityStudent;

            if (
              !snapshot ||

              snapshot.version !== 1 ||

              snapshot.certificateNumber !==
                certificate.certificateNumber ||

              snapshot.issuedAt !==
                certificate.issuedAt.toISOString() ||

              snapshot.templateVersion !==
                certificate.templateVersion ||

              snapshot.event?.id !== eventId ||

              !student ||

              recipient?.accountId !==
                certificate.registration.accountId ||

              recipient?.studentId !==
                student.id ||

              typeof recipient?.name !==
                'string' ||

              recipient.name.trim().length === 0 ||

              participation?.registrationId !==
                certificate.registrationId ||

              participation?.generation !==
                certificate.generation ||

              snapshot.attendance?.id !==
                certificate.attendanceId ||

              (
                participation?.type !==
                  'ATTENDEE' &&

                participation?.type !==
                  'ORGANIZER'
              )
            ) {
              throw new ConflictException({
                code: 'CERTIFICATE_SNAPSHOT_INVALID',

                message:
                  'The certificate information is unavailable.',
              });
            }

            return {
              id: certificate.id,

              certificateNumber:
                certificate.certificateNumber,

              recipientName:
                recipient.name,

              participationType:
                participation.type,

              issuedAt:
                certificate.issuedAt.toISOString(),
            };
          },
        );

        const canIssue =
  access === 'PRIMARY_ADMIN' &&

  attendanceEnabled &&

  concluded &&

  event.attendanceFinalizedAt !== null &&

  event.certificatesIssuedAt === null &&

  issuedCount === 0;

        const state =
          event.certificatesIssuedAt
            ? 'ISSUED'
            : !attendanceEnabled
              ? 'NOT_APPLICABLE'
              : event.attendanceFinalizedAt
                ? 'FINALIZED'
                : 'NOT_FINALIZED';

        return {
          eventId: event.id,

          eventTitle: event.title,

          access,

          state,

          canIssue,

          concluded,

          attendanceFinalizedAt:
            event.attendanceFinalizedAt,

          certificatesIssuedAt:
            event.certificatesIssuedAt,

          summary: {
            eligibleCount,

            issuedCount,
          },

          items,

          pagination: {
            page,
            limit,

            total: issuedCount,

            totalPages:
              Math.ceil(issuedCount / limit),
          },
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.ReadCommitted,
      },
    ),
  );
}

  async issueCertificates(
    eventId: string,
    accountId: string,
  ) {
    return withEventTransactionRetry(() =>
      this.prisma.$transaction(
        async tx => {
          await lockEventWithClubs(tx, eventId);

          const event = await tx.event.findUnique({
            where: {
              id: eventId,
            },

            include: {
              club: {
                select: {
                  id: true,
                  name: true,
                },
              },

              collaborators: {
                select: {
                  clubId: true,
                  status: true,
                  acceptedRevision: true,

                  club: {
                    select: {
                      id: true,
                      name: true,
                    },
                  },
                },
              },
            },
          });

          if (!event) {
            throw new NotFoundException(
              'Event not found.',
            );
          }

          await this.attendanceAccess
            .assertCanIssueCertificates(
              tx,
              event,
              accountId,
            );

          if (!isAttendanceEnabled(event)) {
            throw new ConflictException({
              code: 'CERTIFICATES_NOT_AVAILABLE',

              message:
                'Certificates are not available for this event.',
            });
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
                'The event has not concluded.',
            });
          }

          if (!event.attendanceFinalizedAt) {
            throw new ConflictException({
              code: 'ATTENDANCE_NOT_FINALIZED',

              message:
                'Attendance must be finalized before issuing certificates.',
            });
          }

          if (event.certificatesIssuedAt) {
            const issuedCount =
              await tx.certificate.count({
                where: {
                  registration: {
                    eventId,
                  },
                },
              });

            return {
              eventId,

              issuedAt:
                event.certificatesIssuedAt,

              issuedByAccountId:
                event.certificatesIssuedByAccountId,

              issuedCount,

              alreadyIssued: true,
            };
          }

          const snapshot =
            parseAttendanceFinalizationSnapshot(
              event.attendanceFinalizationSnapshot,
              event.revision,
              event.attendanceFinalizedAt,
            );


          const existingCount =
            await tx.certificate.count({
              where: {
                registration: {
                  eventId,
                },
              },
            });

          if (existingCount !== 0) {
            throw new ConflictException({
              code: 'CERTIFICATE_BATCH_INCONSISTENT',

              message:
                'Existing certificates do not match the batch issuance state.',
            });
          }

          const registrations =
            await tx.eventRegistration.findMany({
              where: {
                eventId,

                id: {
  in: snapshot.participants.map(
    participant =>
      participant.registrationId,
  ),
},
              },

              include: {
                account: {
                  select: {
                    id: true,

                    universityStudent: {
                      select: {
                        id: true,
                        fullName: true,
                      },
                    },
                  },
                },

                attendanceRecords: true,
              },
            });

          const registrationsById = new Map(
            registrations.map(
              registration => [
                registration.id,
                registration,
              ],
            ),
          );

          const collaboratingClubs =
            event.collaborators
              .filter(
                collaborator =>
                  collaborator.status === 'ACCEPTED' &&
                  collaborator.acceptedRevision ===
                    event.revision,
              )
              .map(collaborator => collaborator.club)
              .sort((a, b) =>
                a.id.localeCompare(b.id),
              );

          const certificates:
            Prisma.CertificateCreateManyInput[] = [];

        for (const participant of snapshot.participants) {
  const registration =
    registrationsById.get(
      participant.registrationId,
    );

  if (!registration) {
    this.inconsistentAttendance();
  }

  const attendance =
    registration.attendanceRecords.find(
      record =>
        record.generation === participant.generation,
    );

  if (participant.attendanceId === null) {
    if (
      participant.status !== 'ABSENT' ||
      attendance
    ) {
      this.inconsistentAttendance();
    }

    continue;
  }

  const expectedStatus =
    participant.status === 'PRESENT'
      ? AttendanceStatus.PRESENT
      : AttendanceStatus.NOT_RECORDED;

  if (
    !attendance ||

    attendance.id !==
      participant.attendanceId ||

    attendance.registrationId !==
      participant.registrationId ||

    attendance.generation !==
      participant.generation ||

    attendance.eventRevision !==
      participant.eventRevision ||

    attendance.participationType !==
      participant.participationType ||

    attendance.status !==
      expectedStatus ||

    attendance.markedAt >
      event.attendanceFinalizedAt ||

    !isAttendanceMethodAllowed(
      event,
      attendance.method,
    )
  ) {
    this.inconsistentAttendance();
  }

  if (participant.status === 'ABSENT') {
    continue;
  }

  const recipient =
    registration.account.universityStudent;

  if (!recipient) {
    this.inconsistentAttendance();
  }

            const certificateNumber =
              `CH-${randomUUID()}`;

            const certificateSnapshot =
              buildCertificateSnapshot({
                certificateNumber,

                recipientAccountId:
                  registration.account.id,

                recipientStudentId:
                  recipient.id,

                recipientName:
                  recipient.fullName,

                eventId: event.id,

                eventTitle: event.title,

                eventCategory: event.category,

                eventRevision:
                  participant.eventRevision,

                startsAt: event.startsAt,

                endsAt: event.endsAt,

                startDate: event.startDate,

                endDate: event.endDate,

                participationType:
                  participant.participationType,

                registrationId:
                  participant.registrationId,

                generation:
                  participant.generation,

                attendanceId:
                  attendance.id,

                attendanceMarkedAt:
                  attendance.markedAt,

                primaryClub: event.club,

                collaboratingClubs,

                issuedAt: now,

                templateVersion:
                  this.templateVersion,
              });

            certificates.push({
              registrationId:
                participant.registrationId,

              generation:
                participant.generation,

              attendanceId:
                attendance.id,

              certificateNumber,

              issuedByAccountId:
                accountId,

              issuedAt: now,

              snapshot: certificateSnapshot,

              templateVersion:
                this.templateVersion,
            });
          }

          if (certificates.length > 0) {
            await tx.certificate.createMany({
              data: certificates,
            });
          }

          await tx.event.update({
            where: {
              id: eventId,
            },

            data: {
              certificatesIssuedAt: now,

              certificatesIssuedByAccountId:
                accountId,
            },
          });

          return {
            eventId,

            issuedAt: now,

            issuedByAccountId: accountId,

            issuedCount: certificates.length,

            alreadyIssued: false,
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