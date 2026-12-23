import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AuthModule } from '../auth/auth.module';
import { ClubsModule } from '../clubs/clubs.module';

import { NotificationsController } from './notifications.controller';

import { NotificationsService } from './notifications.service';

import { ReminderExecutionService } from './reminder-execution.service';
import { ReminderScheduler, REMINDER_PRODUCERS } from './reminder.scheduler';
import { MembershipReminderProducer } from '../../shared/notifications/membership-reminder.producer';
import type { ReminderProducer } from '../../shared/notifications/reminder-producer';

import {
  PaymentReminderProducer,
} from '../../shared/notifications/payment-reminder.producer';

import { BoardReminderProducer } from '../../shared/notifications/board-reminder.producer';

import { EventReminderProducer } from '../../shared/notifications/event-reminder.producer';

@Module({
  imports: [
    AuthModule,
    ClubsModule,
    JwtModule.register({}),
  ],
  controllers: [
    NotificationsController,
  ],
 providers: [
  NotificationsService,
  ReminderExecutionService,
  ReminderScheduler,
  PaymentReminderProducer,
  BoardReminderProducer,
  EventReminderProducer,
  MembershipReminderProducer,
  {
    provide: REMINDER_PRODUCERS,
    inject: [MembershipReminderProducer, PaymentReminderProducer, BoardReminderProducer, EventReminderProducer],
    useFactory: (
      membership: MembershipReminderProducer,
      payment: PaymentReminderProducer,
      board: BoardReminderProducer,
      event: EventReminderProducer,
    ): readonly ReminderProducer[] => [membership, payment, board, event],
  },
],
  exports: [
    NotificationsService,
  ],
})
export class NotificationsModule {}