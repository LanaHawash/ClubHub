import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  EventStatus,
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  lockEventWithClubs,
} from '../../shared/events/event-lock';

import {
  withEventTransactionRetry,
} from '../../shared/events/event-transaction-retry';

import {
  createDefaultCertificateConfiguration,
  normalizeCertificateConfiguration,
} from '../../shared/events/event-certificate-configuration';

import {
  getParticipatingEventClubIds,
} from './event-organizer-participation.service';

import type {
  EventParticipatingClubInput,
} from './event-organizer-participation.service';

import {
  EventFinanceAccessService,
} from './event-finance-access.service';

import { isDeepStrictEqual } from 'node:util';
import { CertificateChromiumRendererService } from './certificate-chromium-renderer.service';
import { CUSTOM_CERTIFICATE_TEMPLATE_VERSION } from './certificate-html-template';
import type { CertificatePdfData } from './certificate-pdf.service';

const clubSelect = { id: true, name: true } as const;

const certificateConfigurationEventSelect = {
  id: true,

  clubId: true,

  title: true,
  category: true,
  startsAt: true,
  endsAt: true,
  startDate: true,
  endDate: true,
  club: { select: clubSelect },

  revision: true,

  status: true,

  issuesCertificate: true,

  certificateConfiguration: true,

  certificatesIssuedAt: true,

  cancelledAt: true,

  legacyHistorical: true,

  collaborators: {
    select: {
      clubId: true,

      status: true,

      acceptedRevision: true,
      club: { select: clubSelect },
    },
  },
} satisfies Prisma.EventSelect;

type CertificateConfigurationEvent =
  Prisma.EventGetPayload<{
    select:
      typeof certificateConfigurationEventSelect;
  }>;

@Injectable()
export class EventCertificateConfigurationService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly financeAccess:
      EventFinanceAccessService,

    private readonly renderer: CertificateChromiumRendererService,
  ) {}

  private async assertAdministrator(
    tx: Prisma.TransactionClient,

    event: EventParticipatingClubInput,

    accountId: string,
  ): Promise<void> {
    const participatingClubIds =
      getParticipatingEventClubIds(event);

    for (const clubId of participatingClubIds) {
      try {
        await this.financeAccess
          .assertPrimaryAdministrator(
            tx,

            clubId,

            accountId,
          );

        return;
      } catch (error) {
        if (
          !(error instanceof ForbiddenException)
        ) {
          throw error;
        }
      }
    }

    throw new ForbiddenException(
      'You are not authorized to manage certificates for this event.',
    );
  }

  private async getLockedEvent(
    tx: Prisma.TransactionClient,

    eventId: string,

    accountId: string,
  ): Promise<CertificateConfigurationEvent> {
    await lockEventWithClubs(
      tx,

      eventId,
    );

    const event = await tx.event.findUnique({
      where: {
        id: eventId,
      },

      select:
        certificateConfigurationEventSelect,
    });

    if (!event) {
      throw new NotFoundException(
        'Event not found.',
      );
    }

    await this.assertAdministrator(
      tx,

      event,

      accountId,
    );

    return event;
  }

  private assertApplicable(
    event: CertificateConfigurationEvent,
  ): void {
    if (
      !event.issuesCertificate ||

      event.legacyHistorical ||

      event.cancelledAt !== null ||

      event.status === EventStatus.CANCELLED
    ) {
      throw new ConflictException({
        code:
          'CERTIFICATE_CONFIGURATION_NOT_APPLICABLE',

        message:
          'Certificate configuration is not available for this event.',
      });
    }
  }

  private formatConfiguration(
    event: CertificateConfigurationEvent,
  ) {
    const configuration =
      normalizeCertificateConfiguration(
        event.certificateConfiguration ??
          createDefaultCertificateConfiguration(),
      );

    return {
      eventId: event.id,

      certificateConfiguration:
        configuration,

      locked:
        event.certificatesIssuedAt !== null,

      certificatesIssuedAt:
        event.certificatesIssuedAt
          ?.toISOString() ?? null,

      canEdit:
        event.certificatesIssuedAt === null,
    };
  }

  async getConfiguration(
    eventId: string,

    accountId: string,
  ) {
    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.getLockedEvent(
                tx,

                eventId,

                accountId,
              );

            this.assertApplicable(event);

            return this.formatConfiguration(
              event,
            );
          },
        ),
    );
  }

  async previewConfiguration(
    eventId: string,
    accountId: string,
    input: unknown,
    participationType: 'ATTENDEE' | 'ORGANIZER',
  ): Promise<Buffer> {
    const preview = await withEventTransactionRetry(() =>
      this.prisma.$transaction(async (tx): Promise<CertificatePdfData> => {
        const event = await this.getLockedEvent(tx, eventId, accountId);
        this.assertApplicable(event);

        const configuration = normalizeCertificateConfiguration(input);
        if (
          event.certificatesIssuedAt !== null &&
          !isDeepStrictEqual(
            configuration,
            this.formatConfiguration(event).certificateConfiguration,
          )
        ) {
          throw new ConflictException({
            code: 'CERTIFICATE_CONFIGURATION_LOCKED',
            message: 'Certificate configuration cannot be modified after issuance.',
          });
        }

        if (!event.startsAt) {
          throw new ConflictException({
            code: 'CERTIFICATE_PREVIEW_SCHEDULE_UNAVAILABLE',
            message: 'An event start time is required for certificate preview.',
          });
        }

        return {
          id: 'preview',
          recipientName: 'Sample Student',
          certificateNumber: 'PREVIEW — NOT VALID',
          participationType,
          templateVersion: CUSTOM_CERTIFICATE_TEMPLATE_VERSION,
          certificateConfiguration: configuration,
          issuedAt: new Date().toISOString(),
          event: {
            title: event.title,
            startsAt: event.startsAt.toISOString(),
            endsAt: event.endsAt?.toISOString() ?? null,
            startDate: event.startDate?.toISOString().slice(0, 10) ?? null,
            endDate: event.endDate?.toISOString().slice(0, 10) ?? null,
          },
          primaryClub: event.club,
          collaboratingClubs: event.collaborators
            .filter(c => c.status === 'ACCEPTED' && c.acceptedRevision === event.revision)
            .map(c => c.club)
            .sort((a, b) => a.id.localeCompare(b.id)),
        };
      }),
    );

    // Never hold event or club locks during browser work.
    return this.renderer.render(preview);
  }

  async updateConfiguration(
    eventId: string,

    accountId: string,

    input: unknown,
  ) {
    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.getLockedEvent(
                tx,

                eventId,

                accountId,
              );

            this.assertApplicable(event);

            if (
              event.certificatesIssuedAt !== null
            ) {
              throw new ConflictException({
                code:
                  'CERTIFICATE_CONFIGURATION_LOCKED',

                message:
                  'Certificate configuration cannot be modified after issuance.',
              });
            }

            const configuration =
              normalizeCertificateConfiguration(
                input,
              );

            const updated =
              await tx.event.update({
                where: {
                  id: eventId,
                },

                data: {
                  certificateConfiguration: {
                    ...configuration,
                  },
                },

                select:
                  certificateConfigurationEventSelect,
              });

            return this.formatConfiguration(
              updated,
            );
          },
        ),
    );
  }
}