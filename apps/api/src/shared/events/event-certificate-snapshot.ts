import {
  EventParticipationType,
  Prisma,
} from '../../generated/prisma/client';

import type {
  EventCertificateConfiguration,
} from './event-certificate-configuration';

export interface CertificateSnapshotInput {
  certificateNumber: string;

  recipientAccountId: string;
  recipientStudentId: string;
  recipientName: string;

  eventId: string;
  eventTitle: string;
  eventCategory: string;
  eventRevision: number;

  startsAt: Date;
  endsAt: Date | null;
  startDate: Date | null;
  endDate: Date | null;

  participationType: EventParticipationType;

  registrationId: string;
  generation: number;
  attendanceId: string;
  attendanceMarkedAt: Date;

  primaryClub: {
    id: string;
    name: string;
  };

  collaboratingClubs: Array<{
    id: string;
    name: string;
  }>;

 issuedAt: Date;

templateVersion: string;

certificateConfiguration?:
  EventCertificateConfiguration;
}

export function buildCertificateSnapshot(
  input: CertificateSnapshotInput,
): Prisma.InputJsonObject {
 return {
  version:
    input.certificateConfiguration === undefined
      ? 1
      : 2,

    certificateNumber: input.certificateNumber,

    recipient: {
      accountId: input.recipientAccountId,
      studentId: input.recipientStudentId,
      name: input.recipientName,
    },

    event: {
      id: input.eventId,
      title: input.eventTitle,
      category: input.eventCategory,
      revision: input.eventRevision,

      startsAt: input.startsAt.toISOString(),

      endsAt:
        input.endsAt?.toISOString() ?? null,

      startDate:
        input.startDate?.toISOString().slice(0, 10)
        ?? null,

      endDate:
        input.endDate?.toISOString().slice(0, 10)
        ?? null,
    },

    participation: {
      type: input.participationType,
      registrationId: input.registrationId,
      generation: input.generation,
    },

    attendance: {
      id: input.attendanceId,

      markedAt:
        input.attendanceMarkedAt.toISOString(),
    },

    primaryClub: {
      id: input.primaryClub.id,
      name: input.primaryClub.name,
    },

    collaboratingClubs:
      input.collaboratingClubs.map(club => ({
        id: club.id,
        name: club.name,
      })),

    issuedAt: input.issuedAt.toISOString(),

    templateVersion: input.templateVersion,

    ...(input.certificateConfiguration === undefined
  ? {}
  : {
      certificateConfiguration: {
        ...input.certificateConfiguration,
      },
    }),
  };
}