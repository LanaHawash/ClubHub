import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  AccountRole,
  AccountStatus,
  Prisma,
} from '../../generated/prisma/client';

import {
  PrismaService,
} from '../../shared/prisma/prisma.service';

import {
  ClubAdminAssignmentsService,
} from './club-admin-assignments.service';

import {
  MEMBERSHIP_TIME_ZONE,
} from '../../shared/membership/membership-time';

import {
  reconcileApplicationById,
} from '../../shared/membership/membership-lifecycle';

import {
  aggregateClubEventFinances,
} from '../../shared/events/club-event-financial-aggregation';

import type {
  EventFinancialPeriod,
} from '../../shared/events/event-financial-aggregation';

import {
  serializeEventFinancialTotals,
} from '../../shared/events/event-financial-totals';

function zero() {
  return new Prisma.Decimal(0);
}

@Injectable()
export class ClubFinancesService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly adminAssignmentsService:
      ClubAdminAssignmentsService,
  ) {}

  /**
   * Club administrators see their own club, supervisors
   * the clubs assigned to them and Deanship every club.
   *
   * Returns true for staff, whose access is view-only.
   */
  private async assertCanViewFinances(
    clubId: string,

    accountId: string,

    db: Prisma.TransactionClient = this.prisma,
  ): Promise<boolean> {
    const account =
      await db.account.findUnique({
        where: {
          id: accountId,
        },

        select: {
          role: true,

          status: true,

          supervisorProfile: {
            select: {
              id: true,
            },
          },
        },
      });

    if (
      account?.role !== AccountRole.DEANSHIP &&
      account?.role !== AccountRole.SUPERVISOR
    ) {
      await this.adminAssignmentsService.assertCanManageClub(
        clubId,

        accountId,

        db,
      );

      return false;
    }

    if (account.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException(
        'Your account cannot access club finances.',
      );
    }

    const club =
      await db.club.findUnique({
        where: {
          id: clubId,
        },

        select: {
          supervisorId: true,
        },
      });

    if (!club) {
      throw new NotFoundException(
        'Club not found.',
      );
    }

    if (
      account.role === AccountRole.SUPERVISOR &&
      (
        !account.supervisorProfile ||
        club.supervisorId !== account.supervisorProfile.id
      )
    ) {
      throw new ForbiddenException(
        'You do not supervise this club.',
      );
    }

    return true;
  }

  /**
   * What a club kept in a period: membership and
   * event income minus completed refunds and expenses.
   *
   * Uses the same rules as the yearly report below.
   */
  private async getBalanceOfPeriod(
    tx: Prisma.TransactionClient,

    clubId: string,

    now: Date,

    period: EventFinancialPeriod,
  ) {
    const membership =
      await tx.payment.aggregate({
        where: {
          status: 'CONFIRMED',

          currency: 'ILS',

          confirmedAt: {
            gte: period.startsAt,

            lt: period.endsAt,
          },

          membershipApplication: {
            is: {
              clubId,

              status: 'PAID',
            },
          },
        },

        _sum: {
          amount: true,
        },
      });

    const { totals } =
      await aggregateClubEventFinances(
        tx,

        clubId,

        now,

        period,
      );

    return (membership._sum.amount ?? zero())
      .plus(totals.grossRevenue)
      .minus(totals.completedRefunds)
      .minus(totals.expenses);
  }

  /**
   * Return confirmed membership income and
   * payment history for one reporting year.
   *
   * Pending payment information represents
   * the current outstanding financial state.
   */
  async getMembershipFinances(
    clubId: string,

    administratorAccountId: string,

    requestedYear?: number,
  ) {
    /*
     * Authorization must happen before
     * reconciliation or financial data access.
     */
    const staff = await this.assertCanViewFinances(
      clubId,

      administratorAccountId,
    );

    const initialClock =
      await this.prisma.$queryRaw<
        { now: Date }[]
      >`
        SELECT clock_timestamp() AS now
      `;

    const initialNow = initialClock[0].now;

    const currentYear = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: MEMBERSHIP_TIME_ZONE,

        year: 'numeric',
      }).format(initialNow),
    );

    const year =
      requestedYear ?? currentYear;

    if (
      !Number.isInteger(year) ||
      year < 2000 ||
      year > currentYear
    ) {
      throw new BadRequestException(
        `Reporting year must be between 2000 and ${currentYear}.`,
      );
    }

    /*
     * Reconcile existing live applications
     * before calculating pending payments.
     *
     * This prevents expired applications
     * from appearing as expected income.
     *
     * Staff have view-only access, so their
     * requests never change any application.
     */
    const liveApplications = staff
      ? []
      : await this.prisma.membershipApplication.findMany({
        where: {
          clubId,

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

    for (const application of liveApplications) {
      await reconcileApplicationById(
        this.prisma,

        application.id,
      );
    }

    /*
     * Administrative access may have changed
     * during lifecycle reconciliation.
     */
    await this.assertCanViewFinances(
      clubId,

      administratorAccountId,
    );

    return this.prisma.$transaction(
      async tx => {
        await this.assertCanViewFinances(
          clubId,

          administratorAccountId,

          tx,
        );

        /*
         * PostgreSQL calculates reporting boundaries
         * in Palestine's timezone.
         *
         * This avoids hardcoded UTC offsets and
         * daylight-saving-time errors.
         */
        const boundaries =
          await tx.$queryRaw<
            {
              now: Date;

              yearStart: Date;

              yearEnd: Date;

              currentYearStart: Date;

              currentYearEnd: Date;

              todayStart: Date;

              tomorrowStart: Date;
            }[]
          >`
            SELECT
              clock_timestamp() AS "now",

              (
                make_date(${year}::int, 1, 1)::timestamp
                AT TIME ZONE ${MEMBERSHIP_TIME_ZONE}
              ) AS "yearStart",

              (
                make_date(${year + 1}::int, 1, 1)::timestamp
                AT TIME ZONE ${MEMBERSHIP_TIME_ZONE}
              ) AS "yearEnd",

              (
                make_date(${currentYear}::int, 1, 1)::timestamp
                AT TIME ZONE ${MEMBERSHIP_TIME_ZONE}
              ) AS "currentYearStart",

              (
                make_date(${currentYear + 1}::int, 1, 1)::timestamp
                AT TIME ZONE ${MEMBERSHIP_TIME_ZONE}
              ) AS "currentYearEnd",

              (
                date_trunc(
                  'day',
                  clock_timestamp()
                  AT TIME ZONE ${MEMBERSHIP_TIME_ZONE}
                )
                AT TIME ZONE ${MEMBERSHIP_TIME_ZONE}
              ) AS "todayStart",

              (
                (
                  date_trunc(
                    'day',
                    clock_timestamp()
                    AT TIME ZONE ${MEMBERSHIP_TIME_ZONE}
                  ) + INTERVAL '1 day'
                )
                AT TIME ZONE ${MEMBERSHIP_TIME_ZONE}
              ) AS "tomorrowStart"
          `;

        const {
          now,
          yearStart,
          yearEnd,
          currentYearStart,
          currentYearEnd,
          todayStart,
          tomorrowStart,
        } = boundaries[0];

        /*
         * A confirmed payment belongs to the
         * club of its membership application.
         *
         * Do not join through membership periods
         * when calculating revenue.
         */
        const confirmedPayments =
          await tx.payment.findMany({
            where: {
              status: 'CONFIRMED',

              currency: 'ILS',

              confirmedAt: {
                gte: yearStart,

                lt: yearEnd,
              },

              membershipApplication: {
                is: {
                  clubId,

                  status: 'PAID',
                },
              },
            },

            select: {
              id: true,

              referenceKey: true,

              method: true,

              provider: true,

              status: true,

              amount: true,

              currency: true,

              createdAt: true,

              confirmedAt: true,

              confirmedBy: {
                select: {
                  id: true,

                  role: true,

                  universityStudent: {
                    select: {
                      fullName: true,
                    },
                  },
                },
              },

              membershipApplication: {
                select: {
                  id: true,

                  kind: true,

                  feeType: true,

                  student: {
                    select: {
                      id: true,

                      fullName: true,

                      universityId: true,

                      email: true,
                    },
                  },
                },
              },
            },

            orderBy: [
              {
                confirmedAt: 'desc',
              },

              {
                id: 'asc',
              },
            ],
          });

        /*
         * Use Decimal arithmetic throughout.
         */
        let membershipIncome = zero();

        let firstTimeIncome = zero();

        let renewalIncome = zero();

        let ordinaryIncome = zero();

        let boardNominationIncome = zero();

        let cashIncome = zero();

        let onlineIncome = zero();

        let deanshipConfirmedCashIncome = zero();

        let administratorConfirmedCashIncome = zero();

        let otherCashIncome = zero();

        let confirmedTodayIncome = zero();

        let confirmedTodayCount = 0;

        for (const payment of confirmedPayments) {
          const application =
            payment.membershipApplication!;

          membershipIncome =
            membershipIncome.plus(payment.amount);

          /*
           * Breakdown by membership fee type.
           */
          if (application.feeType === 'FIRST_TIME') {
            firstTimeIncome =
              firstTimeIncome.plus(payment.amount);
          } else {
            renewalIncome =
              renewalIncome.plus(payment.amount);
          }

          /*
           * Breakdown by application purpose.
           */
          if (application.kind === 'ORDINARY') {
            ordinaryIncome =
              ordinaryIncome.plus(payment.amount);
          } else {
            boardNominationIncome =
              boardNominationIncome.plus(payment.amount);
          }

          /*
           * Breakdown by payment method.
           */
          if (payment.method === 'IN_PERSON') {
            cashIncome =
              cashIncome.plus(payment.amount);

            /*
             * Distinguish Deanship-confirmed cash
             * from club administrator-confirmed cash.
             */
            if (payment.confirmedBy?.role === 'DEANSHIP') {
              deanshipConfirmedCashIncome =
                deanshipConfirmedCashIncome.plus(
                  payment.amount,
                );
            } else if (
              payment.confirmedBy?.role === 'STUDENT'
            ) {
              administratorConfirmedCashIncome =
                administratorConfirmedCashIncome.plus(
                  payment.amount,
                );
            } else {
              otherCashIncome =
                otherCashIncome.plus(payment.amount);
            }
          } else {
            onlineIncome =
              onlineIncome.plus(payment.amount);
          }

          /*
           * Today's income is a subset of the
           * selected reporting year's income.
           */
          if (
            payment.confirmedAt &&
            payment.confirmedAt >= todayStart &&
            payment.confirmedAt < tomorrowStart
          ) {
            confirmedTodayIncome =
              confirmedTodayIncome.plus(
                payment.amount,
              );

            confirmedTodayCount++;
          }
        }

        /*
         * Count currently payable cash selections.
         *
         * Board onboarding payments are included
         * in financial information, but they cannot
         * be confirmed by club administrators.
         */
        const pendingCashPayments =
          await tx.payment.findMany({
            where: {
              method: 'IN_PERSON',

              provider: 'MANUAL',

              status: 'AWAITING_CASH',

              currency: 'ILS',

              membershipApplication: {
                is: {
                  clubId,

                  status: 'PENDING_PAYMENT',

                  paymentDeadlineAt: {
                    gt: now,
                  },

                  OR: [
                    {
                      kind: 'ORDINARY',
                    },

                    {
                      kind: 'BOARD_ONBOARDING',

                      boardNomination: {
                        is: {
                          status: 'PENDING_PAYMENT',

                          deadlineAt: {
                            gt: now,
                          },
                        },
                      },
                    },
                  ],
                },
              },
            },

            select: {
              amount: true,

              membershipApplication: {
                select: {
                  kind: true,
                },
              },
            },
          });

        let pendingCashAmount = zero();

        let pendingOrdinaryCashAmount = zero();

        let pendingBoardCashAmount = zero();

        let pendingOrdinaryCashCount = 0;

        let pendingBoardCashCount = 0;

        for (const payment of pendingCashPayments) {
          pendingCashAmount =
            pendingCashAmount.plus(
              payment.amount,
            );

          if (
            payment.membershipApplication?.kind ===
            'ORDINARY'
          ) {
            pendingOrdinaryCashAmount =
              pendingOrdinaryCashAmount.plus(
                payment.amount,
              );

            pendingOrdinaryCashCount++;
          } else {
            pendingBoardCashAmount =
              pendingBoardCashAmount.plus(
                payment.amount,
              );

            pendingBoardCashCount++;
          }
        }

        /*
         * Count all current live applications,
         * including those whose payment method
         * has not yet been selected.
         */
        const pendingApplicationCount =
          await tx.membershipApplication.count({
            where: {
              clubId,

              status: {
                in: [
                  'PENDING_PAYMENT',
                  'PAYMENT_PROCESSING',
                ],
              },
            },
          });

        /*
         * Unresolved refunds are financial
         * exceptions, not recognized income.
         */
        const refundRequiredCount =
          await tx.payment.count({
            where: {
              status: 'REFUND_REQUIRED',

              membershipApplication: {
                is: {
                  clubId,
                },
              },
            },
          });

        /*
         * Count unique students with valid
         * current membership coverage.
         */
        const activeMembers =
          await tx.universityStudent.count({
            where: {
              memberships: {
                some: {
                  clubId,

                  activatedAt: {
                    lte: now,
                  },

                  expiresAt: {
                    gt: now,
                  },
                },
              },
            },
          });

        /*
         * Build the confirmed payment history.
         *
         * Do not expose provider secrets,
         * internal payloads or authentication data.
         */
        const history =
          confirmedPayments.map(payment => ({
            paymentId: payment.id,

            referenceKey: payment.referenceKey,

            applicationId:
              payment.membershipApplication!.id,

            applicationKind:
              payment.membershipApplication!.kind,

            feeType:
              payment.membershipApplication!.feeType,

            student:
              payment.membershipApplication!.student,

            amount:
              payment.amount.toFixed(2),

            currency:
              payment.currency,

            method:
              payment.method,

            provider:
              payment.provider,

            status:
              payment.status,

            createdAt:
              payment.createdAt,

            confirmedAt:
              payment.confirmedAt,

            confirmedBy:
              payment.confirmedBy
                ? {
                    role: payment.confirmedBy.role,

                    fullName:
                      payment.confirmedBy.universityStudent
                        ?.fullName ?? null,
                  }
                : null,
          }));

          /*
 * Event receipts, refunds and expenses use
 * their actual transaction dates for the
 * selected reporting year.
 *
 * Current liabilities and pending amounts
 * are reported independently of that year.
 */
  const eventFinances =
    await aggregateClubEventFinances(
      tx,

      clubId,

      now,

      {
        startsAt: yearStart,

        endsAt: yearEnd,
      },
    );

  const eventTotals =
    eventFinances.totals;

  const totalRecognizedIncome =
    membershipIncome.plus(
      eventTotals.grossRevenue,
    );

  const balance =
    totalRecognizedIncome
      .minus(
        eventTotals.completedRefunds,
      )
      .minus(
        eventTotals.expenses,
      );

    const balanceAfterEventLiabilities =
      balance.minus(
        eventTotals.refundDue,
      );

    /*
     * The treasury is everything the club still
     * holds from all years, whichever year the
     * report is about.
     */
    const earlierYearsBalance =
      await this.getBalanceOfPeriod(
        tx,

        clubId,

        now,

        {
          startsAt: new Date(0),

          endsAt: currentYearStart,
        },
      );

    const currentYearBalance =
      year === currentYear
        ? balance
        : await this.getBalanceOfPeriod(
            tx,

            clubId,

            now,

            {
              startsAt: currentYearStart,

              endsAt: currentYearEnd,
            },
          );

        await this.assertCanViewFinances(
          clubId,

          administratorAccountId,

          tx,
        );

        return {
          clubId,

          checkedAt: now,

          currency: 'ILS',

          reportingPeriod: {
            year,

            currentYear,

            startsAt: yearStart,

            endsAt: yearEnd,

            timezone: MEMBERSHIP_TIME_ZONE,
          },

          income: {
            membership:
              membershipIncome.toFixed(2),

              eventGross:
                eventTotals.grossRevenue.toFixed(2),

          eventCompletedRefunds:
            eventTotals.completedRefunds.toFixed(2),

          eventNet:
            eventTotals.netRevenue.toFixed(2),

          totalRecognized:
            totalRecognizedIncome.toFixed(2),

            confirmedPayments:
              confirmedPayments.length,

            firstTime:
              firstTimeIncome.toFixed(2),

            renewal:
              renewalIncome.toFixed(2),

            ordinary:
              ordinaryIncome.toFixed(2),

            boardNomination:
              boardNominationIncome.toFixed(2),

            cash:
              cashIncome.toFixed(2),

            online:
              onlineIncome.toFixed(2),

            cashByAuthority: {
              deanship:
                deanshipConfirmedCashIncome.toFixed(2),

              clubAdministrator:
                administratorConfirmedCashIncome.toFixed(2),

              other:
                otherCashIncome.toFixed(2),
            },

            confirmedToday: {
              amount:
                confirmedTodayIncome.toFixed(2),

              count:
                confirmedTodayCount,
            },
          },

          current: {
            activeMembers,

            pendingApplicationCount,

            refundRequiredCount,

            pendingCash: {
              amount:
                pendingCashAmount.toFixed(2),

              count:
                pendingCashPayments.length,

              ordinary: {
                amount:
                  pendingOrdinaryCashAmount.toFixed(2),

                count:
                  pendingOrdinaryCashCount,
              },

              boardNomination: {
                amount:
                  pendingBoardCashAmount.toFixed(2),

                count:
                  pendingBoardCashCount,
              },
            },
          },

          /*
           * These financial capabilities belong
           * to future implementation checkpoints.
           *
           * Null means unavailable, not zero.
           */
         /*
 * Event financial ownership is exclusive
 * to the primary organizing club.
 */
      events: {
        ...serializeEventFinancialTotals(
          eventTotals,
        ),
            realizedAmountsBasis:
              'SELECTED_REPORTING_YEAR' as const,

            outstandingAmountsBasis:
              'CURRENT_STATE' as const,

    outstandingAmountsCheckedAt:
      now,

        eventCount:
          eventFinances.eventCount,

        items:
          eventFinances.items,

        financialOwnership:
          'PRIMARY_ONLY',
      },

      balance: {
        membershipIncome:
          membershipIncome.toFixed(2),

        eventGrossRevenue:
          eventTotals.grossRevenue.toFixed(2),

        completedEventRefunds:
          eventTotals.completedRefunds.toFixed(2),

        eventExpenses:
          eventTotals.expenses.toFixed(2),

        amount:
          balance.toFixed(2),

        outstandingEventRefunds:
          eventTotals.refundDue.toFixed(2),

        amountAfterEventLiabilities:
          balanceAfterEventLiabilities.toFixed(2),


          amountAfterEventLiabilitiesBasis:
            'REPORTING_YEAR_BALANCE_MINUS_CURRENT_EVENT_LIABILITIES' as const,

        currency:
          'ILS',
      },

      treasury: {
        amount:
          earlierYearsBalance
            .plus(currentYearBalance)
            .toFixed(2),

        earlierYears:
          earlierYearsBalance.toFixed(2),

        currentYear:
          currentYearBalance.toFixed(2),

        currency:
          'ILS',
      },

            reportingYear:
        year,

      realizedAmountsBasis:
        'SELECTED_REPORTING_YEAR' as const,

      outstandingLiabilitiesBasis:
        'CURRENT_STATE' as const,

      liabilitiesCheckedAt:
        now,

      isHistoricalYearEndSnapshot:
        false,

      /*
      * Preserve the existing response keys
      * for frontend compatibility.
      */
      future: {
        eventIncome:
          eventTotals.netRevenue.toFixed(2),

        expenses:
          eventTotals.expenses.toFixed(2),

        budgetRemaining:
          balance.toFixed(2),
      },

history,
        };
      },

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }
}