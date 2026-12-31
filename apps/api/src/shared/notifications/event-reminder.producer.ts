import { Injectable, Logger } from '@nestjs/common';
import type { Prisma, NotificationCategory } from '../../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { lockEventWithClubs, getEventTransactionTime } from '../events/event-lock';
import { getConfirmedParticipantRecipients, getEventPrimaryAdminRecipients } from '../events/event-notification-recipients';
import { getMaterialWithdrawalRecipients } from '../events/event-material-withdrawal-recipients';
import { resolveEventExpenseConclusion } from '../events/event-expense-conclusion';
import { EVENT_EXPENSE_WINDOW_HOURS, evaluateEventExpenseWindow } from '../events/event-expense-window';
import { isAttendanceEnabled } from '../events/event-attendance-eligibility';
import { eventNotificationEventTarget } from '../events/event-notification-targets';
import { persistNotifications } from './notification-persistence';
import { buildReminderOccurrenceId, getReminderScheduledTime, isUpcomingReminderDue, isEffectiveReminderDue, REMINDER_DAY_MS } from './reminder-timing';
import type { ReminderExecutionContext, ReminderProducer } from './reminder-producer';

@Injectable()
export class EventReminderProducer implements ReminderProducer {
  readonly name = 'event-reminders';
  private readonly logger = new Logger(EventReminderProducer.name);

