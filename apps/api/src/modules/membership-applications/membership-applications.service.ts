import {
  Injectable,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../../generated/prisma/client';

import { PrismaService } from '../../shared/prisma/prisma.service';

import { ClubsService } from '../clubs/clubs.service';
import { ClubEligibilityService } from '../clubs/club-eligibility.service';

import {
  lockMembershipClub,
  lockMembershipSettings,
  lockMembershipRegistrationWindow,
  lockStudentClubMembership,
  getMembershipTransactionTime,
} from '../../shared/membership/membership-lock';

import {
  calculateAlwaysOpenDeadline,
} from '../../shared/membership/membership-time';
import {
  cancelOrdinaryApplication,
  reconcileOrdinaryApplication,
  reconcileStudentClubApplications,
  reconcileApplicationById,
} from '../../shared/membership/membership-lifecycle';

import {
  notifyMembershipApplicationSubmitted,
} from '../../shared/notifications/membership-notifications';

@Injectable()
export class MembershipApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clubsService: ClubsService,
    private readonly eligibilityService: ClubEligibilityService,
  ) {}
async cancelCashApplication(
  accountId: string,
  applicationId: string,
) {
  const account = await this.prisma.account.findUnique({
    where: { id: accountId },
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
    throw new ForbiddenException({
      code: 'STUDENT_ACCOUNT_REQUIRED',
      message: 'An active student account is required.',
    });
  }

  const studentId = account.universityStudentId;

  const initial = await this.prisma.membershipApplication.findFirst({
    where: {
      id: applicationId,
      studentId,
    },
  });

  if (!initial) {
    throw new NotFoundException(
      'Membership application not found.',
    );
  }

  // Preserve existing automatic expiration behavior.
  await reconcileApplicationById(
    this.prisma,
    applicationId,
  );

  const result = await this.prisma.$transaction(async tx => {
    await lockMembershipClub(tx, initial.clubId);

    await lockMembershipSettings(tx, initial.clubId);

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
      studentId,
    );

    const currentAccount = await tx.account.findUnique({
      where: { id: accountId },
      select: {
        role: true,
        status: true,
        universityStudentId: true,
      },
    });

    if (
      !currentAccount ||
      currentAccount.role !== 'STUDENT' ||
      currentAccount.status !== 'ACTIVE' ||
      currentAccount.universityStudentId !== studentId
    ) {
      throw new ForbiddenException(
        'An active student account is required.',
      );
    }

    const application =
      await tx.membershipApplication.findFirst({
        where: {
          id: applicationId,
          studentId,
        },
      });

    if (!application) {
      throw new NotFoundException(
        'Membership application not found.',
      );
    }

    if (application.kind !== 'ORDINARY') {
      throw new ConflictException({
        code: 'APPLICATION_NOT_CANCELABLE',
        message:
          'Board nomination applications cannot be canceled here.',
      });
    }

    if (
      application.status === 'CANCELED' &&
      application.endReason === 'WITHDRAWN'
    ) {
      return { canceled: true };
    }

    if (application.status !== 'PENDING_PAYMENT') {
      throw new ConflictException({
        code: 'APPLICATION_NOT_CANCELABLE',
        message:
          'This application is no longer awaiting payment.',
      });
    }

    const now = await getMembershipTransactionTime(tx);

    const reconciliation =
      await reconcileOrdinaryApplication(
        tx,
        application,
        now,
      );

    if (reconciliation.status !== 'PENDING_PAYMENT') {
      return { canceled: false };
    }

    const cashPayment = await tx.payment.findFirst({
      where: {
        membershipApplicationId: application.id,
        method: 'IN_PERSON',
        provider: 'MANUAL',
        status: 'AWAITING_CASH',
      },
      select: { id: true },
    });

    if (!cashPayment) {
      throw new ConflictException({
        code: 'CASH_PAYMENT_REQUIRED',
        message:
          'Only applications awaiting in-person payment can be canceled.',
      });
    }

    const protectedPayment = await tx.payment.findFirst({
      where: {
        membershipApplicationId: application.id,
        status: {
          in: [
            'PROCESSING',
            'CONFIRMED',
            'REFUND_REQUIRED',
            'REFUNDED',
          ],
        },
      },
      select: { id: true },
    });

    if (protectedPayment) {
      throw new ConflictException({
        code: 'APPLICATION_NOT_CANCELABLE',
        message:
          'This application has a payment that cannot be canceled.',
      });
    }

    const cancellation = await cancelOrdinaryApplication(
      tx,
      application,
      now,
      'WITHDRAWN',
    );

    return {
      canceled: cancellation.status === 'CANCELED',
    };
  });

  if (!result.canceled) {
    throw new ConflictException({
      code: 'APPLICATION_NOT_CANCELABLE',
      message:
        'This application is no longer awaiting payment.',
    });
  }

  return {
    applicationId,
    status: 'CANCELED' as const,
    endReason: 'WITHDRAWN' as const,
  };
}
  async getStudentMemberships(accountId: string) {
  const account = await this.prisma.account.findUnique({
    where: {
      id: accountId,
    },

    select: {
      role: true,
      status: true,
      universityStudentId: true,
      profilePhotoUrl: true,

      universityStudent: {
        select: {
          fullName: true,
        },
      },
    },
  });

  if (
    !account ||
    account.role !== 'STUDENT' ||
    account.status !== 'ACTIVE' ||
    !account.universityStudentId ||
    !account.universityStudent
  ) {
    throw new ForbiddenException({
      code: 'STUDENT_ACCOUNT_REQUIRED',

      message: 'An active student account is required.',
    });
  }

  const studentId = account.universityStudentId;

  /*
   * Reconcile outstanding applications before
   * returning the student's dashboard information.
   */
  const pendingApplications =
    await this.prisma.membershipApplication.findMany({
      where: {
        studentId,

        status: {
          in: [
            'PENDING_PAYMENT',
            'PAYMENT_PROCESSING',
          ],
        },
      },

      select: {
        id: true,
      },
    });

  for (const application of pendingApplications) {
    await reconcileApplicationById(
      this.prisma,
      application.id,
    );
  }

  const now = new Date();

  const [memberships, applications] =
    await this.prisma.$transaction([
      this.prisma.membership.findMany({
        where: {
          studentId,
        },

        orderBy: [
          { activatedAt: 'desc' },
          { id: 'desc' },
        ],

        select: {
          id: true,
          clubId: true,
          membershipNumber: true,
          activatedAt: true,
          expiresAt: true,

          club: {
            select: {
              id: true,
              name: true,
              classification: true,
              status: true,
            },
          },
        },
      }),

      this.prisma.membershipApplication.findMany({
        where: {
          studentId,
        },

        orderBy: [
          { submittedAt: 'desc' },
          { id: 'desc' },
        ],

        select: {
          id: true,
          clubId: true,
          kind: true,
          status: true,
          feeType: true,
          quotedAmount: true,
          currency: true,
          submittedAt: true,
          paymentDeadlineAt: true,
          processingGraceEndsAt: true,
          paidAt: true,
          endReason: true,

          club: {
            select: {
              id: true,
              name: true,
              classification: true,
              status: true,
            },
          },

          payments: {
            orderBy: [
              { createdAt: 'desc' },
              { id: 'desc' },
            ],

            select: {
              id: true,
              method: true,
              status: true,
              amount: true,
              currency: true,
              confirmedAt: true,

              attempts: {
                orderBy: [
                  { initiatedAt: 'desc' },
                  { id: 'desc' },
                ],


                select: {
                  id: true,
                  status: true,
                },
              },
            },
          },
        },
      }),
    ]);

  const membershipItems = memberships.map(
    membership => ({
      ...membership,

      status:
        membership.expiresAt <= now
          ? 'EXPIRED' as const
          : membership.activatedAt > now
            ? 'UPCOMING' as const
            : 'ACTIVE' as const,
    }),
  );

  const applicationItems = applications.map(
    application => {
      const {
        payments,
        ...details
      } = application;

      const payment =
        payments.find(
          item => item.status === 'CONFIRMED',
        ) ??
        payments.find(
          item =>
            item.status === 'PROCESSING' ||
            item.status === 'AWAITING_CASH',
        ) ??
        payments[0] ??
        null;

      return {
        ...details,

        quotedAmount:
          details.quotedAmount.toFixed(2),

        paymentHistory: payments.map(item => ({
          id: item.id, method: item.method, status: item.status,
          amount: item.amount.toFixed(2), currency: item.currency,
          confirmedAt: item.confirmedAt, attempts: item.attempts,
        })),

        payment: payment
          ? {
              id: payment.id,
              method: payment.method,
              status: payment.status,
              amount: payment.amount.toFixed(2),
              currency: payment.currency,
              confirmedAt: payment.confirmedAt,

              latestAttempt:
                payment.attempts[0] ?? null,
            }
          : null,
      };
    },
  );

  const activeMemberships =
    membershipItems.filter(
      membership => membership.status === 'ACTIVE',
    ).length;

  const pendingApplicationsCount =
    applicationItems.filter(
      application =>
        application.status === 'PENDING_PAYMENT' ||
        application.status === 'PAYMENT_PROCESSING',
    ).length;

  return {
    checkedAt: now,

    student: {
      fullName:
        account.universityStudent.fullName,

      profilePhotoUrl:
        account.profilePhotoUrl,
    },

    memberships: membershipItems,

    applications: applicationItems,

    stats: {
      activeMemberships,

      pendingApplications:
        pendingApplicationsCount,
    },
  };
}
  async getApplicationStatus(
    accountId: string,
    applicationId: string,
  ) {
  const account =
    await this.prisma.account.findUnique({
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
    throw new ForbiddenException({
      code: 'STUDENT_ACCOUNT_REQUIRED',

      message:
        'An active student account is required.',
    });
  }

  const studentId =
    account.universityStudentId;

  /*
   * Check ownership before performing
   * any lifecycle reconciliation.
   */
  const existing =
    await this.prisma.membershipApplication.findFirst({
      where: {
        id: applicationId,
        studentId,
      },

      select: {
        id: true,
      },
    });

  if (!existing) {
    throw new NotFoundException(
      'Membership application not found.',
    );
  }

  await reconcileApplicationById(
    this.prisma,
    applicationId,
  );

  const application =
    await this.prisma.membershipApplication.findFirst({
      where: {
        id: applicationId,
        studentId,
      },

      include: {
        club: {
          select: {
            id: true,
            name: true,
          },
        },

        membership: {
          select: {
            id: true,
            membershipNumber: true,
            activatedAt: true,
            expiresAt: true,
          },
        },

        boardNomination: {
          select: {
            id: true,
            position: true,
            status: true,
            deadlineAt: true,
            qualifiedAt: true,
            boardAppointmentId: true,
          },
        },

        payments: {
          orderBy: [
            { createdAt: 'desc' },
            { id: 'desc' },
          ],

          include: {
            attempts: {
              orderBy: [
                { initiatedAt: 'desc' },
                { id: 'desc' },
              ],

            },
          },
        },
      },
    });

  if (!application) {
    throw new NotFoundException(
      'Membership application not found.',
    );
  }

  /*
   * A confirmed payment takes precedence.
   * Otherwise prefer the currently live payment.
   */
  const payment =
    application.payments.find(
      item => item.status === 'CONFIRMED',
    ) ??
    application.payments.find(
      item =>
        item.status === 'PROCESSING' ||
        item.status === 'AWAITING_CASH',
    ) ??
    application.payments[0] ??
    null;

  const attempt =
    payment?.attempts[0] ?? null;

  const now = new Date();

  const canRetry =
    application.status === 'PENDING_PAYMENT' &&
    now < application.paymentDeadlineAt &&
    payment?.status === 'FAILED' &&
    attempt?.status === 'FAILED';

  return {
    checkedAt: now,

    application: {
      id: application.id,

      kind: application.kind,

      status: application.status,

      feeType: application.feeType,

      quotedAmount:
        application.quotedAmount.toFixed(2),

      currency: application.currency,

      submittedAt: application.submittedAt,

      paymentDeadlineAt:
        application.paymentDeadlineAt,

      processingGraceEndsAt:
        application.processingGraceEndsAt,

      paidAt: application.paidAt,

      endReason: application.endReason,
    },

    club: application.club,

    payment: payment
      ? {
          id: payment.id,

          method: payment.method,

          provider: payment.provider,

          status: payment.status,

          amount: payment.amount.toFixed(2),

          currency: payment.currency,

          confirmedAt: payment.confirmedAt,
        }
      : null,

    attempt: attempt
      ? {
          id: attempt.id,

          status: attempt.status,

          initiatedAt: attempt.initiatedAt,

          nominalDeadlineAt:
            attempt.nominalDeadlineAt,

          processingGraceEndsAt:
            attempt.processingGraceEndsAt,
        }
      : null,

    paymentHistory: application.payments.map(item => ({
      id: item.id, method: item.method, status: item.status,
      amount: item.amount.toFixed(2), currency: item.currency,
      confirmedAt: item.confirmedAt,
      attempts: item.attempts.map(attempt => ({
        id: attempt.id, status: attempt.status,
        initiatedAt: attempt.initiatedAt, resolvedAt: attempt.resolvedAt,
      })),
    })),

    membership: application.membership,

    nomination: application.boardNomination,

    canRetry,
  };
}
  async createOrdinaryApplication(
    accountId: string,
    clubId: string,
  ) {
    const initialAccount = await this.prisma.account.findUnique({
      where: { id: accountId },
      select: {
        role: true,
        status: true,
        universityStudentId: true,
      },
    });

    if (
      !initialAccount ||
      initialAccount.role !== 'STUDENT' ||
      initialAccount.status !== 'ACTIVE' ||
      !initialAccount.universityStudentId
    ) {
      throw new ForbiddenException({
        code: 'STUDENT_ACCOUNT_REQUIRED',
        message: 'An active student account is required.',
      });
    }

    /*
     * Reuse the existing Sprint 5 availability resolver.
     * It can activate the immutable fee snapshot of an
     * open registration window when necessary.
     *
     * Do this before opening our transaction because
     * the existing resolver manages its own transactions.
     */
await this.clubsService.getMembershipAvailability(clubId);

/*
 * Reconcile expired ordinary applications and board
 * nominations before acquiring transaction locks.
 */
await reconcileStudentClubApplications(
  this.prisma,
  initialAccount.universityStudentId,
  clubId,
);

try {
  return await this.prisma.$transaction(async (tx) => {
        await lockMembershipClub(tx, clubId);

        const club = await tx.club.findUnique({
          where: { id: clubId },
          select: {
            id: true,
            status: true,
          },
        });

        if (!club) {
          throw new NotFoundException('Club not found.');
        }

        if (club.status !== 'ACTIVE') {
          throw new ConflictException({
            code: 'REGISTRATION_CLOSED',
            message: 'This club is archived.',
          });
        }

        const settingsExist =
          await tx.clubMembershipSettings.findUnique({
            where: { clubId },
            select: { id: true },
          });

        if (!settingsExist) {
          throw new ConflictException({
            code: 'FEE_VERSION_UNAVAILABLE',
            message: 'Membership configuration is missing.',
          });
        }

        await lockMembershipSettings(tx, clubId);

        const settings =
          await tx.clubMembershipSettings.findUniqueOrThrow({
            where: { clubId },
          });

        const account = await tx.account.findUnique({
          where: { id: accountId },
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
          throw new ForbiddenException({
            code: 'STUDENT_ACCOUNT_REQUIRED',
            message: 'An active student account is required.',
          });
        }

        const studentId = account.universityStudentId;

let windowId: string | null = null;

        /*
         * Resolve and lock the applicable registration window.
         */
        if (settings.registrationMode === 'WINDOWED') {
          const windowCheckTime =
            await getMembershipTransactionTime(tx);

          const window =
            await tx.clubRegistrationWindow.findFirst({
              where: {
                clubId,
                canceledAt: null,
                closedAt: null,
                opensAt: { lte: windowCheckTime },
                closesAt: { gt: windowCheckTime },
              },
              orderBy: {
                opensAt: 'asc',
              },
            });

          if (!window) {
            throw new ConflictException({
              code: 'REGISTRATION_CLOSED',
              message: 'Membership registration is closed.',
            });
          }

          await lockMembershipRegistrationWindow(
            tx,
            clubId,
            window.id,
          );

          windowId = window.id;
        }

        await lockStudentClubMembership(
          tx,
          clubId,
          studentId,
        );

        /*
         * Read authoritative time after obtaining locks.
         */
        const now = await getMembershipTransactionTime(tx);

        /*
         * Reuse the existing academic eligibility rules.
         */
        const eligibility =
          await this.eligibilityService.evaluateForAccount(
            accountId,
            clubId,
            tx,
          );

        if (!eligibility.eligible) {
          throw new ForbiddenException({
            code: 'INELIGIBLE',
            message:
              'You are not eligible to join this club.',
            details: {
              reason: eligibility.reason,
            },
          });
        }

        const activeMembership =
          await tx.membership.findFirst({
            where: {
              clubId,
              studentId,
              activatedAt: { lte: now },
              expiresAt: { gt: now },
            },
            select: {
              id: true,
              expiresAt: true,
            },
          });

        if (activeMembership) {
          throw new ConflictException({
            code: 'ALREADY_ACTIVE_MEMBER',
            message:
              'You already have an active membership.',
            details: {
              membershipId: activeMembership.id,
              expiresAt: activeMembership.expiresAt,
            },
          });
        }

        let pendingApplication =
  await tx.membershipApplication.findFirst({
    where: {
      clubId,

      studentId,

      status: {
        in: [
          'PENDING_PAYMENT',
          'PAYMENT_PROCESSING',
        ],
      },
    },
  });

if (
  pendingApplication &&
  pendingApplication.kind === 'ORDINARY'
) {
  const reconciliation =
    await reconcileOrdinaryApplication(
      tx,
      pendingApplication,
      now,
    );

  if (
    reconciliation.status === 'EXPIRED' ||
    reconciliation.status === 'CANCELED'
  ) {
    pendingApplication = null;
  }
}

if (pendingApplication) {
  throw new ConflictException({
    code: 'APPLICATION_ALREADY_PENDING',

    message:
      'You already have a pending membership application.',

    details: {
      currentApplicationId:
        pendingApplication.id,

      status:
        pendingApplication.status,

      paymentDeadlineAt:
        pendingApplication.paymentDeadlineAt,

      quotedAmount:
        pendingApplication.quotedAmount.toFixed(2),

      currency:
        pendingApplication.currency,
    },
  });
}

        /*
         * Renewal pricing depends on confirmed membership
         * history, not previous unpaid applications.
         */
        const previousMembership =
          await tx.membership.findFirst({
            where: {
              clubId,
              studentId,
            },
            select: {
              id: true,
            },
          });

        const feeType = previousMembership
          ? 'RENEWAL'
          : 'FIRST_TIME';

        let feeVersionId: string;
        let paymentDeadlineAt: Date;

        /*
         * Resolve authoritative pricing and deadlines
         * within the locked transaction.
         */
        if (settings.registrationMode === 'ALWAYS_OPEN') {
          const version =
            await tx.clubMembershipFeeVersion.findFirst({
              where: {
                clubId,
                purpose: 'STANDARD',
                effectiveAt: { lte: now },
              },
              orderBy: [
                { effectiveAt: 'desc' },
                { createdAt: 'desc' },
                { id: 'desc' },
              ],
              select: {
                id: true,
              },
            });

          if (!version) {
            throw new ConflictException({
              code: 'FEE_VERSION_UNAVAILABLE',
              message:
                'An effective membership fee is unavailable.',
            });
          }

          feeVersionId = version.id;

          paymentDeadlineAt =
            calculateAlwaysOpenDeadline(now);
        } else {
          if (!windowId) {
            throw new ConflictException({
              code: 'REGISTRATION_CLOSED',
              message: 'Membership registration is closed.',
            });
          }

          const window =
            await tx.clubRegistrationWindow.findUnique({
              where: { id: windowId },
            });

          if (
            !window ||
            window.clubId !== clubId ||
            window.closedAt ||
            window.canceledAt ||
            window.opensAt > now ||
            window.closesAt <= now
          ) {
            throw new ConflictException({
              code: 'REGISTRATION_CLOSED',
              message: 'Membership registration is closed.',
            });
          }

          if (!window.effectiveFeeVersionId) {
            throw new ConflictException({
              code: 'FEE_VERSION_UNAVAILABLE',
              message:
                'The registration window fee is unavailable. Please retry.',
            });
          }

          feeVersionId = window.effectiveFeeVersionId;
          paymentDeadlineAt = window.closesAt;
        }

        const feeVersion =
          await tx.clubMembershipFeeVersion.findFirst({
            where: {
              id: feeVersionId,
              clubId,
              purpose: 'STANDARD',
            },
          });

        if (!feeVersion) {
          throw new ConflictException({
            code: 'FEE_VERSION_UNAVAILABLE',
            message:
              'The authoritative membership fee could not be found.',
          });
        }

        const quotedAmount =
          feeType === 'RENEWAL'
            ? feeVersion.renewalFee
            : feeVersion.firstTimeFee;

        if (
          !quotedAmount.gt(0) ||
          feeVersion.currency !== 'ILS'
        ) {
          throw new ConflictException({
            code: 'FEE_VERSION_UNAVAILABLE',
            message:
              'The membership fee configuration is invalid.',
          });
        }

        /*
         * Create only an application.
         * No payment or membership is created here.
         */
        const application =
          await tx.membershipApplication.create({
            data: {
              clubId,
              studentId,
              kind: 'ORDINARY',
              status: 'PENDING_PAYMENT',

              feeType,
              feeVersionId,
              quotedAmount,
              currency: feeVersion.currency,

              registrationWindowId: windowId,

              registrationModeAtSubmission:
                settings.registrationMode,

              submittedAt: now,
              paymentDeadlineAt,
              originalDeadlineAt: paymentDeadlineAt,
            },
          });

          await notifyMembershipApplicationSubmitted(
  tx,
  application,
);

        return {
          application: {
            ...application,
            quotedAmount:
              application.quotedAmount.toFixed(2),
          },
        };
      });
    } catch (error) {
      /*
       * The PostgreSQL partial unique index is the final
       * protection against duplicate live applications.
       */
      if (
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          code: 'APPLICATION_ALREADY_PENDING',
          message:
            'A pending membership application already exists.',
        });
      }

      throw error;
    }
  }
}