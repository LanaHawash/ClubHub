import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  Prisma,
} from '../../generated/prisma/client';

import type {
  EventExpense,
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
  evaluateEventExpenseWindow,
  assertEventExpenseWindowOpen,
} from '../../shared/events/event-expense-window';

import {
  normalizeEventExpenseLabel,
  parseEventExpenseAmount,
} from '../../shared/events/event-expense-validation';

import {
  aggregateEventFinancialTotals,
} from '../../shared/events/event-financial-aggregation';

import {
  serializeEventFinancialTotals,
} from '../../shared/events/event-financial-totals';

import {
  getEventExpenseSnapshot,
  assertEventExpenseSnapshot,
} from '../../shared/events/event-expense-snapshot';

import {
  EventFinanceAccessService,
} from './event-finance-access.service';

import type {
  CreateEventExpenseDto,
  UpdateEventExpenseDto,
} from './dto/event-expense.dto';

@Injectable()
export class EventFinancesService {
  constructor(
    private readonly prisma:
      PrismaService,

    private readonly financeAccess:
      EventFinanceAccessService,
  ) {}

  /**
   * The event and relevant clubs are locked
   * before reading its financial context.
   */
  private async loadEvent(
    tx: Prisma.TransactionClient,

    eventId: string,
  ) {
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

    return event;
  }

  private serializeExpense(
    expense: EventExpense,

    includeActorEvidence: boolean,
  ) {
    return {
      id: expense.id,

      eventId: expense.eventId,

      label: expense.label,

      amount:
        expense.amount.toFixed(2),

      currency:
        expense.currency,

      createdAt:
        expense.createdAt,

      updatedAt:
        expense.updatedAt,

      removedAt:
        expense.removedAt,

      ...(includeActorEvidence
        ? {
            createdById:
              expense.createdById,

            updatedById:
              expense.updatedById,
          }
        : {}),
    };
  }

  private async getExpenseWindow(
    tx: Prisma.TransactionClient,

    event: {
      status: string;

      cancelledAt: Date | null;

      expensesFiledAt: Date | null;

      startsAt: Date | null;

      endsAt: Date | null;

      startDate: Date | null;

      endDate: Date | null;
    },

    now: Date,
  ) {
    const conclusionAt =
      await resolveEventExpenseConclusion(
        tx,

        event,
      );

    return evaluateEventExpenseWindow(
      {
        status: event.status,

        cancelledAt:
          event.cancelledAt,

        expensesFiledAt:
          event.expensesFiledAt,

        conclusionAt,
      },

      now,
    );
  }

  private async buildFinancialSummary(
    tx: Prisma.TransactionClient,

    event: Awaited<
      ReturnType<EventFinancesService['loadEvent']>
    >,

    accountId: string,
  ) {
    const access =
      await this.financeAccess
        .resolveReadAccess(
          tx,

          event,

          accountId,
        );

    const now =
      await getEventTransactionTime(
        tx,
      );

    const totals =
      await aggregateEventFinancialTotals(
        tx,

        event.id,

        now,
      );

    const window =
      await this.getExpenseWindow(
        tx,

        event,

        now,
      );

    const primaryAdministrator =
      access === 'PRIMARY_ADMIN';

    return {
      eventId:
        event.id,

      primaryClubId:
        event.clubId,

      title:
        event.title,

      access,

      informationalOnly:
        !primaryAdministrator,

      checkedAt:
        now,

      ...serializeEventFinancialTotals(
        totals,
      ),

      expenseWindow: {
        ...window,

        canManageExpenses:
          primaryAdministrator &&
          window.canManageExpenses,

        canFileExpenses:
          primaryAdministrator &&
          window.canFileExpenses,
      },

      expensesFiledByAccountId:
        primaryAdministrator
          ? event.expensesFiledByAccountId
          : null,
    };
  }

