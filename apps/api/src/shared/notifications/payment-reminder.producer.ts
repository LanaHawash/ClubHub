import {
  Injectable,
  Logger,
} from '@nestjs/common';

import type {
  Prisma,
} from '../../generated/prisma/client';

import type {
  PrismaService,
} from '../prisma/prisma.service';

import type {
  ReminderProducer,
  ReminderExecutionContext,
} from './reminder-producer';

import {
  REMINDER_DAY_MS,
} from './reminder-timing';

import {
  isPaymentReminderDue,
} from './payment-reminder-timing';

import {
  isMembershipPaymentReminderEligible,
  isEventPaymentReminderEligible,
  resolveEventPaymentReminderDeadline,
} from './payment-reminder-eligibility';

import {
  notifyMembershipPaymentReminder,
  notifyEventPaymentReminder,
} from './payment-reminder-notifications';

import {
  reconcileStudentClubApplications,
} from '../membership/membership-lifecycle';

import {
  lockMembershipClub,
  lockMembershipSettings,
  lockMembershipRegistrationWindow,
  lockStudentClubMembership,
  getMembershipTransactionTime,
} from '../membership/membership-lock';

import { getEventCapacity } from '../events/event-capacity';

import {
  lockEventWithClubs,
  getEventTransactionTime,
} from '../events/event-lock';

