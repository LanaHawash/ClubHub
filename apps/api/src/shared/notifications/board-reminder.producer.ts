import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { lockMembershipClub, lockStudentClubMembership, getMembershipTransactionTime } from '../membership/membership-lock';
import { MEMBERSHIP_TIME_ZONE } from '../membership/membership-time';
import { addBoardCalendarDays, getLocalBoardDate } from '../membership/board-term';
import { persistNotification } from './notification-persistence';
import { buildReminderOccurrenceId } from './reminder-timing';
import { resolveBoardTermReminders } from './board-reminder-timing';
import type { ReminderExecutionContext, ReminderProducer } from './reminder-producer';

@Injectable()
export class BoardReminderProducer implements ReminderProducer {
  readonly name = 'board-term-reminders';
  private readonly logger = new Logger(BoardReminderProducer.name);

  async processBatches(prisma: PrismaService, context: ReminderExecutionContext): Promise<void> {
    let cursor: string | undefined;
    let failures = 0;
    const today = getLocalBoardDate(context.now);
    const earliest = addBoardCalendarDays(getLocalBoardDate(context.activationWatermark), -1);
    for (;;) {
      const rows = await prisma.boardAppointment.findMany({
        where: { startDate: { lte: today }, OR: [
          { endDate: null, endedAt: null, OR: [{ startDate: { gte: earliest } }, { createdAt: { gte: context.activationWatermark } }] },
          { endDate: { gte: earliest }, endedAt: null },
          { endedAt: { gte: context.activationWatermark } },
        ] },
        orderBy: { id: 'asc' }, take: 100,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: { id: true, clubId: true, studentId: true },
      });
      if (!rows.length) break;
      for (const row of rows) {
        try {
          await prisma.$transaction(async tx => {
            await lockMembershipClub(tx, row.clubId);
            await lockStudentClubMembership(tx, row.clubId, row.studentId);
            await this.processAppointment(tx, row.id, context);
          });
        } catch (error) {
          failures++;
          this.logger.error(`Board reminder failed for ${row.id}`, error instanceof Error ? error.stack : String(error));
        }
      }
      cursor = rows[rows.length - 1].id;
    }
    if (failures) throw new Error(`${failures} board reminder candidates failed.`);
  }

  async process(_tx: Prisma.TransactionClient, _context: ReminderExecutionContext): Promise<void> {
    throw new Error('Board reminders require bounded batch execution.');
  }

  private async processAppointment(tx: Prisma.TransactionClient, id: string, context: ReminderExecutionContext): Promise<void> {
    const now = await getMembershipTransactionTime(tx);
    const appointment = await tx.boardAppointment.findUnique({ where: { id }, include: {
      club: { select: { name: true, status: true } },
      student: { select: { account: { select: { id: true, role: true, status: true } } } },
    } });
    const account = appointment?.student.account;
    if (!appointment || appointment.club.status !== 'ACTIVE' || account?.role !== 'STUDENT' || account.status !== 'ACTIVE') return;
    const startDay = appointment.startDate.toISOString().slice(0, 10);
    const endDay = appointment.endDate ? addBoardCalendarDays(appointment.endDate, 1).toISOString().slice(0, 10) : null;
    const [boundary] = await tx.$queryRaw<Array<{ startAt: Date; endAt: Date | null }>>`
      SELECT (${startDay}::date::timestamp AT TIME ZONE ${MEMBERSHIP_TIME_ZONE}) AS "startAt",
             (${endDay}::date::timestamp AT TIME ZONE ${MEMBERSHIP_TIME_ZONE}) AS "endAt"
    `;
    const startAt = new Date(Math.max(boundary.startAt.getTime(), appointment.createdAt.getTime()));
    for (const reminder of resolveBoardTermReminders({ now, activationWatermark: context.activationWatermark, startAt, endAt: boundary.endAt, endedAt: appointment.endedAt })) {
      const text = {
        STARTED: ['Board term started', `Your term as ${appointment.position} in ${appointment.club.name} has started.`],
        ENDING_7_DAYS: ['Board term ending soon', `Your term as ${appointment.position} in ${appointment.club.name} ends within seven days.`],
        ENDED: ['Board term ended', `Your term as ${appointment.position} in ${appointment.club.name} has ended.`],
      }[reminder.milestone];
      await persistNotification(tx, {
  context: 'PERSONAL',
        recipientAccountId: account.id, category: 'BOARD', kind: `BOARD_TERM_${reminder.milestone}`,
        transitionId: buildReminderOccurrenceId({ sourceType: 'BOARD_APPOINTMENT', sourceId: id, ...reminder }),
        title: text[0], body: text[1], targetReference: `board-appointment:${id}`, occurredAt: now,
      });
    }
  }
}
