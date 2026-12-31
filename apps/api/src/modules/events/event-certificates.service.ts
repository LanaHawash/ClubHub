import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { randomUUID } from 'node:crypto';

import { persistIndividualNotifications } from '../../shared/notifications/notification-persistence';
import { eventNotificationRegistrationTarget } from '../../shared/events/event-notification-targets';

import { isDeepStrictEqual } from 'node:util';

import type {
  EventCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

import {
  CertificatePdfService,
  type CertificatePdfData,
} from './certificate-pdf.service';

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
  createDefaultCertificateConfiguration,
  normalizeCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

import {
  getParticipatingEventClubIds,
} from './event-organizer-participation.service';

import {
  StudentCertificatesQueryDto,
} from './dto/student-certificates-query.dto';

import {
  BadRequestException,
} from '@nestjs/common';
import {
  CUSTOM_CERTIFICATE_TEMPLATE_VERSION,
} from './certificate-html-template';

export interface CertificateIssuanceResult {
  eventId: string;
  issuedAt: Date;
  issuedByAccountId: string | null;
  issuedCount: number;
  alreadyIssued: boolean;
}

type PreparedCertificateIssuance =
  | {
      kind: 'already-issued';
      result: CertificateIssuanceResult;
    }
  | {
      kind: 'prepared';

      eventId: string;
      accountId: string;
      issuedAt: Date;

      certificateConfiguration:
        EventCertificateConfiguration;

      certificates:
        Prisma.CertificateCreateManyInput[];

      documents: CertificatePdfData[];

      authoritativeInputs: unknown;
    };

@Injectable()
export class EventCertificatesService {
 private readonly templateVersion =
  CUSTOM_CERTIFICATE_TEMPLATE_VERSION;

constructor(
  private readonly prisma: PrismaService,

  private readonly attendanceAccess:
    EventAttendanceAccessService,

  private readonly roster:
    EventRosterService,

  private readonly certificatePdf:
    CertificatePdfService,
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

  (
    snapshot.version !== 1 &&
    snapshot.version !== 2
  ) ||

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

            if (snapshot.version === 2) {
  try {
    normalizeCertificateConfiguration(
      (
        snapshot as unknown as
          Record<string, unknown>
      ).certificateConfiguration,
    );
  } catch {
    throw new ConflictException({
      code: 'CERTIFICATE_SNAPSHOT_INVALID',

      message:
        'The certificate information is unavailable.',
    });
  }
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

 private async prepareIssuanceLocked(
  tx: Prisma.TransactionClient,
  eventId: string,
  accountId: string,
): Promise<PreparedCertificateIssuance> {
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
            );///////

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
  kind: 'already-issued',

  result: {
    eventId,

    issuedAt:
      event.certificatesIssuedAt,

    issuedByAccountId:
      event.certificatesIssuedByAccountId,

    issuedCount,

    alreadyIssued: true,
  },
};
          }

          const certificateConfiguration =
  normalizeCertificateConfiguration(
    event.certificateConfiguration ??
      createDefaultCertificateConfiguration(),
  );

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

            const certificateDocuments: CertificatePdfData[] = [];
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

           const certificateId = randomUUID();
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

certificateConfiguration,
              });

           certificates.push({
  id: certificateId,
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
          certificateDocuments.push({
  id: certificateId,

  certificateNumber,

  recipientName:
    recipient.fullName,

  participationType:
    participant.participationType,

  event: {
    title: event.title,

    startsAt:
      event.startsAt.toISOString(),

    endsAt:
      event.endsAt?.toISOString() ?? null,

    startDate:
      event.startDate
        ?.toISOString()
        .slice(0, 10) ?? null,

    endDate:
      event.endDate
        ?.toISOString()
        .slice(0, 10) ?? null,
  },

  primaryClub: {
    id: event.club.id,

    name: event.club.name,
  },

  collaboratingClubs:
    collaboratingClubs.map(club => ({
      id: club.id,

      name: club.name,
    })),

  issuedAt:
    now.toISOString(),

  templateVersion:
    this.templateVersion,

  certificateConfiguration,
});

          }


return {
  kind: 'prepared',

  eventId,

  accountId,

  issuedAt: now,

  certificateConfiguration,

  certificates,

  documents: certificateDocuments,

  authoritativeInputs: {
    eventId: event.id,

    revision: event.revision,

    status: event.status,

    issuesCertificate:
      event.issuesCertificate,

    cancelledAt:
      event.cancelledAt,

    legacyHistorical:
      event.legacyHistorical,

    registrationOpen:
      event.registrationOpen,

    title: event.title,

    category: event.category,

    startsAt: event.startsAt,

    endsAt: event.endsAt,

    startDate: event.startDate,

    endDate: event.endDate,

    conclusion,

    attendanceFinalizedAt:
      event.attendanceFinalizedAt,

    attendanceFinalizationSnapshot:
      snapshot,

    certificateConfiguration,

    templateVersion:
      this.templateVersion,

    primaryClub: event.club,

    collaboratingClubs,

    registrations: registrations
      .map(registration => ({
        id: registration.id,

        account: registration.account,

        attendanceRecords:
          [...registration.attendanceRecords]
            .sort((a, b) =>
              a.id.localeCompare(b.id),
            ),
      }))
      .sort((a, b) =>
        a.id.localeCompare(b.id),
      ),
  },
};
}