  async getFinances(
    eventId: string,

    accountId: string,
  ) {
    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.loadEvent(
                tx,

                eventId,
              );

            return this.buildFinancialSummary(
              tx,

              event,

              accountId,
            );
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    );
  }

  async listExpenses(
    eventId: string,

    accountId: string,
  ) {
    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.loadEvent(
                tx,

                eventId,
              );

            const access =
              await this.financeAccess
                .resolveReadAccess(
                  tx,

                  event,

                  accountId,
                );

            const now =
              await getEventTransactionTime(
                tx,
              );

            const window =
              await this.getExpenseWindow(
                tx,

                event,

                now,
              );

            const expenses =
              await tx.eventExpense.findMany({
                where: {
                  eventId,

                  removedAt: null,
                },

                orderBy: [
                  {
                    createdAt: 'asc',
                  },

                  {
                    id: 'asc',
                  },
                ],
              });

            const primaryAdministrator =
              access === 'PRIMARY_ADMIN';

            const total =
              expenses.reduce(
                (sum, expense) =>
                  sum.plus(
                    expense.amount,
                  ),

                new Prisma.Decimal(0),
              );

            return {
              eventId,

              access,

              snapshot:
                await getEventExpenseSnapshot(
                  tx,

                  eventId,
                ),

              currency: 'ILS',

              total:
                total.toFixed(2),

              count:
                expenses.length,

              expenseWindow: {
                ...window,

                canManageExpenses:
                  primaryAdministrator &&
                  window.canManageExpenses,

                canFileExpenses:
                  primaryAdministrator &&
                  window.canFileExpenses,
              },

              items:
                expenses.map(
                  expense =>
                    this.serializeExpense(
                      expense,

                      primaryAdministrator,
                    ),
                ),
            };
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    );
  }

  async createExpense(
    eventId: string,

    accountId: string,

    input: CreateEventExpenseDto,

    expectedSnapshot: string,
  ) {
    const label =
      normalizeEventExpenseLabel(
        input.label,
      );

    const amount =
      parseEventExpenseAmount(
        input.amount,
      );

    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.loadEvent(
                tx,

                eventId,
              );

            await this.financeAccess
              .assertPrimaryAdministrator(
                tx,

                event.clubId,

                accountId,
              );

            const now =
              await getEventTransactionTime(
                tx,
              );

            const window =
              await this.getExpenseWindow(
                tx,

                event,

                now,
              );

            assertEventExpenseWindowOpen(
              window,
            );

            await assertEventExpenseSnapshot(
              tx,

              eventId,

              expectedSnapshot,
            );

            const expense =
              await tx.eventExpense.create({
                data: {
                  eventId,

                  label,

                  amount,

                  currency: 'ILS',

                  createdById:
                    accountId,

                  createdAt:
                    now,

                  updatedAt:
                    now,
                },
              });

            return this.serializeExpense(
              expense,

              true,
            );
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    );
  }

  async updateExpense(
    eventId: string,

    expenseId: string,

    accountId: string,

    input: UpdateEventExpenseDto,

    expectedSnapshot: string,
  ) {
    if (
      input.label === undefined &&

      input.amount === undefined
    ) {
      throw new BadRequestException(
        'At least one expense field must be supplied.',
      );
    }

    const changes: {
      label?: string;

      amount?: Prisma.Decimal;
    } = {};

    if (input.label !== undefined) {
      changes.label =
        normalizeEventExpenseLabel(
          input.label,
        );
    }

    if (input.amount !== undefined) {
      changes.amount =
        parseEventExpenseAmount(
          input.amount,
        );
    }

    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.loadEvent(
                tx,

                eventId,
              );

            await this.financeAccess
              .assertPrimaryAdministrator(
                tx,

                event.clubId,

                accountId,
              );

            const now =
              await getEventTransactionTime(
                tx,
              );

            const window =
              await this.getExpenseWindow(
                tx,

                event,

                now,
              );

            assertEventExpenseWindowOpen(
              window,
            );

            await assertEventExpenseSnapshot(
              tx,

              eventId,

              expectedSnapshot,
            );

            const existing =
              await tx.eventExpense.findFirst({
                where: {
                  id: expenseId,

                  eventId,

                  removedAt: null,
                },
              });

            if (!existing) {
              throw new NotFoundException(
                'Event expense not found.',
              );
            }

            const updated =
              await tx.eventExpense.update({
                where: {
                  id: existing.id,
                },

                data: {
                  ...changes,

                  updatedById:
                    accountId,

                  updatedAt:
                    now,
                },
              });

            return this.serializeExpense(
              updated,

              true,
            );
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    );
  }

  async removeExpense(
    eventId: string,

    expenseId: string,

    accountId: string,

    expectedSnapshot: string,
  ) {
    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.loadEvent(
                tx,

                eventId,
              );

            await this.financeAccess
              .assertPrimaryAdministrator(
                tx,

                event.clubId,

                accountId,
              );

            const now =
              await getEventTransactionTime(
                tx,
              );

            const window =
              await this.getExpenseWindow(
                tx,

                event,

                now,
              );

            assertEventExpenseWindowOpen(
              window,
            );

            const existing =
              await tx.eventExpense.findFirst({
                where: {
                  id: expenseId,

                  eventId,
                },
              });

            if (!existing) {
              throw new NotFoundException(
                'Event expense not found.',
              );
            }

            /*
             * Repeated deletion within the
             * open expense window is safe.
             */
            if (existing.removedAt) {
              return this.serializeExpense(
                existing,

                true,
              );
            }

            await assertEventExpenseSnapshot(
              tx,

              eventId,

              expectedSnapshot,
            );

            const removed =
              await tx.eventExpense.update({
                where: {
                  id: existing.id,
                },

                data: {
                  removedAt:
                    now,

                  updatedById:
                    accountId,

                  updatedAt:
                    now,
                },
              });

            return this.serializeExpense(
              removed,

              true,
            );
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    );
  }

  async fileExpenses(
    eventId: string,

    accountId: string,

    expectedSnapshot: string,
  ) {
    return withEventTransactionRetry(
      () =>
        this.prisma.$transaction(
          async tx => {
            const event =
              await this.loadEvent(
                tx,

                eventId,
              );

            await this.financeAccess
              .assertPrimaryAdministrator(
                tx,

                event.clubId,

                accountId,
              );

            /*
             * Repeated filing returns the
             * existing filing evidence.
             *
             * Never replace the original actor
             * or filing timestamp.
             */
            if (event.expensesFiledAt) {
              return this.buildFinancialSummary(
                tx,

                event,

                accountId,
              );
            }

            const now =
              await getEventTransactionTime(
                tx,
              );

            const window =
              await this.getExpenseWindow(
                tx,

                event,

                now,
              );

            assertEventExpenseWindowOpen(
              window,
            );

            await assertEventExpenseSnapshot(
              tx,

              eventId,

              expectedSnapshot,
            );

            const filed =
              await tx.event.update({
                where: {
                  id: eventId,
                },

                data: {
                  expensesFiledAt:
                    now,

                  expensesFiledByAccountId:
                    accountId,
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

            return this.buildFinancialSummary(
              tx,

              filed,

              accountId,
            );
          },

          {
            isolationLevel:
              Prisma.TransactionIsolationLevel
                .ReadCommitted,
          },
        ),
    );
  }
}