@Injectable()
export class PaymentReminderProducer
  implements ReminderProducer
{
  readonly name = 'payment-reminders';

  private readonly logger =
    new Logger(
      PaymentReminderProducer.name,
    );

  private readonly batchSize = 100;

  async processBatches(
    prisma: PrismaService,
    context: ReminderExecutionContext,
  ): Promise<void> {
    const membershipFailures =
      await this.processMembershipBatches(
        prisma,
        context,
      );

    const eventFailures =
      await this.processEventBatches(
        prisma,
        context,
      );

    const failures =
      membershipFailures + eventFailures;

    if (failures > 0) {
      throw new Error(
        `${failures} payment reminder candidates failed.`,
      );
    }
  }

  private async processMembershipBatches(
    prisma: PrismaService,
    context: ReminderExecutionContext,
  ): Promise<number> {
    const upcomingLimit = new Date(
      context.now.getTime() +
        REMINDER_DAY_MS,
    );

    let cursor: string | undefined;

    let failures = 0;

    while (true) {
      const candidates =
        await prisma.membershipApplication.findMany({
          where: {
            status: 'PENDING_PAYMENT',

            paymentDeadlineAt: {
              gt: context.now,
            },
            OR: [
              { paymentDeadlineAt: { lte: upcomingLimit } },
              { registrationWindow: { closesAt: { lte: upcomingLimit } } },
              { boardNomination: { deadlineAt: { lte: upcomingLimit } } },
            ],
          },

          select: {
            id: true,
            clubId: true,
            studentId: true,
          },

          orderBy: {
            id: 'asc',
          },

          take: this.batchSize,

          ...(cursor
            ? {
                cursor: {
                  id: cursor,
                },

                skip: 1,
              }
            : {}),
        });

      if (candidates.length === 0) {
        break;
      }

      for (const candidate of candidates) {
        try {
          await reconcileStudentClubApplications(
            prisma,
            candidate.studentId,
            candidate.clubId,
          );

          await prisma.$transaction(
            async tx => {
              await this.processMembershipApplication(
                tx,
                candidate.id,
                context,
              );
            },
          );
        } catch (error) {
          failures++;

          this.logCandidateFailure(
            'membership',
            candidate.id,
            error,
          );
        }
      }

      cursor =
        candidates[
          candidates.length - 1
        ].id;

      if (
        candidates.length <
        this.batchSize
      ) {
        break;
      }
    }

    return failures;
  }

  private async processEventBatches(
    prisma: PrismaService,
    context: ReminderExecutionContext,
  ): Promise<number> {
    const upcomingLimit = new Date(
      context.now.getTime() +
        REMINDER_DAY_MS,
    );

    let cursor: string | undefined;

    let failures = 0;

    while (true) {
      const candidates =
        await prisma.eventRegistration.findMany({
          where: {
            status: 'PENDING_PAYMENT',

            participationType: 'ATTENDEE',

            paymentDeadlineAt: {
              gt: context.now,
            },

            event: {
              status: 'PUBLISHED',

              cancelledAt: null,

              legacyHistorical: false,

              startsAt: {
                gt: context.now,
              },

              registrationDeadlineAt: {
                gt: context.now,
              },
            },

            OR: [
              {
                paymentDeadlineAt: {
                  lte: upcomingLimit,
                },
              },

              {
                event: {
                  registrationDeadlineAt: {
                    lte: upcomingLimit,
                  },
                },
              },

              {
                event: {
                  startsAt: {
                    lte: upcomingLimit,
                  },
                },
              },
            ],
          },

          select: {
            id: true,
          },

          orderBy: {
            id: 'asc',
          },

          take: this.batchSize,

          ...(cursor
            ? {
                cursor: {
                  id: cursor,
                },

                skip: 1,
              }
            : {}),
        });

      if (candidates.length === 0) {
        break;
      }

      for (const candidate of candidates) {
        try {
          await prisma.$transaction(
            async tx => {
              await this.processEventRegistration(
                tx,
                candidate.id,
                context,
              );
            },
          );
        } catch (error) {
          failures++;

          this.logCandidateFailure(
            'event',
            candidate.id,
            error,
          );
        }
      }

      cursor =
        candidates[
          candidates.length - 1
        ].id;

      if (
        candidates.length <
        this.batchSize
      ) {
        break;
      }
    }

    return failures;
  }

  private async processMembershipApplication(
    tx: Prisma.TransactionClient,
    applicationId: string,
    context: ReminderExecutionContext,
  ): Promise<void> {
    const initial =
      await tx.membershipApplication.findUnique({
        where: {
          id: applicationId,
        },

        select: {
          clubId: true,
          studentId: true,
          registrationWindowId: true,
        },
      });

    if (!initial) {
      return;
    }

    await lockMembershipClub(
      tx,
      initial.clubId,
    );

    await lockMembershipSettings(
      tx,
      initial.clubId,
    );

    if (initial.registrationWindowId) {
      await lockMembershipRegistrationWindow(
        tx,
        initial.clubId,
        initial.registrationWindowId,
      );
    }

    await lockStudentClubMembership(
      tx,
      initial.clubId,
      initial.studentId,
    );

    const now =
      await getMembershipTransactionTime(
        tx,
      );

    const application =
      await tx.membershipApplication.findUnique({
        where: {
          id: applicationId,
        },

        include: {
          club: {
            select: {
              name: true,
              status: true,
            },
          },

          registrationWindow: {
            select: {
              closesAt: true,
              closedAt: true,
              canceledAt: true,
            },
          },

          boardNomination: { select: { status: true, deadlineAt: true, clubId: true, studentId: true, boardAppointmentId: true } },
          payments: {
            select: {
              status: true,
            },
          },
        },
      });

    if (!application) {
      return;
    }

    const account =
      await tx.account.findFirst({
        where: {
          universityStudentId:
            application.studentId,

          role: 'STUDENT',

          status: 'ACTIVE',
        },

        select: {
          id: true,
        },
      });

    if (!account) {
      return;
    }

    const eligible =
      isMembershipPaymentReminderEligible({
        status: application.status,

        clubActive:
          application.club.status ===
          'ACTIVE',

        accountActive: true,

        paymentStatuses:
          application.payments.map(
            payment => payment.status,
          ),
      });

    if (!eligible) {
      return;
    }

    let deadline =
      application.paymentDeadlineAt;

    if (application.kind === 'BOARD_ONBOARDING') {
      const nomination = application.boardNomination;
      if (!nomination || nomination.status !== 'PENDING_PAYMENT' || nomination.boardAppointmentId !== null ||
          nomination.clubId !== application.clubId || nomination.studentId !== application.studentId) return;
      deadline = new Date(Math.min(deadline.getTime(), nomination.deadlineAt.getTime()));
    }

    if (
      application.kind === 'ORDINARY' &&
      application.registrationWindow
    ) {
      const window =
        application.registrationWindow;

      if (
        window.closedAt ||
        window.canceledAt
      ) {
        return;
      }

      deadline = new Date(
        Math.min(
          deadline.getTime(),
          window.closesAt.getTime(),
        ),
      );
    }

    if (
      !isPaymentReminderDue({
        now,

        activationWatermark:
          context.activationWatermark,

        openedAt:
          application.submittedAt,

        paymentDeadlineAt:
          deadline,
      })
    ) {
      return;
    }

    await notifyMembershipPaymentReminder(
      tx,
      {
        nominationId: application.kind === 'BOARD_ONBOARDING' ? application.boardNominationId ?? undefined : undefined,
        applicationId:
          application.id,

        recipientAccountId:
          account.id,

        clubName:
          application.club.name,

        deadline,

        occurredAt: now,
      },
    );
  }

  private async processEventRegistration(
    tx: Prisma.TransactionClient,
    registrationId: string,
    context: ReminderExecutionContext,
  ): Promise<void> {
    const initial =
      await tx.eventRegistration.findUnique({
        where: {
          id: registrationId,
        },

        select: {
          eventId: true,
        },
      });

    if (!initial) {
      return;
    }

    await lockEventWithClubs(
      tx,
      initial.eventId,
    );

    const now =
      await getEventTransactionTime(tx);

    const registration =
      await tx.eventRegistration.findUnique({
        where: {
          id: registrationId,
        },

        include: {
          event: true,

          account: {
            select: {
              status: true,
              role: true,
            },
          },
        },
      });

    if (!registration) {
      return;
    }

    const event = registration.event;
    const capacity = await getEventCapacity(tx, event.id, event.capacity);
    if (capacity.isFull) return;
    const unresolvedRefund = await tx.eventRefund.findFirst({
      where: { registrationId: registration.id, status: { in: ['REQUIRED', 'PROCESSING', 'FAILED'] } },
      select: { id: true },
    });
    if (unresolvedRefund) return;

    const payments =
      await tx.payment.findMany({
        where: {
          eventRegistrationId:
            registration.id,

          eventRegistrationGeneration:
            registration.generation,
        },

        select: {
          status: true,
        },
      });

    const eligible =
      isEventPaymentReminderEligible({
        status: registration.status,

        paymentStatus:
          registration.paymentStatus,

        eventAvailable:
          event.status === 'PUBLISHED' &&
          event.cancelledAt === null &&
          !event.legacyHistorical,

        accountActive:
          registration.account.status ===
            'ACTIVE' &&
          registration.account.role ===
            'STUDENT',

        attendee:
          registration.participationType ===
          'ATTENDEE',

        amountDue:
          Number(registration.amountDue),

        paymentStatuses:
          payments.map(
            payment => payment.status,
          ),
      });

    if (!eligible) {
      return;
    }

    const deadline =
      resolveEventPaymentReminderDeadline(
        registration.paymentDeadlineAt,

        event.registrationDeadlineAt,

        event.startsAt,
      );

    if (
      !deadline ||
      !isPaymentReminderDue({
        now,

        activationWatermark:
          context.activationWatermark,

        openedAt:
          registration.registeredAt,

        paymentDeadlineAt:
          deadline,
      })
    ) {
      return;
    }

    await notifyEventPaymentReminder(
      tx,
      {
        registrationId:
          registration.id,

        generation:
          registration.generation,

        eventId: event.id,

        recipientAccountId:
          registration.accountId,

        eventTitle: event.title,

        deadline,

        occurredAt: now,
      },
    );
  }

  async process(
    tx: Prisma.TransactionClient,
    context: ReminderExecutionContext,
  ): Promise<void> {
    const upcomingLimit = new Date(
      context.now.getTime() +
        REMINDER_DAY_MS,
    );

    const applications =
      await tx.membershipApplication.findMany({
        where: {
          status: 'PENDING_PAYMENT',

          paymentDeadlineAt: {
            gt: context.now,
            lte: upcomingLimit,
          },
        },

        select: {
          id: true,
        },

        orderBy: [
          {
            clubId: 'asc',
          },

          {
            studentId: 'asc',
          },

          {
            id: 'asc',
          },
        ],
      });

    for (const application of applications) {
      await this.processMembershipApplication(
        tx,
        application.id,
        context,
      );
    }

    const registrations =
      await tx.eventRegistration.findMany({
        where: {
          status: 'PENDING_PAYMENT',

          participationType: 'ATTENDEE',

          paymentDeadlineAt: {
            gt: context.now,
          },
        },

        select: {
          id: true,
        },

        orderBy: [
          {
            eventId: 'asc',
          },

          {
            id: 'asc',
          },
        ],
      });

    for (const registration of registrations) {
      await this.processEventRegistration(
        tx,
        registration.id,
        context,
      );
    }
  }

  private logCandidateFailure(
    type: string,
    id: string,
    error: unknown,
  ): void {
    this.logger.error(
      `${type} payment reminder failed for ${id}.`,

      error instanceof Error
        ? error.stack
        : String(error),
    );
  }
}