private async validatePreparedDocuments(
  documents: CertificatePdfData[],
): Promise<void> {
  if (documents.length === 0) {
    await this.certificatePdf.assertDocumentAvailable(
      this.templateVersion,
    );

    return;
  }

  for (const document of documents) {
    await this.certificatePdf.render(document);
  }
}

async issueCertificates(
  eventId: string,
  accountId: string,
): Promise<CertificateIssuanceResult> {
  const transactionOptions = {
    isolationLevel:
      Prisma.TransactionIsolationLevel.ReadCommitted,
  };

  const prepared =
    await withEventTransactionRetry(() =>
      this.prisma.$transaction(
        tx =>
          this.prepareIssuanceLocked(
            tx,
            eventId,
            accountId,
          ),
        transactionOptions,
      ),
    );

  if (prepared.kind === 'already-issued') {
    return prepared.result;
  }

  // Render outside the database transaction.
  await this.validatePreparedDocuments(
    prepared.documents,
  );

  // Reacquire locks and verify that the authoritative
  // certificate information has not changed.
  return withEventTransactionRetry(() =>
    this.prisma.$transaction(
      async tx => {
        const current =
          await this.prepareIssuanceLocked(
            tx,
            eventId,
            accountId,
          );

        if (current.kind === 'already-issued') {
          return current.result;
        }

        if (
          !isDeepStrictEqual(
            current.authoritativeInputs,
            prepared.authoritativeInputs,
          )
        ) {
          throw new ConflictException({
            code: 'CERTIFICATE_ISSUANCE_STATE_CHANGED',

            message:
              'Certificate information changed during issuance. Please retry.',
          });
        }

        if (prepared.certificates.length > 0) {
          await tx.certificate.createMany({
            data: prepared.certificates,
          });
        }

        await tx.event.update({
          where: {
            id: eventId,
          },

          data: {
            certificateConfiguration: {
              ...prepared.certificateConfiguration,
            },

            certificatesIssuedAt:
              prepared.issuedAt,

            certificatesIssuedByAccountId:
              accountId,
          },
        });

        if (prepared.certificates.length > 0) {
          const issuedRegistrations = await tx.eventRegistration.findMany({
            where: {
              eventId,
              id: { in: prepared.certificates.map(certificate => certificate.registrationId) },
            },
            select: { id: true, accountId: true },
          });

            await persistIndividualNotifications(tx, issuedRegistrations.map(registration => ({
              context: 'PERSONAL' as const,
              recipientAccountId: registration.accountId,
            category: 'CERTIFICATE',
            kind: 'EVENT_CERTIFICATE_ISSUED',
            transitionId: `certificate-issued:${registration.id}`,
            eventId,
            title: 'Your certificate is available',
            body: 'Your event certificate has been issued and is available to view.',
            targetReference: eventNotificationRegistrationTarget(registration.id),
            occurredAt: prepared.issuedAt,
          })));
        }

        return {
          eventId,

          issuedAt:
            prepared.issuedAt,

          issuedByAccountId:
            accountId,

          issuedCount:
            prepared.certificates.length,

          alreadyIssued: false,
        };
      },
      transactionOptions,
    ),
  );
}
}