  async processBatches(prisma: PrismaService, context: ReminderExecutionContext): Promise<void> {
    const expenseLookback = new Date(
      context.now.getTime() - EVENT_EXPENSE_WINDOW_HOURS * 60 * 60 * 1000,
    );
    // Date-only conclusions are local midnight after the stored calendar day.
    // Widen the UTC candidate range by two days; the authoritative resolver
    // and expense window below determine the exact eligibility under lock.
    const dateLookback = new Date(expenseLookback.getTime() - 2 * REMINDER_DAY_MS);
    const dateUpperBound = new Date(context.now.getTime() + REMINDER_DAY_MS);
    let cursor: string | undefined;
    let failures = 0;
    for (;;) {
      const rows = await prisma.event.findMany({
        where: { status: 'PUBLISHED', cancelledAt: null, legacyHistorical: false, OR: [
          { startsAt: { gt: context.now, lte: new Date(context.now.getTime() + REMINDER_DAY_MS) } },
          { expensesFiledAt: null, OR: [
            { endsAt: { gte: expenseLookback, lte: context.now } },
            { endsAt: null, endDate: { gte: dateLookback, lte: dateUpperBound } },
            { endsAt: null, endDate: null, startsAt: { gte: expenseLookback, lte: context.now } },
            { endsAt: null, endDate: null, startsAt: null, startDate: { gte: dateLookback, lte: dateUpperBound } },
          ] },
          { issuesCertificate: true, startsAt: { lte: context.now }, certificatesIssuedAt: null },
        ] },
        orderBy: { id: 'asc' }, take: 100,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true },
      });
      if (!rows.length) break;
      for (const row of rows) {
        try {
          await prisma.$transaction(async tx => {
            await lockEventWithClubs(tx, row.id);
            await this.processEvent(tx, row.id, context);
          });
        } catch (error) {
          failures++;
          this.logger.error(`Event reminder failed for ${row.id}`, error instanceof Error ? error.stack : String(error));
        }
      }
      cursor = rows[rows.length - 1].id;
    }
    if (failures) throw new Error(`${failures} event reminder candidates failed.`);
  }

  async process(_tx: Prisma.TransactionClient, _context: ReminderExecutionContext): Promise<void> {
    throw new Error('Event reminders require bounded batch execution.');
  }

  private async processEvent(tx: Prisma.TransactionClient, id: string, context: ReminderExecutionContext): Promise<void> {
    const now = await getEventTransactionTime(tx);
    const event = await tx.event.findUnique({ where: { id }, include: { club: { select: { status: true } } } });
    if (!event || event.status !== 'PUBLISHED' || event.cancelledAt || event.legacyHistorical || event.club.status !== 'ACTIVE') return;
    const activationWatermark = context.activationWatermark;
    const upcoming = (deadline: Date) => isUpcomingReminderDue({ now, activationWatermark, deadline, leadTimeMs: REMINDER_DAY_MS });
    const effective = (effectiveAt: Date) => isEffectiveReminderDue({ now, activationWatermark, effectiveAt });
  const send = async (
  recipientAccountIds: string[],
  category: NotificationCategory,
  kind: string,
  scheduledFor: Date,
  title: string,
  body: string,
  sourceId = id,
) => {
  if (!recipientAccountIds.length) return;

  const isClubAdminNotification =
    kind === 'EVENT_EXPENSES_DUE_24_HOURS' ||
    kind === 'EVENT_ATTENDANCE_READY' ||
    kind === 'EVENT_CERTIFICATES_READY';

  await persistNotifications(tx, {
    recipientAccountIds,

    context: isClubAdminNotification
      ? 'CLUB_ADMIN'
      : 'PERSONAL',

    contextClubId: isClubAdminNotification
      ? event.clubId
      : null,

    category,
    kind,
    eventId: id,

    transitionId: buildReminderOccurrenceId({
      sourceType: 'EVENT',
      sourceId,
      milestone: kind,
      scheduledFor,
    }),

    title,
    body,
    targetReference: eventNotificationEventTarget(id),
    occurredAt: now,
  });
};
    if (event.startsAt && upcoming(event.startsAt)) {
      const scheduled = getReminderScheduledTime(event.startsAt, REMINDER_DAY_MS);
      await send(await getConfirmedParticipantRecipients(tx, id), 'EVENT', 'EVENT_STARTING_24_HOURS', scheduled, 'Event starts within 24 hours', `${event.title} starts within 24 hours.`);
      const revision = await tx.eventRevision.findFirst({ where: { eventId: id, state: 'APPLIED', proposedRevision: event.revision, resolvedAt: { not: null, lte: now } }, select: { id: true } });
      if (revision) await send(await getMaterialWithdrawalRecipients(tx, id, revision.id, now), 'EVENT', 'EVENT_EXCEPTIONAL_WITHDRAWAL_DUE_24_HOURS', scheduled, 'Exceptional withdrawal deadline approaching', `Your exceptional withdrawal entitlement for ${event.title} ends when the event starts.`, `${id}:${revision.id}`);
    }
    const conclusion = await resolveEventExpenseConclusion(tx, event);
    const window = evaluateEventExpenseWindow({ ...event, conclusionAt: conclusion }, now);
    if (window.canFileExpenses && window.closesAt && upcoming(window.closesAt)) {
      await send(await getEventPrimaryAdminRecipients(tx, id, now), 'EVENT', 'EVENT_EXPENSES_DUE_24_HOURS', getReminderScheduledTime(window.closesAt, REMINDER_DAY_MS), 'Expense filing deadline approaching', `File the outstanding expenses for ${event.title} before the expense window closes.`);
    }
    if (!isAttendanceEnabled(event) || !event.startsAt || !conclusion || conclusion < event.startsAt || now < conclusion || event.certificatesIssuedAt) return;
    if (!event.attendanceFinalizedAt && effective(conclusion)) {
      await send(await getEventPrimaryAdminRecipients(tx, id, now), 'ATTENDANCE', 'EVENT_ATTENDANCE_READY', conclusion, 'Attendance ready for finalization', `Review and finalize attendance for ${event.title}.`);
    } else if (event.attendanceFinalizedAt) {
      const readyAt = new Date(Math.max(conclusion.getTime(), event.attendanceFinalizedAt.getTime()));
      if (effective(readyAt) && await tx.certificate.count({ where: { registration: { eventId: id } } }) === 0) {
        await send(await getEventPrimaryAdminRecipients(tx, id, now), 'CERTIFICATE', 'EVENT_CERTIFICATES_READY', readyAt, 'Certificates ready for issuance', `Review certificate issuance for ${event.title}.`);
      }
    }
  }
}
