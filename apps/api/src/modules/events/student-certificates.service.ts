import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import type {
  StudentCvCertificateSource,
  StudentCvSourceWarning,
} from '../student-cv/student-cv.types';

import {
  isStudentCvEvidenceError,
  addStudentCvEvidenceWarning,
} from '../student-cv/student-cv-evidence';

import {
  StudentEventActivityService,
} from './student-event-activity.service';
import {
  EventCategory,
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  StudentCertificatesQueryDto,
} from './dto/student-certificates-query.dto';

import {
  CertificatePdfService,
} from './certificate-pdf.service';

import {
  normalizeCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

import type {
  EventCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

const certificateSelect = {
  id: true,
  registrationId: true,
  generation: true,
  attendanceId: true,
  certificateNumber: true,
  issuedAt: true,
  snapshot: true,
  templateVersion: true,

 registration: {
  select: {
    eventId: true,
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
} satisfies Prisma.CertificateSelect;

type CertificateRecord =
  Prisma.CertificateGetPayload<{
    select: typeof certificateSelect;
  }>;

@Injectable()
export class StudentCertificatesService {
constructor(
  private readonly prisma: PrismaService,

  private readonly certificatePdf:
    CertificatePdfService,

  private readonly eventActivity:
    StudentEventActivityService,
) {}

  private invalidSnapshot(): never {
    throw new InternalServerErrorException({
      code: 'CERTIFICATE_SNAPSHOT_INVALID',

      message:
        'The certificate information is unavailable.',
    });
  }

  private requireObject(
    value: unknown,
  ): Record<string, unknown> {
    if (
      typeof value !== 'object' ||
      value === null ||
      Array.isArray(value)
    ) {
      this.invalidSnapshot();
    }

    return value as Record<string, unknown>;
  }

  private requireString(
    value: unknown,
  ): string {
    if (
      typeof value !== 'string' ||
      value.trim().length === 0
    ) {
      this.invalidSnapshot();
    }

    return value;
  }

  private nullableString(
    value: unknown,
  ): string | null {
    if (value === null) {
      return null;
    }

    return this.requireString(value);
  }

  private requireDateTime(
    value: unknown,
  ): string {
    const date = this.requireString(value);

    if (
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString() !== date
    ) {
      this.invalidSnapshot();
    }

    return date;
  }

  private nullableDateTime(
    value: unknown,
  ): string | null {
    return value === null
      ? null
      : this.requireDateTime(value);
  }

  private nullableCalendarDate(
    value: unknown,
  ): string | null {
    if (value === null) {
      return null;
    }

    const date = this.requireString(value);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      this.invalidSnapshot();
    }

    const parsed =
      new Date(`${date}T00:00:00.000Z`);

    if (
      !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date
    ) {
      this.invalidSnapshot();
    }

    return date;
  }

  private toCertificateDetail(
    certificate: CertificateRecord,
  ) {
    const snapshot =
      this.requireObject(certificate.snapshot);

    const recipient =
      this.requireObject(snapshot.recipient);

    const event =
      this.requireObject(snapshot.event);

    const participation =
      this.requireObject(snapshot.participation);

    const attendance =
      this.requireObject(snapshot.attendance);

    const primaryClub =
      this.requireObject(snapshot.primaryClub);

    if (
  (
    snapshot.version !== 1 &&
    snapshot.version !== 2
  ) ||

      snapshot.certificateNumber !==
        certificate.certificateNumber ||

      snapshot.templateVersion !==
        certificate.templateVersion ||

      snapshot.issuedAt !==
        certificate.issuedAt.toISOString() ||

     recipient.accountId !==
  certificate.registration.accountId ||

!certificate.registration.account.universityStudent ||

recipient.studentId !==
  certificate.registration.account.universityStudent.id ||

event.id !==
  certificate.registration.eventId ||

      participation.registrationId !==
        certificate.registrationId ||

      participation.generation !==
        certificate.generation ||

      attendance.id !==
        certificate.attendanceId
    ) {
      this.invalidSnapshot();
    }

   const participationType = participation.type;

if (
  participationType !== 'ATTENDEE' &&
  participationType !== 'ORGANIZER'
) {
  this.invalidSnapshot();
}

const validatedParticipationType:
  'ATTENDEE' | 'ORGANIZER' = participationType;


  let certificateConfiguration:
  EventCertificateConfiguration | undefined;

if (snapshot.version === 2) {
  try {
    certificateConfiguration =
      normalizeCertificateConfiguration(
        snapshot.certificateConfiguration,
      );
  } catch {
    this.invalidSnapshot();
  }
}

    if (
      !Array.isArray(
        snapshot.collaboratingClubs,
      )
    ) {
      this.invalidSnapshot();
    }

    const collaboratingClubs =
      snapshot.collaboratingClubs.map(
        value => {
          const club =
            this.requireObject(value);

          return {
            id: this.requireString(club.id),

            name:
              this.requireString(club.name),
          };
        },
      );

    return {
      id: certificate.id,

      certificateNumber:
        certificate.certificateNumber,

      recipientName:
        this.requireString(recipient.name),

      event: {
        id: this.requireString(event.id),

        title:
          this.requireString(event.title),

        category:
          this.requireString(event.category),

        startsAt:
          this.requireDateTime(event.startsAt),

        endsAt:
          this.nullableDateTime(event.endsAt),

        startDate:
          this.nullableCalendarDate(event.startDate),

        endDate:
          this.nullableCalendarDate(event.endDate),
      },

      participationType: validatedParticipationType,

      primaryClub: {
        id:
          this.requireString(primaryClub.id),

        name:
          this.requireString(primaryClub.name),
      },

      collaboratingClubs,

      issuedAt:
        certificate.issuedAt.toISOString(),

      templateVersion:
        certificate.templateVersion,

        ...(certificateConfiguration === undefined
  ? {}
  : {
      certificateConfiguration,
    }),
    };
  }

async getOwnVerifiedCertificateSources(
  accountId: string,
  warnings: StudentCvSourceWarning[] = [],
  transaction?: Prisma.TransactionClient,
): Promise<StudentCvCertificateSource[]> {
  const load = async (
    tx: Prisma.TransactionClient,
  ): Promise<StudentCvCertificateSource[]> => {
      const account = await tx.account.findUnique({
        where: {
          id: accountId,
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
        throw new ForbiddenException(
          'An active student account is required.',
        );
      }

      const certificates =
        await tx.certificate.findMany({
          where: {
            registration: {
              accountId,
            },
          },

          select: certificateSelect,

          orderBy: [
            { issuedAt: 'desc' },
            { id: 'desc' },
          ],
        });

      const sources: StudentCvCertificateSource[] = [];

      for (const certificate of certificates) {
        try {
          const detail =
            this.toCertificateDetail(certificate);

          await this.eventActivity
            .validateOwnCvCertificateEvidence(
              tx,
              accountId,
              account.universityStudentId,
              certificate.registrationId,
              certificate.id,
            );

         sources.push({
            sourceId: detail.id,
            registrationId: certificate.registrationId,
            kind: 'CERTIFICATE',
           eventTitle: detail.event.title,
            eventCategory: detail.event.category as EventCategory,
            clubName: detail.primaryClub.name,
            participationType:
              detail.participationType,
            issuedAt: detail.issuedAt,
          });
        } catch (error) {
          if (!isStudentCvEvidenceError(error)) {
            throw error;
          }

          addStudentCvEvidenceWarning(
            warnings,
            'CERTIFICATE',
          );
        }
      }

         return sources;
  };

  if (transaction) {
    return load(transaction);
  }

  return this.prisma.$transaction(
    load,
    {
      isolationLevel:
        Prisma.TransactionIsolationLevel.RepeatableRead,
    },
  );
}
  async listOwnCertificates(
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

    const where: Prisma.CertificateWhereInput = {
      registration: {
        accountId,
      },
    };

    const [certificates, total] =
      await this.prisma.$transaction(
        [
          this.prisma.certificate.findMany({
            where,

            select: certificateSelect,

            orderBy: [
              { issuedAt: 'desc' },
              { id: 'desc' },
            ],

            skip,

            take: limit,
          }),

          this.prisma.certificate.count({
            where,
          }),
        ],

        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.RepeatableRead,
        },
      );

   const details = certificates.map(
  certificate =>
    this.toCertificateDetail(certificate),
);

const templateVersions = [
  ...new Set(
    details.map(
      detail => detail.templateVersion,
    ),
  ),
];

const availabilityByVersion =
  new Map<string, boolean>();

for (const templateVersion of templateVersions) {
  const available =
    await this.certificatePdf.isDocumentAvailable(
      templateVersion,
    );

  availabilityByVersion.set(
    templateVersion,
    available,
  );
}

const items = details.map(detail => ({
  id: detail.id,

  certificateNumber:
    detail.certificateNumber,

  event: detail.event,

  participationType:
    detail.participationType,

  primaryClub: detail.primaryClub,

  issuedAt: detail.issuedAt,

  documentAvailable:
    availabilityByVersion.get(
      detail.templateVersion,
    ) ?? false,
}));

    return {
      items,

      pagination: {
        page,
        limit,
        total,

        totalPages:
          Math.ceil(total / limit),
      },
    };
  }

private async getValidatedOwnCertificate(
  certificateId: string,
  accountId: string,
) {
  const certificate =
    await this.prisma.certificate.findFirst({
      where: {
        id: certificateId,

        registration: {
          accountId,
        },
      },

      select: certificateSelect,
    });

  if (!certificate) {
    throw new NotFoundException(
      'Certificate not found.',
    );
  }

  return this.toCertificateDetail(
    certificate,
  );
}

async getOwnCertificate(
  certificateId: string,
  accountId: string,
) {
  const detail =
    await this.getValidatedOwnCertificate(
      certificateId,
      accountId,
    );

  return {
    ...detail,

    documentAvailable:
      await this.certificatePdf.isDocumentAvailable(
        detail.templateVersion,
      ),
  };
}

async downloadOwnCertificate(
  certificateId: string,
  accountId: string,
) {
  const certificate =
    await this.getValidatedOwnCertificate(
      certificateId,
      accountId,
    );

  await this.certificatePdf.assertDocumentAvailable(
    certificate.templateVersion,
  );

  const pdf =
    await this.certificatePdf.render(
      certificate,
    );

  return {
    pdf,

    filename:
      `certificate-${certificate.id}.pdf`,
  };
}
}